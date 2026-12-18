import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { db, getPlan, listPlans, listAdPackages, getSetting } from '../db.js';
import { requireAdmin } from '../auth.js';
import { subscriptionOf, extendSubscription, notify } from '../services.js';
import { oneOf, integer, text, normalize, nowISO, addDays, todayBR, randomCode, fail } from '../util.js';

export const router = Router();

router.use(requireAdmin);

router.get('/overview', (req, res) => {
    const now = nowISO();
    const monthStart = `${now.slice(0, 7)}-01T00:00:00.000Z`;
    const overview = db.prepare(`
        SELECT
            (SELECT COUNT(*) FROM users) AS users,
            (SELECT COUNT(*) FROM businesses WHERE status = 'active') AS businesses,
            (SELECT COUNT(*) FROM businesses WHERE status = 'pending') AS businesses_pending,
            (SELECT COUNT(*) FROM subscriptions WHERE current_period_end > @now) AS subscribers,
            (SELECT IFNULL(SUM(p.price_cents), 0) FROM subscriptions s JOIN plans p ON p.id = s.plan_id
                WHERE s.current_period_end > @now AND s.is_trial = 0) AS mrr_cents,
            (SELECT IFNULL(SUM(amount_cents), 0) FROM payments WHERE status = 'approved' AND paid_at >= @month) AS revenue_month_cents,
            (SELECT IFNULL(SUM(amount_cents), 0) FROM payments WHERE status = 'approved') AS revenue_total_cents,
            (SELECT COUNT(*) FROM ads WHERE status = 'active' AND ends_at > @now) AS ads_running,
            (SELECT COUNT(*) FROM reports WHERE status = 'open') AS open_reports,
            (SELECT COUNT(*) FROM claims WHERE status = 'pending') AS pending_claims,
            (SELECT COUNT(*) FROM posts) AS posts
    `).get({ now, month: monthStart });
    res.json({ overview });
});

router.get('/businesses', (req, res) => {
    const where = ['1 = 1'];
    const params = {};
    if(['active', 'pending', 'suspended'].includes(req.query.status)){
        where.push('b.status = @status');
        params.status = req.query.status;
    }
    if(req.query.owner === 'none'){
        where.push('b.owner_id IS NULL');
    }
    const query = normalize(req.query.q);
    if(query){
        where.push('b.search_text LIKE @q');
        params.q = `%${query}%`;
    }
    const rows = db.prepare(`
        SELECT b.id, b.name, b.slug, b.category, b.bairro, b.status, b.verified, b.created_at, b.owner_id, b.source,
            u.name AS owner_name, u.email AS owner_email
        FROM businesses b LEFT JOIN users u ON u.id = b.owner_id
        WHERE ${where.join(' AND ')}
        ORDER BY (b.status = 'pending') DESC, b.id DESC
        LIMIT 500
    `).all(params);
    res.json({
        businesses: rows.map((row) => ({ ...row, verified: Boolean(row.verified), subscription: subscriptionOf(row.id) }))
    });
});

router.patch('/businesses/:id', (req, res) => {
    const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id) || 0);
    if(!business){
        fail(404, 'Comércio não encontrado.');
    }
    const status = oneOf(req.body.status, 'Situação', ['active', 'pending', 'suspended'], business.status);
    const verified = req.body.verified === undefined ? business.verified : (req.body.verified ? 1 : 0);
    db.prepare('UPDATE businesses SET status = ?, verified = ? WHERE id = ?').run(status, verified, business.id);
    if(business.status === 'pending' && status === 'active'){
        notify(business.owner_id || business.created_by, {
            type: 'admin',
            title: `${business.name} foi aprovado e já aparece no mapa`,
            link: `/c/${business.slug}`
        });
    }
    if(business.status !== 'suspended' && status === 'suspended'){
        notify(business.owner_id, {
            type: 'admin',
            title: `${business.name} foi suspenso pela administração`,
            body: 'Fale com a equipe do aplicativo para regularizar.'
        });
    }
    res.json({ ok: true });
});

// Libera um plano sem passar pelo gateway (ex.: o comerciante pagou em dinheiro ou ganhou uma cortesia).
router.post('/businesses/:id/grant', (req, res) => {
    const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.params.id) || 0);
    if(!business){
        fail(404, 'Comércio não encontrado.');
    }
    const plan = getPlan(req.body.plan_id);
    if(!plan){
        fail(400, 'Escolha um plano.');
    }
    const days = integer(req.body.days, 'Dias', { min: 1, max: 366 });
    const amount = integer(req.body.amount_cents, 'Valor recebido', { min: 0, max: 100000000, required: false }) || 0;
    const now = nowISO();
    const end = db.transaction(() => {
        const until = extendSubscription(business.id, plan.id, days);
        db.prepare(`
            INSERT INTO payments (reference, business_id, user_id, kind, plan_id, days, description, amount_cents,
                method, provider, status, paid_at, applied, created_at)
            VALUES (?, ?, ?, 'plan', ?, ?, ?, ?, 'manual', 'manual', 'approved', ?, 1, ?)
        `).run(
            `manual_${crypto.randomBytes(8).toString('hex')}`,
            business.id, req.user.id, plan.id, days,
            `${plan.name} - ${business.name} (liberado pela administração)`,
            amount, now, now
        );
        return until;
    })();
    notify(business.owner_id, {
        type: 'payment',
        title: `${plan.name} liberado para ${business.name}`,
        body: `Válido até ${new Date(end).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
        link: '/painel'
    });
    res.json({ ok: true, current_period_end: end });
});

router.get('/claims', (req, res) => {
    const claims = db.prepare(`
        SELECT c.id, c.message, c.created_at, b.id AS business_id, b.name AS business_name, b.slug AS business_slug,
            u.name AS user_name, u.email AS user_email
        FROM claims c
        JOIN businesses b ON b.id = c.business_id
        JOIN users u ON u.id = c.user_id
        WHERE c.status = 'pending'
        ORDER BY c.id
    `).all();
    res.json({ claims });
});

router.post('/claims/:id', (req, res) => {
    const claim = db.prepare(`
        SELECT c.*, b.owner_id, b.name AS business_name, b.slug AS business_slug
        FROM claims c JOIN businesses b ON b.id = c.business_id
        WHERE c.id = ? AND c.status = 'pending'
    `).get(Number(req.params.id) || 0);
    if(!claim){
        fail(404, 'Pedido não encontrado.');
    }
    const action = oneOf(req.body.action, 'Ação', ['approve', 'reject']);
    if(action === 'approve'){
        if(claim.owner_id){
            fail(409, 'Este comércio já tem um responsável.');
        }
        db.transaction(() => {
            db.prepare(`UPDATE businesses SET owner_id = ?, status = 'active' WHERE id = ?`).run(claim.user_id, claim.business_id);
            db.prepare(`UPDATE claims SET status = 'approved' WHERE id = ?`).run(claim.id);
            db.prepare(`UPDATE claims SET status = 'rejected' WHERE business_id = ? AND status = 'pending'`).run(claim.business_id);
        })();
        notify(claim.user_id, {
            type: 'admin',
            title: `Agora você administra ${claim.business_name}`,
            body: 'Complete o perfil e assine um plano para começar a publicar.',
            link: '/painel'
        });
    }else{
        db.prepare(`UPDATE claims SET status = 'rejected' WHERE id = ?`).run(claim.id);
        notify(claim.user_id, {
            type: 'admin',
            title: `Não foi possível confirmar que ${claim.business_name} é seu`,
            body: 'Fale com a equipe do aplicativo para enviar um comprovante.'
        });
    }
    res.json({ ok: true });
});

router.get('/payments', (req, res) => {
    const payments = db.prepare(`
        SELECT p.id, p.kind, p.description, p.amount_cents, p.method, p.provider, p.status, p.paid_at, p.created_at,
            b.name AS business_name, b.slug AS business_slug
        FROM payments p JOIN businesses b ON b.id = p.business_id
        ORDER BY p.id DESC
        LIMIT 200
    `).all();
    res.json({ payments });
});

// ---- denúncias ----

const TARGETS = {
    post: {
        preview: (id) => db.prepare(`
            SELECT p.caption AS text, b.name AS author, '/p/' || p.id AS link
            FROM posts p JOIN businesses b ON b.id = p.business_id WHERE p.id = ?
        `).get(id),
        remove: (id) => db.prepare('DELETE FROM posts WHERE id = ?').run(id)
    },comment: {
        preview: (id) => db.prepare(`
            SELECT c.text, u.name AS author, '/p/' || c.post_id AS link
            FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?
        `).get(id),
        remove: (id) => db.prepare('DELETE FROM comments WHERE id = ?').run(id)
    },notice: {
        preview: (id) => db.prepare(`
            SELECT n.title || ' - ' || n.text AS text, u.name AS author, '/mural' AS link
            FROM notices n JOIN users u ON u.id = n.user_id WHERE n.id = ?
        `).get(id),
        remove: (id) => db.prepare('DELETE FROM notices WHERE id = ?').run(id)
    },business: {
        preview: (id) => db.prepare(`SELECT description AS text, name AS author, '/c/' || slug AS link FROM businesses WHERE id = ?`).get(id),
        remove: (id) => db.prepare(`UPDATE businesses SET status = 'suspended' WHERE id = ?`).run(id)
    }
};

router.get('/reports', (req, res) => {
    const reports = db.prepare(`
        SELECT r.id, r.target_type, r.target_id, r.reason, r.created_at, u.name AS reporter
        FROM reports r LEFT JOIN users u ON u.id = r.user_id
        WHERE r.status = 'open'
        ORDER BY r.id
        LIMIT 200
    `).all();
    res.json({
        reports: reports.map((report) => ({ ...report, target: TARGETS[report.target_type].preview(report.target_id) || null }))
    });
});

// "remove" apaga o conteúdo (ou suspende o comércio); "dismiss" só arquiva a denúncia.
router.post('/reports/:id', (req, res) => {
    const report = db.prepare(`SELECT * FROM reports WHERE id = ? AND status = 'open'`).get(Number(req.params.id) || 0);
    if(!report){
        fail(404, 'Denúncia não encontrada.');
    }
    const action = oneOf(req.body.action, 'Ação', ['remove', 'dismiss']);
    if(action === 'remove'){
        TARGETS[report.target_type].remove(report.target_id);
    }
    // Fecha todas as denúncias abertas sobre o mesmo conteúdo.
    db.prepare(`UPDATE reports SET status = ? WHERE target_type = ? AND target_id = ? AND status = 'open'`)
        .run(action === 'remove' ? 'removed' : 'dismissed', report.target_type, report.target_id);
    res.json({ ok: true });
});

// ---- preços e ajustes ----

router.get('/settings', (req, res) => {
    res.json({
        plans: listPlans(),
        ad_packages: listAdPackages(),
        settings: { trial_days: Number(getSetting('trial_days')) || 0 }
    });
});

router.put('/plans/:id', (req, res) => {
    const price = integer(req.body.price_cents, 'Preço', { min: 100, max: 100000000 });
    const result = db.prepare('UPDATE plans SET price_cents = ? WHERE id = ?').run(price, req.params.id);
    if(!result.changes){
        fail(404, 'Plano não encontrado.');
    }
    res.json({ ok: true });
});

router.put('/ad-packages/:id', (req, res) => {
    const price = integer(req.body.price_cents, 'Preço', { min: 100, max: 100000000 });
    const result = db.prepare('UPDATE ad_packages SET price_cents = ? WHERE id = ?').run(price, req.params.id);
    if(!result.changes){
        fail(404, 'Pacote não encontrado.');
    }
    res.json({ ok: true });
});

router.put('/settings', (req, res) => {
    const trialDays = integer(req.body.trial_days, 'Dias de teste grátis', { min: 0, max: 90 });
    db.prepare(`INSERT INTO settings (key, value) VALUES ('trial_days', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`)
        .run(String(trialDays));
    res.json({ ok: true });
});

// ---- usuários ----

router.get('/users', (req, res) => {
    const query = String(req.query.q || '').trim().toLowerCase();
    const rows = db.prepare(`
        SELECT u.id, u.name, u.email, u.role, u.bairro, u.blocked, u.created_at,
            (SELECT COUNT(*) FROM businesses b WHERE b.owner_id = u.id) AS businesses
        FROM users u
        WHERE (@q = '' OR LOWER(u.name) LIKE @like OR LOWER(u.email) LIKE @like)
        ORDER BY u.id DESC
        LIMIT 300
    `).all({ q: query, like: `%${query}%` });
    res.json({ users: rows.map((user) => ({ ...user, blocked: Boolean(user.blocked) })) });
});

function targetUser(req){
    const user = db.prepare('SELECT id, name, email, role, blocked FROM users WHERE id = ?').get(Number(req.params.id) || 0);
    if(!user){
        fail(404, 'Usuário não encontrado.');
    }
    if(user.id === req.user.id){
        fail(409, 'Use a tela "Minha conta" para alterar a sua própria conta.');
    }
    return user;
}

// Tornar administrador, tirar o acesso de administrador, bloquear ou desbloquear.
router.patch('/users/:id', (req, res) => {
    const user = targetUser(req);
    const role = oneOf(req.body.role, 'Perfil', ['user', 'admin'], user.role);
    const blocked = req.body.blocked === undefined ? user.blocked : (req.body.blocked ? 1 : 0);
    db.prepare('UPDATE users SET role = ?, blocked = ? WHERE id = ?').run(role, blocked, user.id);
    res.json({ ok: true });
});

// Enquanto não há recuperação por e-mail: a administração gera uma senha provisória e passa para a pessoa.
router.post('/users/:id/reset-password', (req, res) => {
    const user = targetUser(req);
    const password = randomCode(10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 10), user.id);
    notify(user.id, { type: 'admin', title: 'Sua senha foi redefinida pela administração', body: 'Troque a senha provisória em Minha conta.', link: '/conta' });
    res.json({ password });
});

// ---- gráficos do resumo ----

function brDay(iso){
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
}

router.get('/charts', (req, res) => {
    // Receita aprovada nos últimos 6 meses.
    const months = [];
    const cursor = new Date(`${todayBR().slice(0, 7)}-15T12:00:00Z`);
    for(let back = 5; back >= 0; back--){
        const date = new Date(cursor);
        date.setUTCMonth(cursor.getUTCMonth() - back);
        months.push(date.toISOString().slice(0, 7));
    }
    const revenue = Object.fromEntries(months.map((month) => [month, 0]));
    const paid = db.prepare(`SELECT paid_at, amount_cents FROM payments WHERE status = 'approved' AND paid_at >= ?`).all(`${months[0]}-01T00:00:00.000Z`);
    for(const payment of paid){
        const month = brDay(payment.paid_at).slice(0, 7);
        if(month in revenue){
            revenue[month] += payment.amount_cents;
        }
    }
    // Cadastros novos (moradores e comércios) nos últimos 14 dias.
    const days = {};
    for(let offset = -13; offset <= 0; offset++){
        days[todayBR(offset)] = { users: 0, businesses: 0 };
    }
    const since = addDays(nowISO(), -15);
    for(const row of db.prepare('SELECT created_at FROM users WHERE created_at >= ?').all(since)){
        const day = brDay(row.created_at);
        if(days[day]){
            days[day].users++;
        }
    }
    for(const row of db.prepare('SELECT created_at FROM businesses WHERE created_at >= ?').all(since)){
        const day = brDay(row.created_at);
        if(days[day]){
            days[day].businesses++;
        }
    }
    res.json({
        revenue: months.map((month) => ({ month, cents: revenue[month] })),
        signups: Object.entries(days).map(([day, values]) => ({ day, ...values }))
    });
});

// ---- assinaturas: quem está para vencer, quem venceu ----

router.get('/subscriptions', (req, res) => {
    const now = nowISO();
    const rows = db.prepare(`
        SELECT s.business_id, s.plan_id, s.current_period_end, s.is_trial, p.name AS plan_name,
            b.name AS business_name, b.slug AS business_slug, b.whatsapp, u.name AS owner_name, u.email AS owner_email
        FROM subscriptions s
        JOIN businesses b ON b.id = s.business_id
        JOIN plans p ON p.id = s.plan_id
        LEFT JOIN users u ON u.id = b.owner_id
        ORDER BY s.current_period_end
        LIMIT 1000
    `).all();
    const subscriptions = rows.map((row) => {
        const daysLeft = Math.ceil((new Date(row.current_period_end).getTime() - Date.now()) / 86400000);
        const state = row.current_period_end <= now ? 'expired' : (daysLeft <= 7 ? 'expiring' : 'active');
        return { ...row, is_trial: Boolean(row.is_trial), days_left: Math.max(0, daysLeft), state };
    });
    const filter = ['expired', 'expiring', 'active'].includes(req.query.state) ? req.query.state : null;
    res.json({ subscriptions: filter ? subscriptions.filter((item) => item.state === filter) : subscriptions });
});

// ---- comunicados: uma notificação para muita gente de uma vez ----

router.post('/broadcast', (req, res) => {
    const audience = oneOf(req.body.audience, 'Público', ['all', 'merchants', 'subscribers']);
    const title = text(req.body.title, 'Título', { min: 3, max: 80 });
    const body = text(req.body.body, 'Mensagem', { max: 300, required: false });
    const link = typeof req.body.link === 'string' && /^\/[\w\-/?=&%.]*$/.test(req.body.link) ? req.body.link : null;
    const queries = {
        all: 'SELECT id FROM users WHERE blocked = 0',
        merchants: 'SELECT DISTINCT u.id FROM users u JOIN businesses b ON b.owner_id = u.id WHERE u.blocked = 0',
        subscribers: `SELECT DISTINCT u.id FROM users u JOIN businesses b ON b.owner_id = u.id
            JOIN subscriptions s ON s.business_id = b.id WHERE u.blocked = 0 AND s.current_period_end > @now`
    };
    const users = db.prepare(queries[audience]).all(audience === 'subscribers' ? { now: nowISO() } : {});
    db.transaction(() => {
        for(const user of users){
            notify(user.id, { type: 'admin', title, body, link });
        }
    })();
    res.status(201).json({ sent: users.length });
});

// ---- anúncios: ver todos e tirar do ar se for preciso ----

router.get('/ads', (req, res) => {
    const now = nowISO();
    const ads = db.prepare(`
        SELECT a.id, a.title, a.text, a.image_url, a.status, a.days, a.starts_at, a.ends_at, a.impressions, a.clicks, a.created_at,
            b.name AS business_name, b.slug AS business_slug
        FROM ads a JOIN businesses b ON b.id = a.business_id
        ORDER BY a.id DESC LIMIT 300
    `).all().map((ad) => ({ ...ad, state: ad.status === 'active' && ad.ends_at <= now ? 'ended' : ad.status }));
    res.json({ ads });
});

router.patch('/ads/:id', (req, res) => {
    const ad = db.prepare('SELECT a.*, b.owner_id, b.name AS business_name FROM ads a JOIN businesses b ON b.id = a.business_id WHERE a.id = ?').get(Number(req.params.id) || 0);
    if(!ad){
        fail(404, 'Anúncio não encontrado.');
    }
    const status = oneOf(req.body.status, 'Situação', ['active', 'suspended']);
    if(ad.status === 'awaiting_payment'){
        fail(409, 'Este anúncio ainda não foi pago.');
    }
    db.prepare('UPDATE ads SET status = ? WHERE id = ?').run(status, ad.id);
    if(status === 'suspended' && ad.status !== 'suspended'){
        notify(ad.owner_id, { type: 'admin', title: 'Seu anúncio foi suspenso pela administração', body: ad.title, link: '/painel/anuncios' });
    }
    res.json({ ok: true });
});

// ---- mural: fixar um aviso oficial no topo ----

router.patch('/notices/:id', (req, res) => {
    const result = db.prepare('UPDATE notices SET pinned = ? WHERE id = ?').run(req.body.pinned ? 1 : 0, Number(req.params.id) || 0);
    if(!result.changes){
        fail(404, 'Aviso não encontrado.');
    }
    res.json({ ok: true });
});

// ---- planilhas (CSV que abre no Excel e no Google Planilhas) ----

function csvCell(value){
    let cell = value === null || value === undefined ? '' : String(value);
    // Evita que um nome começando com = + - @ seja executado como fórmula ao abrir a planilha.
    if(/^[=+\-@\t\r]/.test(cell)){
        cell = `'${cell}`;
    }
    return `"${cell.replace(/"/g, '""')}"`;
}

function sendCsv(res, name, header, rows){
    const lines = [header, ...rows].map((row) => row.map(csvCell).join(';'));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}-${todayBR()}.csv"`);
    res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
}

const money = (cents) => (cents / 100).toFixed(2).replace('.', ',');

router.get('/export/:kind', (req, res) => {
    const kind = oneOf(req.params.kind, 'Planilha', ['businesses', 'payments', 'users']);
    if(kind === 'businesses'){
        const rows = db.prepare(`
            SELECT b.name, b.category, b.bairro, b.address, b.whatsapp, b.status, b.created_at, u.name AS owner_name, u.email AS owner_email,
                (SELECT p.name FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.business_id = b.id AND s.current_period_end > @now) AS plan,
                (SELECT s.current_period_end FROM subscriptions s WHERE s.business_id = b.id) AS period_end
            FROM businesses b LEFT JOIN users u ON u.id = b.owner_id ORDER BY b.name COLLATE NOCASE
        `).all({ now: nowISO() });
        return sendCsv(res, 'comercios', ['Comércio', 'Categoria', 'Bairro', 'Endereço', 'WhatsApp', 'Situação', 'Cadastro', 'Responsável', 'E-mail', 'Plano ativo', 'Plano até'],
            rows.map((row) => [row.name, row.category, row.bairro, row.address, row.whatsapp, row.status, brDay(row.created_at), row.owner_name, row.owner_email, row.plan, row.period_end ? brDay(row.period_end) : '']));
    }
    if(kind === 'payments'){
        const rows = db.prepare(`
            SELECT p.created_at, p.paid_at, p.description, p.amount_cents, p.method, p.provider, p.status, b.name AS business_name
            FROM payments p JOIN businesses b ON b.id = p.business_id ORDER BY p.id DESC
        `).all();
        return sendCsv(res, 'pagamentos', ['Criado em', 'Pago em', 'Comércio', 'Descrição', 'Valor (R$)', 'Forma', 'Origem', 'Situação'],
            rows.map((row) => [brDay(row.created_at), row.paid_at ? brDay(row.paid_at) : '', row.business_name, row.description, money(row.amount_cents), row.method, row.provider, row.status]));
    }
    const rows = db.prepare('SELECT name, email, bairro, role, blocked, created_at FROM users ORDER BY id').all();
    return sendCsv(res, 'usuarios', ['Nome', 'E-mail', 'Bairro', 'Perfil', 'Bloqueado', 'Cadastro'],
        rows.map((row) => [row.name, row.email, row.bairro, row.role, row.blocked ? 'sim' : 'não', brDay(row.created_at)]));
});
