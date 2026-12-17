import crypto from 'node:crypto';
import { Router } from 'express';
import { db, getPlan, listPlans, listAdPackages, getSetting } from '../db.js';
import { requireAdmin } from '../auth.js';
import { subscriptionOf, extendSubscription, notify } from '../services.js';
import { oneOf, integer, normalize, nowISO, fail } from '../util.js';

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
    const query = normalize(req.query.q);
    if(query){
        where.push('b.search_text LIKE @q');
        params.q = `%${query}%`;
    }
    const rows = db.prepare(`
        SELECT b.id, b.name, b.slug, b.category, b.bairro, b.status, b.verified, b.created_at, b.owner_id,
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
