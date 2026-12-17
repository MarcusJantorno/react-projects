import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { requireFeature, notify } from '../services.js';
import { text, integer, dateOnly, randomCode, nowISO, todayBR, fail } from '../util.js';

export const router = Router();

// Cupons disponíveis (de um comércio ou de toda a região), já dizendo se o morador pegou o dele.
router.get('/', (req, res) => {
    const viewer = req.user;
    const where = [`b.status = 'active'`, 'c.active = 1', 'c.valid_until >= @today'];
    const params = { today: todayBR(), viewer: viewer ? viewer.id : 0 };
    if(Number(req.query.business_id) > 0){
        where.push('b.id = @business_id');
        params.business_id = Number(req.query.business_id);
    }
    const rows = db.prepare(`
        SELECT c.id, c.title, c.description, c.valid_until, c.max_claims,
            b.id AS business_id, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo,
            (SELECT COUNT(*) FROM coupon_claims cc WHERE cc.coupon_id = c.id) AS claimed,
            (SELECT cc.code FROM coupon_claims cc WHERE cc.coupon_id = c.id AND cc.user_id = @viewer) AS my_code,
            (SELECT cc.used_at FROM coupon_claims cc WHERE cc.coupon_id = c.id AND cc.user_id = @viewer) AS my_used_at
        FROM coupons c
        JOIN businesses b ON b.id = c.business_id
        WHERE ${where.join(' AND ')}
        ORDER BY c.id DESC
        LIMIT 200
    `).all(params);
    res.json({
        coupons: rows.map((coupon) => ({ ...coupon, sold_out: coupon.max_claims !== null && coupon.claimed >= coupon.max_claims }))
    });
});

// Carteira do morador: os cupons que ele pegou.
router.get('/mine', requireAuth, (req, res) => {
    const coupons = db.prepare(`
        SELECT cc.code, cc.used_at, cc.created_at, c.id, c.title, c.description, c.valid_until, c.active,
            b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo
        FROM coupon_claims cc
        JOIN coupons c ON c.id = cc.coupon_id
        JOIN businesses b ON b.id = c.business_id
        WHERE cc.user_id = ?
        ORDER BY cc.id DESC
        LIMIT 200
    `).all(req.user.id);
    res.json({ today: todayBR(), coupons });
});

router.get('/manage', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const coupons = db.prepare(`
        SELECT c.*,
            (SELECT COUNT(*) FROM coupon_claims cc WHERE cc.coupon_id = c.id) AS claimed,
            (SELECT COUNT(*) FROM coupon_claims cc WHERE cc.coupon_id = c.id AND cc.used_at IS NOT NULL) AS used
        FROM coupons c WHERE c.business_id = ? ORDER BY c.id DESC LIMIT 100
    `).all(business.id);
    res.json({ today: todayBR(), coupons });
});

router.post('/', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    requireFeature(business, 'coupons');
    const validUntil = dateOnly(req.body.valid_until, 'Válido até');
    if(validUntil < todayBR() || validUntil > todayBR(120)){
        fail(400, 'A validade precisa ficar entre hoje e os próximos 120 dias.');
    }
    const result = db.prepare(`
        INSERT INTO coupons (business_id, title, description, valid_until, max_claims, created_at) VALUES (?, ?, ?, ?, ?, ?)
    `).run(
        business.id,
        text(req.body.title, 'Título', { min: 3, max: 80 }),
        text(req.body.description, 'Regras', { max: 300, required: false }),
        validUntil,
        integer(req.body.max_claims, 'Quantidade', { min: 1, max: 100000, required: false }),
        nowISO()
    );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
});

// Encerrar não apaga: quem já pegou o cupom continua com o registro na carteira.
router.delete('/:id', requireAuth, (req, res) => {
    const coupon = db.prepare('SELECT id, business_id FROM coupons WHERE id = ?').get(Number(req.params.id) || 0);
    if(!coupon){
        fail(404, 'Cupom não encontrado.');
    }
    ownedBusiness(req, coupon.business_id);
    db.prepare('UPDATE coupons SET active = 0 WHERE id = ?').run(coupon.id);
    res.json({ ok: true });
});

// O morador pega o cupom e recebe um código só dele para mostrar no balcão.
router.post('/:id/claim', requireAuth, (req, res) => {
    const claim = db.transaction(() => {
        const coupon = db.prepare(`
            SELECT c.*, b.owner_id FROM coupons c JOIN businesses b ON b.id = c.business_id
            WHERE c.id = ? AND c.active = 1 AND b.status = 'active'
        `).get(Number(req.params.id) || 0);
        if(!coupon || coupon.valid_until < todayBR()){
            fail(404, 'Este cupom não está mais disponível.');
        }
        const existing = db.prepare('SELECT code FROM coupon_claims WHERE coupon_id = ? AND user_id = ?').get(coupon.id, req.user.id);
        if(existing){
            return existing.code;
        }
        const claimed = db.prepare('SELECT COUNT(*) AS total FROM coupon_claims WHERE coupon_id = ?').get(coupon.id).total;
        if(coupon.max_claims !== null && claimed >= coupon.max_claims){
            fail(409, 'Os cupons desta promoção acabaram.');
        }
        let code = randomCode();
        while(db.prepare('SELECT 1 FROM coupon_claims WHERE code = ?').get(code)){
            code = randomCode();
        }
        db.prepare('INSERT INTO coupon_claims (coupon_id, user_id, code, created_at) VALUES (?, ?, ?, ?)').run(coupon.id, req.user.id, code, nowISO());
        return code;
    });
    res.status(201).json({ code: claim() });
});

// O comerciante digita o código do cliente no balcão e dá baixa no cupom.
router.post('/redeem', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    const code = String(req.body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if(!code){
        fail(400, 'Digite o código do cupom.');
    }
    const claim = db.prepare(`
        SELECT cc.id, cc.used_at, cc.user_id, c.title, c.valid_until, u.name AS user_name
        FROM coupon_claims cc
        JOIN coupons c ON c.id = cc.coupon_id
        JOIN users u ON u.id = cc.user_id
        WHERE cc.code = ? AND c.business_id = ?
    `).get(code, business.id);
    if(!claim){
        fail(404, 'Código não encontrado para este comércio.');
    }
    if(claim.used_at){
        fail(409, 'Este cupom já foi usado.');
    }
    if(claim.valid_until < todayBR()){
        fail(409, 'Este cupom está vencido.');
    }
    db.prepare('UPDATE coupon_claims SET used_at = ? WHERE id = ?').run(nowISO(), claim.id);
    notify(claim.user_id, { type: 'coupon', title: `Cupom usado em ${business.name}`, body: claim.title, link: '/cupons' });
    res.json({ ok: true, title: claim.title, user_name: claim.user_name });
});
