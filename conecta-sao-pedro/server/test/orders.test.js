// Pedidos feitos pelo aplicativo e o relatório de vendas do painel da loja.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupEnv, startServer } from './helpers.js';

setupEnv({ PAYMENT_PROVIDER: 'simulado' });

let ctx;
before(async () => {
    ctx = await startServer();
});
after(() => {
    ctx.server.close();
});

// Loja com plano, dois produtos e entrega com taxa.
async function store(overrides = {}){
    const owner = await ctx.newUser('Dona da Loja');
    const business = await ctx.newBusiness(owner.token, { name: `Hamburgueria ${Math.random().toString(36).slice(2, 7)}`, category: 'alimentacao', delivery: true, delivery_fee_cents: 500, pix_key: 'loja@example.com', ...overrides });
    await ctx.subscribe(owner.token, business.id, 'comercio');
    const burger = await ctx.api('POST', '/api/products', { token: owner.token, body: { business_id: business.id, name: 'X-Tudo', price_cents: 2500 } });
    const soda = await ctx.api('POST', '/api/products', { token: owner.token, body: { business_id: business.id, name: 'Refrigerante', price_cents: 700 } });
    return { owner, business, burger: burger.body.id, soda: soda.body.id };
}

test('cliente faz o pedido: o total vem dos preços da loja, com a taxa de entrega', async () => {
    const { owner, business, burger, soda } = await store();
    const customer = await ctx.newUser('Cliente com Fome');
    const body = {
        business_id: business.id,
        items: [{ product_id: burger, quantity: 2, price_cents: 1 }, { product_id: soda, quantity: 1 }, { product_id: burger, quantity: 1 }],
        fulfillment: 'delivery',
        address: 'Rua das Flores, 100',
        payment_method: 'pix',
        phone: '(27) 99911-2233',
        note: 'Sem cebola'
    };

    assert.equal((await ctx.api('POST', '/api/orders', { body })).status, 401);
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...body, address: '' } })).status, 400);
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...body, phone: '123' } })).status, 400);
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...body, items: [] } })).status, 400);

    const created = await ctx.api('POST', '/api/orders', { token: customer.token, body });
    assert.equal(created.status, 201);
    const order = created.body.order;
    assert.match(order.code, /^[A-Z2-9]{5}$/);
    assert.equal(order.status, 'new');
    // 3 x 25,00 + 1 x 7,00 = 82,00; o preço mandado pelo navegador (1 centavo) é ignorado.
    assert.equal(order.subtotal_cents, 8200);
    assert.equal(order.delivery_fee_cents, 500);
    assert.equal(order.total_cents, 8700);
    assert.deepEqual(order.items.map((item) => [item.name, item.quantity]), [['X-Tudo', 3], ['Refrigerante', 1]]);
    assert.equal(order.customer_phone, '27999112233');
    assert.equal(created.body.business.pix_key, 'loja@example.com');

    // A loja é avisada e vê o pedido como novo.
    const inbox = await ctx.api('GET', '/api/notifications', { token: owner.token });
    assert.equal(inbox.body.notifications[0].title, `Novo pedido #${order.code}`);
    const session = await ctx.api('GET', '/api/auth/me', { token: owner.token });
    assert.equal(session.body.businesses.find((item) => item.id === business.id).new_orders, 1);
    const open = await ctx.api('GET', `/api/orders/store?business_id=${business.id}`, { token: owner.token });
    assert.equal(open.body.counts.new, 1);
    assert.equal(open.body.orders[0].address, 'Rua das Flores, 100');

    // Outra pessoa não enxerga nem mexe nos pedidos da loja.
    assert.equal((await ctx.api('GET', `/api/orders/store?business_id=${business.id}`, { token: customer.token })).status, 403);
    assert.equal((await ctx.api('PATCH', `/api/orders/${order.id}`, { token: customer.token, body: { status: 'accepted' } })).status, 403);
});

test('a loja conduz o pedido: aceita, envia e conclui, e o cliente acompanha', async () => {
    const { owner, business, burger } = await store();
    const customer = await ctx.newUser('Cliente Fiel');
    const created = await ctx.api('POST', '/api/orders', {
        token: customer.token,
        body: { business_id: business.id, items: [{ product_id: burger, quantity: 1 }], fulfillment: 'delivery', address: 'Av. Central, 50', payment_method: 'cash', phone: '27999990001' }
    });
    const id = created.body.order.id;
    const move = (status, extra = {}) => ctx.api('PATCH', `/api/orders/${id}`, { token: owner.token, body: { status, ...extra } });

    // Não pula etapas, e pedido de entrega não fica "pronto para retirada".
    assert.equal((await move('done')).status, 409);
    assert.equal((await move('accepted')).status, 200);
    assert.equal((await move('ready')).status, 400);
    // Depois de aceito, o cliente não cancela mais sozinho.
    assert.equal((await ctx.api('POST', `/api/orders/${id}/cancel`, { token: customer.token })).status, 409);
    assert.equal((await move('delivering')).status, 200);
    assert.equal((await move('done')).body.order.status, 'done');
    assert.equal((await move('cancelled')).status, 409);

    const mine = await ctx.api('GET', '/api/orders/mine', { token: customer.token });
    assert.equal(mine.body.orders[0].status, 'done');
    assert.match(mine.body.orders[0].business_name, /^Hamburgueria /);
    const notices = (await ctx.api('GET', '/api/notifications', { token: customer.token })).body.notifications.filter((item) => item.type === 'order');
    assert.equal(notices.length, 3);
    assert.match(notices[0].title, /concluído/);
    assert.match(notices[2].title, /aceitou seu pedido/);
});

test('retirada na loja, cancelamentos e lojas que não recebem pedidos', async () => {
    const { owner, business, burger, soda } = await store({ delivery: false });
    const customer = await ctx.newUser('Cliente Indeciso');
    const base = { business_id: business.id, items: [{ product_id: burger, quantity: 1 }], payment_method: 'card', phone: '27999990002' };

    // Loja sem entrega só aceita retirada, e sem taxa.
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...base, fulfillment: 'delivery', address: 'Rua A, 1' } })).status, 400);
    const pickup = await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...base, fulfillment: 'pickup' } });
    assert.equal(pickup.body.order.total_cents, 2500);
    assert.equal(pickup.body.order.address, null);

    // O cliente desiste antes de a loja aceitar.
    assert.equal((await ctx.api('POST', `/api/orders/${pickup.body.order.id}/cancel`, { token: customer.token })).status, 200);
    assert.equal((await ctx.api('PATCH', `/api/orders/${pickup.body.order.id}`, { token: owner.token, body: { status: 'accepted' } })).status, 409);

    // A loja recusa um pedido e o cliente fica sabendo o motivo.
    const second = await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...base, fulfillment: 'pickup' } });
    await ctx.api('PATCH', `/api/orders/${second.body.order.id}`, { token: owner.token, body: { status: 'cancelled', reason: 'Acabou o pão' } });
    const mine = await ctx.api('GET', '/api/orders/mine', { token: customer.token });
    assert.equal(mine.body.orders[0].cancel_reason, 'Acabou o pão');
    const cancelled = await ctx.api('GET', `/api/orders/store?business_id=${business.id}&group=cancelled`, { token: owner.token });
    assert.equal(cancelled.body.orders.length, 2);

    // Item indisponível ou de outra loja não entra.
    await ctx.api('PUT', `/api/products/${soda}`, { token: owner.token, body: { business_id: business.id, name: 'Refrigerante', price_cents: 700, available: false } });
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...base, fulfillment: 'pickup', items: [{ product_id: soda, quantity: 1 }] } })).status, 409);
    const other = await store();
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...base, fulfillment: 'pickup', items: [{ product_id: other.burger, quantity: 1 }] } })).status, 409);

    // Loja que desligou os pedidos, ou com o plano vencido, não recebe.
    const manage = (await ctx.api('GET', `/api/businesses/${business.id}/manage`, { token: owner.token })).body.business;
    await ctx.api('PUT', `/api/businesses/${business.id}`, { token: owner.token, body: { ...manage, orders_enabled: false } });
    assert.equal((await ctx.api('POST', '/api/orders', { token: customer.token, body: { ...base, fulfillment: 'pickup' } })).status, 409);
    const profile = await ctx.api('GET', `/api/businesses/${business.slug}`);
    assert.equal(profile.body.business.orders_enabled, false);
    assert.equal(profile.body.business.pix_key, undefined);

    ctx.db.prepare(`UPDATE subscriptions SET current_period_end = '2020-01-01T00:00:00.000Z' WHERE business_id = ?`).run(other.business.id);
    assert.equal((await ctx.api('POST', '/api/orders', {
        token: customer.token,
        body: { business_id: other.business.id, items: [{ product_id: other.burger, quantity: 1 }], fulfillment: 'pickup', payment_method: 'pix', phone: '27999990002' }
    })).status, 409);
});

test('relatório de vendas soma só os pedidos aceitos pela loja', async () => {
    const { owner, business, burger, soda } = await store({ delivery: false });
    const customer = await ctx.newUser('Cliente do Relatório');
    const order = async (items) => (await ctx.api('POST', '/api/orders', {
        token: customer.token,
        body: { business_id: business.id, items, fulfillment: 'pickup', payment_method: 'pix', phone: '27999990003' }
    })).body.order;

    const first = await order([{ product_id: burger, quantity: 2 }]);
    const second = await order([{ product_id: burger, quantity: 1 }, { product_id: soda, quantity: 3 }]);
    await order([{ product_id: soda, quantity: 1 }]);
    const refused = await order([{ product_id: burger, quantity: 5 }]);
    await ctx.api('PATCH', `/api/orders/${first.id}`, { token: owner.token, body: { status: 'accepted' } });
    await ctx.api('PATCH', `/api/orders/${second.id}`, { token: owner.token, body: { status: 'accepted' } });
    await ctx.api('PATCH', `/api/orders/${refused.id}`, { token: owner.token, body: { status: 'cancelled' } });

    const sales = await ctx.api('GET', `/api/orders/sales?business_id=${business.id}`, { token: owner.token });
    // Aceitos: 50,00 e 46,00. O pedido novo (ainda sem resposta) e o recusado ficam de fora.
    assert.equal(sales.body.new_orders, 1);
    assert.deepEqual(sales.body.totals.today, { orders: 2, cents: 9600 });
    assert.deepEqual(sales.body.totals.month, { orders: 2, cents: 9600 });
    assert.equal(sales.body.average_ticket_cents, 4800);
    assert.equal(sales.body.series.length, 14);
    assert.deepEqual(sales.body.series.at(-1), { day: sales.body.series.at(-1).day, orders: 2, cents: 9600 });
    assert.deepEqual(sales.body.top.map((item) => [item.name, item.quantity]), [['X-Tudo', 3], ['Refrigerante', 3]]);
    assert.equal((await ctx.api('GET', `/api/orders/sales?business_id=${business.id}`, { token: customer.token })).status, 403);

    // Os pedidos feitos pelo aplicativo também contam nas estatísticas do painel.
    const stats = await ctx.api('GET', `/api/businesses/${business.id}/stats`, { token: owner.token });
    assert.equal(stats.body.totals.order, 4);
});
