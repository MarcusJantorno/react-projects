// Testa a integração com o Mercado Pago sem tocar na API real: o fetch global é trocado por um
// "Mercado Pago de mentira" que guarda as cobranças criadas e responde como a API documentada.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { setupEnv, startServer, realFetch } from './helpers.js';

const WEBHOOK_SECRET = 'segredo-do-webhook';
setupEnv({ PAYMENT_PROVIDER: 'mercadopago', MP_ACCESS_TOKEN: 'TEST-token-123', MP_WEBHOOK_SECRET: WEBHOOK_SECRET });

const mp = { payments: new Map(), requests: [], nextId: 5000 };

function json(status, body){
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if(url.host !== 'api.mercadopago.com'){
        return realFetch(input, options);
    }
    const body = options.body ? JSON.parse(options.body) : null;
    mp.requests.push({ method: options.method || 'GET', path: url.pathname, query: url.searchParams, headers: options.headers, body });
    if(options.headers.Authorization !== 'Bearer TEST-token-123'){
        return json(401, { message: 'invalid token' });
    }
    if(options.method === 'POST' && url.pathname === '/v1/payments'){
        const id = mp.nextId++;
        const payment = {
            id,
            status: 'pending',
            external_reference: body.external_reference,
            transaction_amount: body.transaction_amount,
            currency_id: 'BRL',
            point_of_interaction: { transaction_data: { qr_code: `00020126PIXFAKE${id}`, qr_code_base64: 'iVBORw0KGgo=', ticket_url: 'https://mp.example/ticket' } }
        };
        mp.payments.set(String(id), payment);
        return json(201, payment);
    }
    if(options.method === 'POST' && url.pathname === '/checkout/preferences'){
        return json(201, { id: 'pref-1', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' });
    }
    if(url.pathname === '/v1/payments/search'){
        const reference = url.searchParams.get('external_reference');
        return json(200, { paging: { total: 1 }, results: [...mp.payments.values()].filter((item) => item.external_reference === reference) });
    }
    const match = url.pathname.match(/^\/v1\/payments\/(\w+)$/);
    if(match && mp.payments.has(match[1])){
        return json(200, mp.payments.get(match[1]));
    }
    return json(404, { message: 'not found' });
};

function sign(dataId, requestId, secret = WEBHOOK_SECRET){
    const ts = '1704908010';
    const v1 = crypto.createHmac('sha256', secret).update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex');
    return `ts=${ts},v1=${v1}`;
}

let ctx;
before(async () => {
    ctx = await startServer();
});
after(() => {
    ctx.server.close();
});

async function pixCheckout(planId = 'comercio', overrides = {}){
    const owner = await ctx.newUser('Comerciante MP');
    const business = await ctx.newBusiness(owner.token, { name: `Loja ${Math.random().toString(36).slice(2, 7)}`, ...overrides });
    const checkout = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'plan', plan_id: planId, method: 'pix' }
    });
    const remote = [...mp.payments.values()].at(-1);
    return { owner, business, payment: checkout.body.payment, status: checkout.status, remote };
}

function webhook(remoteId, signature){
    return ctx.api('POST', `/api/webhooks/mercadopago?data.id=${remoteId}&type=payment`, {
        body: { action: 'payment.updated', type: 'payment', data: { id: String(remoteId) } },
        headers: { 'x-signature': signature, 'x-request-id': 'req-abc' }
    });
}

test('Pix: a cobrança sai no formato que o Mercado Pago espera', async () => {
    const { payment, status, owner } = await pixCheckout('comercio', { document: '12.345.678/0001-95' });
    assert.equal(status, 201);
    assert.equal(payment.provider, 'mercadopago');
    assert.match(payment.pix_code, /^00020126PIXFAKE/);
    assert.equal(payment.pix_qr, 'data:image/png;base64,iVBORw0KGgo=');

    const request = mp.requests.findLast((item) => item.method === 'POST' && item.path === '/v1/payments');
    assert.ok(request.headers['X-Idempotency-Key']);
    assert.equal(request.body.payment_method_id, 'pix');
    assert.equal(request.body.transaction_amount, 39.9);
    assert.equal(request.body.external_reference, request.headers['X-Idempotency-Key']);
    assert.match(request.body.external_reference, /^[A-Za-z0-9_-]{1,64}$/);
    assert.equal(request.body.notification_url, 'https://conecta.example/api/webhooks/mercadopago');
    assert.match(request.body.date_of_expiration, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}-03:00$/);
    assert.deepEqual(request.body.payer.identification, { type: 'CNPJ', number: '12345678000195' });
    assert.equal(request.body.payer.email, owner.email);

    // No modo Mercado Pago não existe o atalho de simulação.
    assert.equal((await ctx.api('POST', `/api/billing/payments/${payment.id}/simulate`, { token: owner.token })).status, 404);
});

test('a data de expiração do Pix é convertida para o horário de Brasília', async () => {
    const { toMpDate } = await import('../src/payments/mercadopago.js');
    assert.equal(toMpDate('2026-01-31T21:30:00.000Z'), '2026-01-31T18:30:00.000-03:00');
    assert.equal(toMpDate('2026-02-01T01:00:00.000Z'), '2026-01-31T22:00:00.000-03:00');
});

test('consulta: quando o Pix é pago, a tela de pagamento libera o plano mesmo sem webhook', async () => {
    const { owner, business, payment, remote } = await pixCheckout();
    const before = await ctx.api('GET', `/api/billing/payments/${payment.id}`, { token: owner.token });
    assert.equal(before.body.payment.status, 'pending');

    remote.status = 'approved';
    const paid = await ctx.api('GET', `/api/billing/payments/${payment.id}`, { token: owner.token });
    assert.equal(paid.body.payment.status, 'approved');
    const summary = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(summary.body.subscription.active, true);

    const search = mp.requests.findLast((item) => item.path === '/v1/payments/search');
    assert.equal(search.query.get('sort'), 'date_created');
    assert.equal(search.query.get('criteria'), 'desc');
});

test('webhook: assinatura válida libera o plano uma única vez; assinatura inválida é recusada', async () => {
    const { owner, business, remote } = await pixCheckout();
    remote.status = 'approved';

    const forged = await webhook(remote.id, sign(remote.id, 'req-abc', 'segredo-errado'));
    assert.equal(forged.status, 401);
    const missing = await webhook(remote.id, '');
    assert.equal(missing.status, 401);
    let summary = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(summary.body.subscription, null);

    assert.equal((await webhook(remote.id, sign(remote.id, 'req-abc'))).status, 200);
    assert.equal((await webhook(remote.id, sign(remote.id, 'req-abc'))).status, 200);
    summary = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(summary.body.subscription.active, true);
    assert.equal(summary.body.subscription.days_left, 30);
    assert.equal(summary.body.payments.filter((item) => item.status === 'approved').length, 1);

    // Notificações de outros assuntos são aceitas e ignoradas.
    const other = await ctx.api('POST', '/api/webhooks/mercadopago?data.id=1&type=merchant_order', {
        body: { type: 'merchant_order', data: { id: '1' } },
        headers: { 'x-signature': sign(1, 'req-abc'), 'x-request-id': 'req-abc' }
    });
    assert.equal(other.body.ignored, true);
});

test('pagamento com valor menor que o cobrado não libera nada', async () => {
    const { owner, business, payment, remote } = await pixCheckout('supermercado');
    remote.status = 'approved';
    remote.transaction_amount = 1;
    await webhook(remote.id, sign(remote.id, 'req-abc'));
    const check = await ctx.api('GET', `/api/billing/payments/${payment.id}`, { token: owner.token });
    assert.equal(check.body.payment.status, 'pending');
    const summary = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(summary.body.subscription, null);
});

test('Pix recusado ou cancelado muda o status da cobrança', async () => {
    const { owner, payment, remote } = await pixCheckout();
    remote.status = 'rejected';
    const check = await ctx.api('GET', `/api/billing/payments/${payment.id}`, { token: owner.token });
    assert.equal(check.body.payment.status, 'rejected');
});

test('cartão: gera o link do Checkout Pro com retorno para o painel', async () => {
    const owner = await ctx.newUser('Cartão');
    const business = await ctx.newBusiness(owner.token, { name: 'Loja do Cartão' });
    const checkout = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'plan', plan_id: 'supermercado', method: 'checkout' }
    });
    assert.equal(checkout.status, 201);
    assert.match(checkout.body.payment.checkout_url, /^https:\/\/www\.mercadopago\.com\.br\//);

    const request = mp.requests.findLast((item) => item.path === '/checkout/preferences');
    assert.equal(request.body.items[0].unit_price, 149.9);
    assert.equal(request.body.items[0].currency_id, 'BRL');
    assert.equal(request.body.back_urls.success, 'https://conecta.example/painel/plano');
    assert.equal(request.body.auto_return, 'approved');
});

test('erro do Mercado Pago vira uma mensagem amigável, sem vazar detalhes', async () => {
    const { config } = await import('../src/config.js');
    const owner = await ctx.newUser('Sem sorte');
    const business = await ctx.newBusiness(owner.token, { name: 'Loja Sem Sorte' });
    config.mp.accessToken = 'token-invalido';
    const originalError = console.error;
    console.error = () => {};
    const checkout = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'plan', plan_id: 'comercio', method: 'pix' }
    });
    console.error = originalError;
    config.mp.accessToken = 'TEST-token-123';
    assert.equal(checkout.status, 502);
    assert.equal(checkout.body.code, 'GATEWAY');
    assert.ok(!JSON.stringify(checkout.body).includes('token'));
});
