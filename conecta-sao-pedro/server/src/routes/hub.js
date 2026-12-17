import { Router } from 'express';
import { APP, BAIRROS, CATEGORIES, OFFER_CATEGORIES, OFFER_UNITS, NOTICE_CATEGORIES, LIMITS } from '../config.js';
import { db, listPlans, listAdPackages, getSetting } from '../db.js';
import { gateway } from '../payments/index.js';
import { BUSINESS_SELECT, presentBusiness } from '../services.js';
import { nowISO, todayBR, normalize } from '../util.js';

export const router = Router();

// Tudo o que o aplicativo precisa saber ao abrir: bairros, categorias, planos e preços atuais.
router.get('/meta', (req, res) => {
    res.json({
        app: APP,
        bairros: BAIRROS,
        categories: CATEGORIES,
        offer_categories: OFFER_CATEGORIES,
        offer_units: OFFER_UNITS,
        notice_categories: NOTICE_CATEGORIES,
        plans: listPlans(),
        ad_packages: listAdPackages(),
        limits: LIMITS,
        trial_days: Number(getSetting('trial_days')) || 0,
        payment_provider: gateway.name
    });
});

// Tela inicial: números da região e um resumo do que está acontecendo hoje.
router.get('/hub', (req, res) => {
    const now = nowISO();
    const today = todayBR();
    const counts = db.prepare(`
        SELECT
            (SELECT COUNT(*) FROM businesses WHERE status = 'active') AS businesses,
            (SELECT COUNT(*) FROM offers o JOIN businesses b ON b.id = o.business_id
                WHERE b.status = 'active' AND o.valid_from <= @today AND o.valid_until >= @today) AS offers,
            (SELECT COUNT(*) FROM coupons c JOIN businesses b ON b.id = c.business_id
                WHERE b.status = 'active' AND c.active = 1 AND c.valid_until >= @today) AS coupons,
            (SELECT COUNT(*) FROM notices WHERE expires_at > @now) AS notices
    `).get({ now, today });
    const perBairro = db.prepare(`
        SELECT bairro, COUNT(*) AS total FROM businesses WHERE status = 'active' GROUP BY bairro
    `).all();
    const offers = db.prepare(`
        SELECT o.id, o.product, o.unit, o.price_cents, o.old_price_cents, o.image_url,
            b.id AS business_id, b.name AS business_name, b.slug AS business_slug
        FROM offers o JOIN businesses b ON b.id = o.business_id
        WHERE b.status = 'active' AND o.valid_from <= @today AND o.valid_until >= @today
        ORDER BY (o.old_price_cents IS NULL), o.created_at DESC, o.id DESC
        LIMIT 8
    `).all({ today });
    const notices = db.prepare(`
        SELECT n.id, n.category, n.title, n.bairro, n.created_at
        FROM notices n WHERE n.expires_at > ? ORDER BY n.id DESC LIMIT 4
    `).all(now);
    const newest = db.prepare(`${BUSINESS_SELECT} WHERE b.status = 'active' ORDER BY b.id DESC LIMIT 8`).all({ now });
    res.json({
        counts,
        bairros: BAIRROS.map((bairro) => ({
            name: bairro.name,
            total: (perBairro.find((row) => row.bairro === bairro.name) || { total: 0 }).total
        })),
        offers,
        notices,
        newest: newest.map(presentBusiness)
    });
});

// Busca geral: comércios, produtos do catálogo, ofertas de hoje, publicações e avisos do mural.
// Ignora acentos e maiúsculas; todas as palavras digitadas precisam aparecer.
router.get('/search', (req, res) => {
    const query = normalize(req.query.q);
    const words = query.split(' ').filter(Boolean).slice(0, 5);
    const empty = { query: '', businesses: [], products: [], offers: [], posts: [], notices: [] };
    if(query.length < 2){
        return res.json(empty);
    }
    const matches = (...values) => {
        const haystack = normalize(values.join(' '));
        return words.every((word) => haystack.includes(word));
    };
    const now = nowISO();
    const today = todayBR();
    const params = { now };
    const likes = words.map((word, index) => {
        params[`w${index}`] = `%${word}%`;
        return index;
    });

    const businesses = db.prepare(`
        ${BUSINESS_SELECT}
        WHERE b.status = 'active' AND ${likes.map((index) => `b.search_text LIKE @w${index}`).join(' AND ')}
        ORDER BY (active_plan IS NULL), b.name COLLATE NOCASE LIMIT 8
    `).all(params).map(presentBusiness);

    const offerParams = { today };
    likes.forEach((index) => {
        offerParams[`w${index}`] = params[`w${index}`];
    });
    const offers = db.prepare(`
        SELECT o.id, o.product, o.unit, o.price_cents, o.old_price_cents,
            b.id AS business_id, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo
        FROM offers o JOIN businesses b ON b.id = o.business_id
        WHERE b.status = 'active' AND o.valid_from <= @today AND o.valid_until >= @today
            AND ${likes.map((index) => `o.search_text LIKE @w${index}`).join(' AND ')}
        ORDER BY o.price_cents LIMIT 8
    `).all(offerParams);

    const products = db.prepare(`
        SELECT p.id, p.name, p.description, p.section, p.price_cents, p.image_url,
            b.name AS business_name, b.slug AS business_slug
        FROM products p JOIN businesses b ON b.id = p.business_id
        WHERE p.available = 1 AND b.status = 'active'
        ORDER BY p.id DESC LIMIT 2000
    `).all().filter((item) => matches(item.name, item.description, item.section)).slice(0, 8)
        .map(({ description, section, ...item }) => item);

    const posts = db.prepare(`
        SELECT p.id, p.caption, p.images, p.created_at, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo
        FROM posts p JOIN businesses b ON b.id = p.business_id
        WHERE b.status = 'active'
        ORDER BY p.id DESC LIMIT 500
    `).all().filter((item) => matches(item.caption)).slice(0, 6)
        .map(({ images, caption, ...item }) => ({ ...item, caption: caption.slice(0, 160), image: JSON.parse(images)[0] || null }));

    const notices = db.prepare(`
        SELECT id, category, title, text, bairro, created_at FROM notices WHERE expires_at > ? ORDER BY id DESC LIMIT 500
    `).all(now).filter((item) => matches(item.title, item.text)).slice(0, 6)
        .map(({ text, ...item }) => item);

    res.json({ query, businesses, products, offers, posts, notices });
});
