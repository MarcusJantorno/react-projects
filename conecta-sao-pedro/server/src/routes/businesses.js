import { Router } from 'express';
import QRCode from 'qrcode';
import { config, APP, BAIRROS, CATEGORIES, DEFAULT_PLANS } from '../config.js';
import { db, getSetting } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { BUSINESS_SELECT, presentBusiness, subscriptionOf, extendSubscription, notify, track } from '../services.js';
import { text, oneOf, integer, coordinate, imageUrl, onlyDigits, normalize, slugify, nowISO, todayBR, fail } from '../util.js';

export const router = Router();

const bairroNames = BAIRROS.map((bairro) => bairro.name);
const categoryIds = CATEGORIES.map((category) => category.id);
const EVENT_TYPES = ['view', 'whatsapp', 'route', 'phone', 'order'];

function parsePhone(value, label){
    let digits = onlyDigits(value);
    if(!digits){
        return null;
    }
    if(digits.length >= 12 && digits.startsWith('55')){
        digits = digits.slice(2);
    }
    if(digits.length < 10 || digits.length > 11){
        fail(400, `${label} inválido. Informe o DDD e o número, por exemplo 27 99999-0000.`);
    }
    return digits;
}

// Horários: { "0": { open: "08:00", close: "18:00" } | null, ... } com 0 = domingo.
function parseHours(value){
    if(!value || typeof value !== 'object'){
        return null;
    }
    const hours = {};
    for(let day = 0; day < 7; day++){
        const slot = value[day];
        if(slot && typeof slot === 'object' && /^\d{2}:\d{2}$/.test(slot.open) && /^\d{2}:\d{2}$/.test(slot.close)){
            hours[day] = { open: slot.open, close: slot.close };
        }else{
            hours[day] = null;
        }
    }
    return JSON.stringify(hours);
}

function parseBusiness(body){
    const name = text(body.name, 'Nome do comércio', { min: 2, max: 80 });
    const category = oneOf(body.category, 'Categoria', categoryIds);
    const bairro = oneOf(body.bairro, 'Bairro', bairroNames);
    const description = text(body.description, 'Descrição', { max: 600, required: false });
    const lat = coordinate(body.lat, -90, 90);
    const lng = coordinate(body.lng, -180, 180);
    if((lat === null) !== (lng === null)){
        fail(400, 'Localização inválida.');
    }
    if(lat !== null){
        const [[south, west], [north, east]] = APP.map.bounds;
        if(lat < south || lat > north || lng < west || lng > east){
            fail(400, `Marque no mapa um ponto dentro da ${APP.region}.`);
        }
    }
    const document = onlyDigits(body.document);
    if(document && document.length !== 11 && document.length !== 14){
        fail(400, 'CPF ou CNPJ inválido.');
    }
    const instagram = text(body.instagram, 'Instagram', { max: 40, required: false }).replace(/^@/, '');
    if(instagram && !/^[\w.]+$/.test(instagram)){
        fail(400, 'Informe só o nome de usuário do Instagram, sem link.');
    }
    const categoryName = CATEGORIES.find((item) => item.id === category).name;
    return {
        name,
        category,
        bairro,
        description,
        whatsapp: parsePhone(body.whatsapp, 'WhatsApp'),
        phone: parsePhone(body.phone, 'Telefone'),
        instagram: instagram || null,
        address: text(body.address, 'Endereço', { max: 160, required: false }) || null,
        lat,
        lng,
        logo_url: imageUrl(body.logo_url, 'Logo'),
        cover_url: imageUrl(body.cover_url, 'Capa'),
        hours: parseHours(body.hours),
        document: document || null,
        delivery: body.delivery ? 1 : 0,
        orders_enabled: body.orders_enabled === false ? 0 : 1,
        delivery_fee_cents: integer(body.delivery_fee_cents, 'Taxa de entrega', { min: 0, max: 100000, required: false }) || 0,
        pix_key: text(body.pix_key, 'Chave Pix', { max: 80, required: false }) || null,
        search_text: normalize(`${name} ${categoryName} ${bairro} ${description}`)
    };
}

function uniqueSlug(name){
    const base = slugify(name);
    let slug = base;
    let suffix = 2;
    while(db.prepare('SELECT 1 FROM businesses WHERE slug = ?').get(slug)){
        slug = `${base}-${suffix++}`;
    }
    return slug;
}

router.get('/', (req, res) => {
    const where = [`b.status = 'active'`];
    const params = { now: nowISO() };
    if(categoryIds.includes(req.query.category)){
        where.push('b.category = @category');
        params.category = req.query.category;
    }
    if(bairroNames.includes(req.query.bairro)){
        where.push('b.bairro = @bairro');
        params.bairro = req.query.bairro;
    }
    const query = normalize(req.query.q);
    if(query){
        where.push('b.search_text LIKE @q');
        params.q = `%${query}%`;
    }
    const rows = db.prepare(`
        ${BUSINESS_SELECT}
        WHERE ${where.join(' AND ')}
        ORDER BY (active_plan IS NULL), b.verified DESC, b.name COLLATE NOCASE
        LIMIT 1000
    `).all(params);
    res.json({ businesses: rows.map(presentBusiness) });
});

router.get('/:slug', (req, res) => {
    const row = db.prepare(`${BUSINESS_SELECT} WHERE b.slug = @slug`).get({ now: nowISO(), slug: req.params.slug });
    const viewer = req.user;
    const isOwner = Boolean(row && viewer && (row.owner_id === viewer.id || viewer.role === 'admin'));
    if(!row || (row.status !== 'active' && !isOwner)){
        fail(404, 'Comércio não encontrado.');
    }
    const business = presentBusiness(row);
    business.is_owner = isOwner;
    business.following = false;
    business.my_review = null;
    business.claim_pending = false;
    if(viewer){
        business.following = Boolean(db.prepare('SELECT 1 FROM follows WHERE user_id = ? AND business_id = ?').get(viewer.id, row.id));
        business.my_review = db.prepare('SELECT rating, text FROM reviews WHERE user_id = ? AND business_id = ?').get(viewer.id, row.id) || null;
        business.claim_pending = Boolean(db.prepare(`SELECT 1 FROM claims WHERE user_id = ? AND business_id = ? AND status = 'pending'`).get(viewer.id, row.id));
    }
    business.posts_count = db.prepare('SELECT COUNT(*) AS total FROM posts WHERE business_id = ?').get(row.id).total;
    res.json({ business });
});

// Dois caminhos: o dono cadastra o próprio comércio (entra no ar na hora) ou um morador
// indica um ponto comercial do bairro (fica aguardando a aprovação da administração).
router.post('/', requireAuth, (req, res) => {
    const data = parseBusiness(req.body);
    const isOwner = req.body.mode !== 'suggestion';
    const isAdmin = req.user.role === 'admin';
    if(!isAdmin){
        const recent = db.prepare('SELECT COUNT(*) AS total FROM businesses WHERE created_by = ? AND created_at > ?')
            .get(req.user.id, new Date(Date.now() - 86400000).toISOString()).total;
        if(recent >= 5){
            fail(429, 'Você já cadastrou vários comércios hoje. Tente de novo amanhã.');
        }
    }
    const create = db.transaction(() => {
        const result = db.prepare(`
            INSERT INTO businesses (owner_id, created_by, name, slug, category, description, whatsapp, phone, instagram, address,
                bairro, lat, lng, logo_url, cover_url, hours, document, delivery, orders_enabled, delivery_fee_cents, pix_key,
                status, search_text, created_at)
            VALUES (@owner_id, @created_by, @name, @slug, @category, @description, @whatsapp, @phone, @instagram, @address,
                @bairro, @lat, @lng, @logo_url, @cover_url, @hours, @document, @delivery, @orders_enabled, @delivery_fee_cents, @pix_key,
                @status, @search_text, @created_at)
        `).run({
            ...data,
            owner_id: isOwner ? req.user.id : null,
            created_by: req.user.id,
            slug: uniqueSlug(data.name),
            status: isOwner || isAdmin ? 'active' : 'pending',
            created_at: nowISO()
        });
        const id = Number(result.lastInsertRowid);
        const trialDays = Number(getSetting('trial_days')) || 0;
        if(isOwner && trialDays > 0){
            extendSubscription(id, DEFAULT_PLANS[0].id, trialDays, { trial: true });
        }
        return id;
    });
    const id = create();
    const business = db.prepare('SELECT id, slug, status FROM businesses WHERE id = ?').get(id);
    res.status(201).json({ business });
});

router.get('/:id/manage', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.params.id);
    const { search_text: searchText, ...rest } = business;
    res.json({
        business: { ...rest, hours: business.hours ? JSON.parse(business.hours) : null, delivery: Boolean(business.delivery), orders_enabled: Boolean(business.orders_enabled) },
        subscription: subscriptionOf(business.id)
    });
});

router.put('/:id', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.params.id);
    const data = parseBusiness(req.body);
    db.prepare(`
        UPDATE businesses SET name = @name, category = @category, description = @description, whatsapp = @whatsapp,
            phone = @phone, instagram = @instagram, address = @address, bairro = @bairro, lat = @lat, lng = @lng,
            logo_url = @logo_url, cover_url = @cover_url, hours = @hours, document = @document, delivery = @delivery,
            orders_enabled = @orders_enabled, delivery_fee_cents = @delivery_fee_cents, pix_key = @pix_key,
            search_text = @search_text
        WHERE id = @id
    `).run({ ...data, id: business.id });
    res.json({ ok: true });
});

router.post('/:id/follow', requireAuth, (req, res) => {
    const business = db.prepare(`SELECT id FROM businesses WHERE id = ? AND status = 'active'`).get(Number(req.params.id) || 0);
    if(!business){
        fail(404, 'Comércio não encontrado.');
    }
    db.prepare('INSERT OR IGNORE INTO follows (user_id, business_id, created_at) VALUES (?, ?, ?)').run(req.user.id, business.id, nowISO());
    res.json({ following: true });
});

router.delete('/:id/follow', requireAuth, (req, res) => {
    db.prepare('DELETE FROM follows WHERE user_id = ? AND business_id = ?').run(req.user.id, Number(req.params.id) || 0);
    res.json({ following: false });
});

// "Este comércio é meu": o pedido vai para a administração conferir antes de entregar o perfil.
router.post('/:id/claim', requireAuth, (req, res) => {
    const business = db.prepare('SELECT id, owner_id, name FROM businesses WHERE id = ?').get(Number(req.params.id) || 0);
    if(!business){
        fail(404, 'Comércio não encontrado.');
    }
    if(business.owner_id){
        fail(409, 'Este comércio já tem um responsável.');
    }
    if(db.prepare(`SELECT 1 FROM claims WHERE business_id = ? AND user_id = ? AND status = 'pending'`).get(business.id, req.user.id)){
        fail(409, 'Seu pedido já está em análise.');
    }
    const message = text(req.body.message, 'Mensagem', { max: 300, required: false });
    db.prepare('INSERT INTO claims (business_id, user_id, message, created_at) VALUES (?, ?, ?, ?)')
        .run(business.id, req.user.id, message, nowISO());
    const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all();
    for(const admin of admins){
        notify(admin.id, { type: 'admin', title: 'Novo pedido de posse de comércio', body: business.name, link: '/admin' });
    }
    res.status(201).json({ ok: true });
});

router.post('/:id/event', (req, res) => {
    const type = oneOf(req.body.type, 'Tipo', EVENT_TYPES);
    const business = db.prepare('SELECT id FROM businesses WHERE id = ?').get(Number(req.params.id) || 0);
    if(business){
        track(business.id, type);
    }
    res.json({ ok: true });
});

router.get('/:id/reviews', (req, res) => {
    const reviews = db.prepare(`
        SELECT r.rating, r.text, r.created_at, u.name AS user_name, u.avatar_url AS user_avatar
        FROM reviews r JOIN users u ON u.id = r.user_id
        WHERE r.business_id = ?
        ORDER BY r.created_at DESC
        LIMIT 100
    `).all(Number(req.params.id) || 0);
    res.json({ reviews });
});

router.post('/:id/reviews', requireAuth, (req, res) => {
    const business = db.prepare(`SELECT id, owner_id, name, slug FROM businesses WHERE id = ? AND status = 'active'`).get(Number(req.params.id) || 0);
    if(!business){
        fail(404, 'Comércio não encontrado.');
    }
    if(business.owner_id === req.user.id){
        fail(403, 'Você não pode avaliar o próprio comércio.');
    }
    const rating = integer(req.body.rating, 'Nota', { min: 1, max: 5 });
    const comment = text(req.body.text, 'Comentário', { max: 500, required: false });
    const existing = db.prepare('SELECT 1 FROM reviews WHERE business_id = ? AND user_id = ?').get(business.id, req.user.id);
    db.prepare(`
        INSERT INTO reviews (business_id, user_id, rating, text, created_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (business_id, user_id) DO UPDATE SET rating = excluded.rating, text = excluded.text, created_at = excluded.created_at
    `).run(business.id, req.user.id, rating, comment, nowISO());
    if(!existing){
        notify(business.owner_id, {
            type: 'review',
            title: `${req.user.name} avaliou ${business.name}`,
            body: `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)} ${comment}`.trim(),
            link: `/c/${business.slug}`
        });
    }
    res.status(201).json({ ok: true });
});

// QR Code que leva ao perfil do comércio, para imprimir e colar no balcão ou na vitrine.
router.get('/:id/qrcode', requireAuth, async (req, res) => {
    const business = ownedBusiness(req, req.params.id);
    const url = `${config.publicUrl}/c/${business.slug}`;
    const qr = await QRCode.toDataURL(url, { margin: 2, width: 640, color: { dark: '#0a2350', light: '#ffffff' } });
    res.json({ url, qr });
});

// Painel do comerciante: números dos últimos 30 dias.
router.get('/:id/stats', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.params.id);
    const since = todayBR(-29);
    const rows = db.prepare('SELECT day, type, count FROM business_stats WHERE business_id = ? AND day >= ? ORDER BY day').all(business.id, since);
    const totals = { view: 0, whatsapp: 0, route: 0, phone: 0, order: 0 };
    const days = {};
    for(let offset = -29; offset <= 0; offset++){
        days[todayBR(offset)] = { view: 0, whatsapp: 0, route: 0, phone: 0, order: 0 };
    }
    for(const row of rows){
        if(days[row.day] && row.type in totals){
            days[row.day][row.type] = row.count;
            totals[row.type] += row.count;
        }
    }
    const counts = db.prepare(`
        SELECT
            (SELECT COUNT(*) FROM follows WHERE business_id = @id) AS followers,
            (SELECT COUNT(*) FROM posts WHERE business_id = @id) AS posts,
            (SELECT COUNT(*) FROM post_likes l JOIN posts p ON p.id = l.post_id WHERE p.business_id = @id) AS likes,
            (SELECT COUNT(*) FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.business_id = @id) AS comments,
            (SELECT COUNT(*) FROM coupon_claims cc JOIN coupons c ON c.id = cc.coupon_id WHERE c.business_id = @id) AS coupons_claimed
    `).get({ id: business.id });
    res.json({
        totals,
        counts,
        series: Object.entries(days).map(([day, values]) => ({ day, ...values }))
    });
});
