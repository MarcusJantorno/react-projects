// Publicação: modo sem gateway de pagamento, verificação de saúde, atalhos de endereço e importação na primeira subida.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupEnv, startServer, realFetch } from './helpers.js';

setupEnv({ PAYMENT_PROVIDER: 'manual', TRUST_PROXY: '1', PANEL_HOST: 'painel.conecta.example', ADMIN_HOST: 'https://admin.conecta.example/' });

let ctx;
before(async () => {
    ctx = await startServer();
});
after(() => {
    ctx.server.close();
});

function visit(host, path){
    return realFetch(ctx.base + path, { redirect: 'manual', headers: { 'X-Forwarded-Host': host } });
}

test('verificação de saúde responde sem login', async () => {
    const health = await ctx.api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.body, { ok: true });
});

test('na primeira subida o banco vazio recebe a base de comércios, e só uma vez', async () => {
    const { importIfEmpty } = await import('../src/importer/index.js');
    const first = importIfEmpty();
    assert.ok(first.created > 200);
    assert.equal(importIfEmpty(), null);
    const list = await ctx.api('GET', '/api/businesses');
    assert.equal(list.body.businesses.length, first.created);
});

test('sem gateway: nenhuma cobrança é criada nem simulada, e a administração libera o plano', async () => {
    const meta = await ctx.api('GET', '/api/meta');
    assert.equal(meta.body.payment_provider, 'manual');

    const owner = await ctx.newUser('Dona Sem Gateway');
    const business = await ctx.newBusiness(owner.token, { name: 'Loja Sem Gateway' });
    const checkout = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'plan', plan_id: 'comercio', method: 'pix' }
    });
    assert.equal(checkout.status, 503);
    assert.match(checkout.body.error, /administração/);
    assert.equal(ctx.db.prepare('SELECT COUNT(*) AS total FROM payments').get().total, 0);
    assert.equal((await ctx.api('POST', '/api/billing/payments/1/simulate', { token: owner.token })).status, 404);

    const admin = await ctx.newUser('Admin Sem Gateway');
    ctx.db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(admin.id);
    const grant = await ctx.api('POST', `/api/admin/businesses/${business.id}/grant`, { token: admin.token, body: { plan_id: 'comercio', days: 30 } });
    assert.equal(grant.status, 200);
    const summary = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(summary.body.subscription.active, true);
    assert.equal(summary.body.provider, 'manual');
});

test('endereços de atalho levam ao painel da loja e à administração no endereço principal', async () => {
    const panel = await visit('painel.conecta.example', '/');
    assert.equal(panel.status, 302);
    assert.equal(panel.headers.get('location'), 'https://conecta.example/painel');
    const deep = await visit('painel.conecta.example', '/qualquer/coisa');
    assert.equal(deep.headers.get('location'), 'https://conecta.example/painel');
    const admin = await visit('admin.conecta.example', '/');
    assert.equal(admin.headers.get('location'), 'https://conecta.example/admin');

    // A verificação de saúde responde em qualquer endereço, e o endereço principal não é desviado.
    assert.equal((await visit('painel.conecta.example', '/api/health')).status, 200);
    const main = await visit('conecta.example', '/api/meta');
    assert.equal(main.status, 200);
});
