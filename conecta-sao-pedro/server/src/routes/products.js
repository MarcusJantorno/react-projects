import { Router } from 'express';
import { LIMITS } from '../config.js';
import { db } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { requireFeature } from '../services.js';
import { text, integer, imageUrl, nowISO, fail } from '../util.js';

export const router = Router();

// Catálogo do comércio (produtos, pratos ou serviços com preço). O cliente monta o pedido no perfil
// e envia pronto pelo WhatsApp; o pagamento é combinado direto com o comerciante.

function parseProduct(body){
    return {
        name: text(body.name, 'Nome', { min: 2, max: 80 }),
        description: text(body.description, 'Descrição', { max: 200, required: false }),
        section: text(body.section, 'Seção', { max: 40, required: false }),
        price_cents: integer(body.price_cents, 'Preço', { min: 1, max: 100000000 }),
        image_url: imageUrl(body.image_url, 'Foto'),
        available: body.available === false ? 0 : 1
    };
}

function present(product){
    return { ...product, available: Boolean(product.available) };
}

router.get('/', (req, res) => {
    const products = db.prepare(`
        SELECT p.id, p.name, p.description, p.section, p.price_cents, p.image_url
        FROM products p JOIN businesses b ON b.id = p.business_id
        WHERE p.business_id = ? AND p.available = 1 AND b.status = 'active'
        ORDER BY p.section COLLATE NOCASE, p.name COLLATE NOCASE
    `).all(Number(req.query.business_id) || 0);
    res.json({ products });
});

router.get('/mine', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const products = db.prepare(`
        SELECT id, name, description, section, price_cents, image_url, available FROM products
        WHERE business_id = ? ORDER BY section COLLATE NOCASE, name COLLATE NOCASE
    `).all(business.id);
    res.json({ products: products.map(present), limit: LIMITS.productsPerBusiness });
});

router.post('/', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    requireFeature(business, 'posts');
    const total = db.prepare('SELECT COUNT(*) AS total FROM products WHERE business_id = ?').get(business.id).total;
    if(total >= LIMITS.productsPerBusiness){
        fail(429, `O catálogo aceita até ${LIMITS.productsPerBusiness} itens.`);
    }
    const data = parseProduct(req.body);
    const result = db.prepare(`
        INSERT INTO products (business_id, name, description, section, price_cents, image_url, available, created_at)
        VALUES (@business_id, @name, @description, @section, @price_cents, @image_url, @available, @created_at)
    `).run({ ...data, business_id: business.id, created_at: nowISO() });
    res.status(201).json({ id: Number(result.lastInsertRowid) });
});

function ownedProduct(req){
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(req.params.id) || 0);
    if(!product){
        fail(404, 'Item não encontrado.');
    }
    ownedBusiness(req, product.business_id);
    return product;
}

router.put('/:id', requireAuth, (req, res) => {
    const product = ownedProduct(req);
    const data = parseProduct(req.body);
    db.prepare(`
        UPDATE products SET name = @name, description = @description, section = @section, price_cents = @price_cents,
            image_url = @image_url, available = @available WHERE id = @id
    `).run({ ...data, id: product.id });
    res.json({ ok: true });
});

router.delete('/:id', requireAuth, (req, res) => {
    const product = ownedProduct(req);
    db.prepare('DELETE FROM products WHERE id = ?').run(product.id);
    res.json({ ok: true });
});
