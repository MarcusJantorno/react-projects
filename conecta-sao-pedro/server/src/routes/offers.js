import { Router } from 'express';
import { OFFER_CATEGORIES, OFFER_UNITS, LIMITS } from '../config.js';
import { db } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { requireFeature, notifyFollowers } from '../services.js';
import { text, oneOf, integer, imageUrl, dateOnly, normalize, nowISO, todayBR, fail } from '../util.js';

export const router = Router();

const offerCategoryIds = OFFER_CATEGORIES.map((category) => category.id);

const OFFER_SELECT = `
    SELECT o.id, o.product, o.search_text, o.category, o.unit, o.price_cents, o.old_price_cents, o.image_url,
        o.valid_from, o.valid_until, o.created_at,
        b.id AS business_id, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo, b.bairro AS business_bairro
    FROM offers o
    JOIN businesses b ON b.id = o.business_id
`;

// Ofertas valendo hoje. Com "q" vira o comparador de preços: mesmo produto, do mais barato para o mais caro.
router.get('/', (req, res) => {
    const today = todayBR();
    const where = [`b.status = 'active'`, 'o.valid_from <= @today', 'o.valid_until >= @today'];
    const params = { today };
    if(offerCategoryIds.includes(req.query.category)){
        where.push('o.category = @category');
        params.category = req.query.category;
    }
    if(Number(req.query.business_id) > 0){
        where.push('b.id = @business_id');
        params.business_id = Number(req.query.business_id);
    }
    const words = normalize(req.query.q).split(' ').filter(Boolean).slice(0, 5);
    words.forEach((word, index) => {
        where.push(`o.search_text LIKE @word${index}`);
        params[`word${index}`] = `%${word}%`;
    });
    const order = words.length ? 'o.price_cents, o.id DESC' : 'o.created_at DESC, o.id DESC';
    const rows = db.prepare(`${OFFER_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 400`).all(params);

    // Marca o menor preço quando o mesmo produto (mesma unidade) aparece em mais de um comércio.
    const groups = new Map();
    for(const row of rows){
        const key = `${row.search_text}|${row.unit}`;
        const group = groups.get(key) || { min: Infinity, businesses: new Set() };
        group.min = Math.min(group.min, row.price_cents);
        group.businesses.add(row.business_id);
        groups.set(key, group);
    }
    const offers = rows.map(({ search_text: searchText, ...offer }) => {
        const group = groups.get(`${searchText}|${offer.unit}`);
        return { ...offer, best_price: group.businesses.size > 1 && offer.price_cents === group.min };
    });
    const markets = db.prepare(`
        SELECT DISTINCT b.id, b.name, b.slug, b.logo_url
        FROM offers o JOIN businesses b ON b.id = o.business_id
        WHERE b.status = 'active' AND o.valid_from <= @today AND o.valid_until >= @today
        ORDER BY b.name COLLATE NOCASE
    `).all({ today });
    res.json({ today, offers, markets });
});

router.get('/mine', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const offers = db.prepare(`
        SELECT id, product, category, unit, price_cents, old_price_cents, image_url, valid_from, valid_until
        FROM offers WHERE business_id = ? AND valid_until >= ?
        ORDER BY valid_until DESC, id DESC
    `).all(business.id, todayBR(-14));
    res.json({ today: todayBR(), offers });
});

function parseItem(item, index){
    const label = `Oferta ${index + 1}`;
    if(!item || typeof item !== 'object'){
        fail(400, `${label}: dados inválidos.`);
    }
    const product = text(item.product, `${label} - produto`, { min: 2, max: 80 });
    const price = integer(item.price_cents, `${label} - preço`, { min: 1, max: 100000000 });
    const oldPrice = integer(item.old_price_cents, `${label} - preço antigo`, { min: 1, max: 100000000, required: false });
    if(oldPrice !== null && oldPrice <= price){
        fail(400, `${label}: o preço antigo precisa ser maior que o preço da oferta.`);
    }
    return {
        product,
        search_text: normalize(product),
        category: oneOf(item.category, `${label} - seção`, offerCategoryIds, 'outros'),
        unit: oneOf(item.unit, `${label} - unidade`, OFFER_UNITS, 'un'),
        price_cents: price,
        old_price_cents: oldPrice,
        image_url: imageUrl(item.image_url, `${label} - foto`)
    };
}

const insertOffer = db.prepare(`
    INSERT INTO offers (business_id, product, search_text, category, unit, price_cents, old_price_cents, image_url, valid_from, valid_until, created_at)
    VALUES (@business_id, @product, @search_text, @category, @unit, @price_cents, @old_price_cents, @image_url, @valid_from, @valid_until, @created_at)
`);

// Os seguidores recebem um único aviso por dia, na primeira leva de ofertas do comércio.
function announce(business, today, count){
    notifyFollowers(business.id, {
        type: 'offers',
        title: `${business.name} publicou as ofertas de hoje`,
        body: `${count} ${count === 1 ? 'oferta nova' : 'ofertas novas'} para você conferir.`,
        link: `/ofertas?mercado=${business.id}`
    });
}

function hasOffersToday(businessId, today){
    return Boolean(db.prepare('SELECT 1 FROM offers WHERE business_id = ? AND valid_from = ? LIMIT 1').get(businessId, today));
}

// Envio em lote: o supermercado manda a lista de promoções do dia de uma vez.
router.post('/batch', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    requireFeature(business, 'offers');
    const today = todayBR();
    const validUntil = req.body.valid_until ? dateOnly(req.body.valid_until, 'Válido até') : today;
    if(validUntil < today || validUntil > todayBR(LIMITS.offerMaxDays)){
        fail(400, `A validade precisa ficar entre hoje e os próximos ${LIMITS.offerMaxDays} dias.`);
    }
    if(!Array.isArray(req.body.items) || req.body.items.length === 0){
        fail(400, 'Adicione pelo menos uma oferta.');
    }
    if(req.body.items.length > LIMITS.offersPerBatch){
        fail(400, `Envie no máximo ${LIMITS.offersPerBatch} ofertas por vez.`);
    }
    const items = req.body.items.map(parseItem);
    const firstOfDay = !hasOffersToday(business.id, today);
    const createdAt = nowISO();
    db.transaction(() => {
        for(const item of items){
            insertOffer.run({ ...item, business_id: business.id, valid_from: today, valid_until: validUntil, created_at: createdAt });
        }
    })();
    if(firstOfDay){
        announce(business, today, items.length);
    }
    res.status(201).json({ created: items.length });
});

// Repete hoje as ofertas do último dia publicado, para quem mantém os mesmos preços.
router.post('/repeat', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    requireFeature(business, 'offers');
    const today = todayBR();
    const last = db.prepare('SELECT MAX(valid_from) AS day FROM offers WHERE business_id = ? AND valid_from < ?').get(business.id, today);
    if(!last || !last.day){
        fail(404, 'Ainda não há ofertas de dias anteriores para repetir.');
    }
    const firstOfDay = !hasOffersToday(business.id, today);
    // Quem já está na lista de hoje não é repetido (evita duplicar ao tocar duas vezes no botão).
    const alreadyToday = new Set(
        db.prepare('SELECT search_text, unit FROM offers WHERE business_id = ? AND valid_from <= ? AND valid_until >= ?')
            .all(business.id, today, today)
            .map((offer) => `${offer.search_text}|${offer.unit}`)
    );
    const previous = db.prepare('SELECT * FROM offers WHERE business_id = ? AND valid_from = ?')
        .all(business.id, last.day)
        .filter((offer) => !alreadyToday.has(`${offer.search_text}|${offer.unit}`));
    if(!previous.length){
        fail(409, 'As ofertas do último dia já estão na lista de hoje.');
    }
    const createdAt = nowISO();
    db.transaction(() => {
        for(const offer of previous){
            insertOffer.run({
                business_id: business.id,
                product: offer.product,
                search_text: offer.search_text,
                category: offer.category,
                unit: offer.unit,
                price_cents: offer.price_cents,
                old_price_cents: offer.old_price_cents,
                image_url: offer.image_url,
                valid_from: today,
                valid_until: today,
                created_at: createdAt
            });
        }
    })();
    if(firstOfDay){
        announce(business, today, previous.length);
    }
    res.status(201).json({ created: previous.length });
});

router.delete('/:id', requireAuth, (req, res) => {
    const offer = db.prepare('SELECT id, business_id FROM offers WHERE id = ?').get(Number(req.params.id) || 0);
    if(!offer){
        fail(404, 'Oferta não encontrada.');
    }
    ownedBusiness(req, offer.business_id);
    db.prepare('DELETE FROM offers WHERE id = ?').run(offer.id);
    res.json({ ok: true });
});
