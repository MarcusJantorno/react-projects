import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { subscriptionOf, notify, track } from '../services.js';
import { text, oneOf, onlyDigits, randomCode, formatBRL, nowISO, addDays, todayBR, fail } from '../util.js';

export const router = Router();

// Pedidos feitos pelo aplicativo. O cliente monta o pedido no catálogo da loja; a loja aceita,
// prepara e conclui pelo painel. O pagamento é direto com a loja (Pix dela, dinheiro ou cartão
// na entrega): nenhum valor de pedido passa pelo aplicativo.

const ACTIVE = ['new', 'accepted', 'ready', 'delivering'];
// De cada situação, para quais a loja pode levar o pedido.
const NEXT = {
    new: ['accepted', 'cancelled'],
    accepted: ['ready', 'delivering', 'cancelled'],
    ready: ['done', 'cancelled'],
    delivering: ['done', 'cancelled'],
    done: [],
    cancelled: []
};

function brDay(iso){
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso));
}

function withItems(orders){
    if(orders.length === 0){
        return [];
    }
    const items = db.prepare(`
        SELECT order_id, name, price_cents, quantity FROM order_items
        WHERE order_id IN (${orders.map(() => '?').join(',')}) ORDER BY id
    `).all(...orders.map((order) => order.id));
    return orders.map((order) => ({
        ...order,
        items: items.filter((item) => item.order_id === order.id).map(({ order_id: orderId, ...item }) => item)
    }));
}

function newCode(){
    let code = randomCode(5);
    while(db.prepare('SELECT 1 FROM orders WHERE code = ?').get(code)){
        code = randomCode(5);
    }
    return code;
}

// ---- cliente ----

router.post('/', requireAuth, (req, res) => {
    const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(req.body.business_id) || 0);
    if(!business || business.status !== 'active'){
        fail(404, 'Comércio não encontrado.');
    }
    const subscription = subscriptionOf(business.id);
    if(!business.orders_enabled || !subscription || !subscription.active){
        fail(409, 'Este comércio não está recebendo pedidos pelo aplicativo no momento.');
    }
    const now = nowISO();
    const recent = db.prepare('SELECT COUNT(*) AS total FROM orders WHERE user_id = ? AND created_at > ?').get(req.user.id, addDays(now, -1 / 24)).total;
    if(recent >= 10){
        fail(429, 'Muitos pedidos em pouco tempo. Aguarde um pouco e tente de novo.');
    }

    // Junta itens repetidos e confere cada um no banco: o preço que vale é o cadastrado pela loja.
    if(!Array.isArray(req.body.items) || req.body.items.length === 0 || req.body.items.length > 40){
        fail(400, 'Escolha pelo menos um item.');
    }
    const quantities = new Map();
    for(const item of req.body.items){
        const id = Number(item && item.product_id);
        const quantity = Number(item && item.quantity);
        if(!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99){
            fail(400, 'Item inválido no pedido.');
        }
        quantities.set(id, Math.min(99, (quantities.get(id) || 0) + quantity));
    }
    const lines = [];
    for(const [id, quantity] of quantities){
        const product = db.prepare('SELECT id, name, price_cents, available FROM products WHERE id = ? AND business_id = ?').get(id, business.id);
        if(!product || !product.available){
            fail(409, 'Um dos itens não está mais disponível. Atualize a página e monte o pedido de novo.');
        }
        lines.push({ product_id: product.id, name: product.name, price_cents: product.price_cents, quantity });
    }

    const fulfillment = oneOf(req.body.fulfillment, 'Entrega ou retirada', ['pickup', 'delivery']);
    if(fulfillment === 'delivery' && !business.delivery){
        fail(400, 'Este comércio não faz entrega. Escolha retirar na loja.');
    }
    const address = fulfillment === 'delivery' ? text(req.body.address, 'Endereço de entrega', { min: 5, max: 200 }) : null;
    const paymentMethod = oneOf(req.body.payment_method, 'Forma de pagamento', ['pix', 'cash', 'card']);
    const phone = onlyDigits(req.body.phone);
    if(phone.length < 10 || phone.length > 11){
        fail(400, 'Informe seu WhatsApp com DDD para a loja falar com você.');
    }
    const note = text(req.body.note, 'Observação', { max: 300, required: false });
    const subtotal = lines.reduce((sum, line) => sum + line.price_cents * line.quantity, 0);
    const deliveryFee = fulfillment === 'delivery' ? business.delivery_fee_cents : 0;

    const create = db.transaction(() => {
        const result = db.prepare(`
            INSERT INTO orders (code, business_id, user_id, customer_name, customer_phone, fulfillment, address, payment_method, note,
                subtotal_cents, delivery_fee_cents, total_cents, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(newCode(), business.id, req.user.id, req.user.name, phone, fulfillment, address, paymentMethod, note,
            subtotal, deliveryFee, subtotal + deliveryFee, now, now);
        const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, price_cents, quantity) VALUES (?, ?, ?, ?, ?)');
        for(const line of lines){
            insertItem.run(result.lastInsertRowid, line.product_id, line.name, line.price_cents, line.quantity);
        }
        return Number(result.lastInsertRowid);
    });
    const id = create();
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    track(business.id, 'order');
    notify(business.owner_id, {
        type: 'order',
        title: `Novo pedido #${order.code}`,
        body: `${req.user.name} · ${formatBRL(order.total_cents)} · ${fulfillment === 'delivery' ? 'entrega' : 'retirada na loja'}`,
        link: '/painel/pedidos'
    });
    res.status(201).json({
        order: withItems([order])[0],
        business: { name: business.name, slug: business.slug, whatsapp: business.whatsapp, pix_key: business.pix_key }
    });
});

// "Meus pedidos": o que o cliente pediu, com a situação de cada um.
router.get('/mine', requireAuth, (req, res) => {
    const orders = db.prepare(`
        SELECT o.*, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo, b.whatsapp AS business_whatsapp, b.pix_key AS business_pix_key
        FROM orders o JOIN businesses b ON b.id = o.business_id
        WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 60
    `).all(req.user.id);
    res.json({ orders: withItems(orders) });
});

// O cliente só desiste enquanto a loja ainda não aceitou.
router.post('/:id/cancel', requireAuth, (req, res) => {
    const order = db.prepare('SELECT o.*, b.owner_id FROM orders o JOIN businesses b ON b.id = o.business_id WHERE o.id = ? AND o.user_id = ?').get(Number(req.params.id) || 0, req.user.id);
    if(!order){
        fail(404, 'Pedido não encontrado.');
    }
    if(order.status !== 'new'){
        fail(409, 'A loja já aceitou este pedido. Fale com ela pelo WhatsApp para cancelar.');
    }
    db.prepare(`UPDATE orders SET status = 'cancelled', cancel_reason = 'Cancelado pelo cliente', updated_at = ? WHERE id = ?`).run(nowISO(), order.id);
    notify(order.owner_id, { type: 'order', title: `Pedido #${order.code} cancelado pelo cliente`, link: '/painel/pedidos' });
    res.json({ ok: true });
});

// ---- loja ----

router.get('/store', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const groups = {
        open: `o.status IN ('new', 'accepted', 'ready', 'delivering')`,
        done: `o.status = 'done'`,
        cancelled: `o.status = 'cancelled'`
    };
    const group = groups[req.query.group] ? req.query.group : 'open';
    const orders = db.prepare(`
        SELECT o.* FROM orders o WHERE o.business_id = ? AND ${groups[group]}
        ORDER BY ${group === 'open' ? `(o.status = 'new') DESC, o.id` : 'o.id DESC'} LIMIT 200
    `).all(business.id);
    const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS total FROM orders WHERE business_id = ? GROUP BY status').all(business.id).map((row) => [row.status, row.total]));
    res.json({
        orders: withItems(orders),
        counts: {
            new: counts.new || 0,
            open: ACTIVE.reduce((sum, status) => sum + (counts[status] || 0), 0),
            done: counts.done || 0,
            cancelled: counts.cancelled || 0
        }
    });
});

const STATUS_NOTICE = {
    accepted: (order, business) => ({ title: `${business.name} aceitou seu pedido #${order.code}`, body: 'Já está sendo preparado.' }),
    ready: (order) => ({ title: `Seu pedido #${order.code} está pronto para retirada` }),
    delivering: (order) => ({ title: `Seu pedido #${order.code} saiu para entrega` }),
    done: (order) => ({ title: `Pedido #${order.code} concluído`, body: 'Obrigado por comprar no comércio do bairro!' }),
    cancelled: (order, business, reason) => ({ title: `Seu pedido #${order.code} foi cancelado pela loja`, body: reason || '' })
};

router.patch('/:id', requireAuth, (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(req.params.id) || 0);
    if(!order){
        fail(404, 'Pedido não encontrado.');
    }
    const business = ownedBusiness(req, order.business_id);
    const status = oneOf(req.body.status, 'Situação', ['accepted', 'ready', 'delivering', 'done', 'cancelled']);
    if(!NEXT[order.status].includes(status)){
        fail(409, 'Este pedido já mudou de situação. Atualize a lista.');
    }
    if((status === 'ready' && order.fulfillment !== 'pickup') || (status === 'delivering' && order.fulfillment !== 'delivery')){
        fail(400, order.fulfillment === 'pickup' ? 'Este pedido é para retirada na loja.' : 'Este pedido é para entrega.');
    }
    const reason = status === 'cancelled' ? (text(req.body.reason, 'Motivo', { max: 200, required: false }) || 'Cancelado pela loja') : null;
    db.prepare('UPDATE orders SET status = ?, cancel_reason = ?, updated_at = ? WHERE id = ?').run(status, reason, nowISO(), order.id);
    notify(order.user_id, { type: 'order', link: '/pedidos', ...STATUS_NOTICE[status](order, business, reason) });
    res.json({ order: withItems([db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id)])[0] });
});

// Relatório de vendas do painel: vale o pedido aceito pela loja (em preparo, a caminho ou concluído).
router.get('/sales', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const since = addDays(nowISO(), -31);
    const sold = db.prepare(`
        SELECT id, total_cents, created_at FROM orders
        WHERE business_id = ? AND status IN ('accepted', 'ready', 'delivering', 'done') AND created_at > ?
    `).all(business.id, since);
    const today = todayBR();
    const weekStart = todayBR(-6);
    const monthStart = todayBR(-29);
    const days = {};
    for(let offset = -13; offset <= 0; offset++){
        days[todayBR(offset)] = { orders: 0, cents: 0 };
    }
    const totals = { today: { orders: 0, cents: 0 }, week: { orders: 0, cents: 0 }, month: { orders: 0, cents: 0 } };
    const inMonth = [];
    for(const order of sold){
        const day = brDay(order.created_at);
        if(day < monthStart){
            continue;
        }
        inMonth.push(order.id);
        totals.month.orders++;
        totals.month.cents += order.total_cents;
        if(day >= weekStart){
            totals.week.orders++;
            totals.week.cents += order.total_cents;
        }
        if(day === today){
            totals.today.orders++;
            totals.today.cents += order.total_cents;
        }
        if(days[day]){
            days[day].orders++;
            days[day].cents += order.total_cents;
        }
    }
    const top = inMonth.length === 0 ? [] : db.prepare(`
        SELECT name, SUM(quantity) AS quantity, SUM(quantity * price_cents) AS cents FROM order_items
        WHERE order_id IN (${inMonth.map(() => '?').join(',')})
        GROUP BY name ORDER BY quantity DESC, cents DESC LIMIT 5
    `).all(...inMonth);
    const waiting = db.prepare(`SELECT COUNT(*) AS total FROM orders WHERE business_id = ? AND status = 'new'`).get(business.id).total;
    res.json({
        new_orders: waiting,
        totals,
        average_ticket_cents: totals.month.orders ? Math.round(totals.month.cents / totals.month.orders) : 0,
        series: Object.entries(days).map(([day, values]) => ({ day, ...values })),
        top
    });
});
