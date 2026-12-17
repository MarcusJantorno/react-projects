// Stories, catálogo, busca, QR Code e as ferramentas novas da administração.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupEnv, startServer, realFetch } from './helpers.js';

setupEnv({ PAYMENT_PROVIDER: 'simulado' });

let ctx;
let admin;
before(async () => {
    ctx = await startServer();
    admin = await ctx.newUser('Admin Geral');
    ctx.db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(admin.id);
});
after(() => {
    ctx.server.close();
});

const IMAGE = '/uploads/demo-teste.svg';

test('stories: só assinante publica, somem depois de 24 horas e contam visualizações', async () => {
    const owner = await ctx.newUser('Dona do Story');
    const business = await ctx.newBusiness(owner.token, { name: 'Sorveteria Polo Sul', category: 'alimentacao' });
    const body = { business_id: business.id, image_url: IMAGE, caption: 'Sabor novo: cupuaçu!' };

    assert.equal((await ctx.api('POST', '/api/stories', { token: owner.token, body })).status, 402);
    await ctx.subscribe(owner.token, business.id, 'comercio');
    assert.equal((await ctx.api('POST', '/api/stories', { token: owner.token, body: { ...body, image_url: null } })).status, 400);
    const first = await ctx.api('POST', '/api/stories', { token: owner.token, body });
    assert.equal(first.status, 201);
    await ctx.api('POST', '/api/stories', { token: owner.token, body: { ...body, caption: 'Segunda foto' } });

    const list = await ctx.api('GET', '/api/stories');
    const group = list.body.groups.find((item) => item.business.id === business.id);
    assert.equal(group.stories.length, 2);
    assert.equal(group.stories[0].caption, 'Sabor novo: cupuaçu!');

    await ctx.api('POST', `/api/stories/${first.body.id}/view`);
    await ctx.api('POST', `/api/stories/${first.body.id}/view`);
    const mine = await ctx.api('GET', `/api/stories/mine?business_id=${business.id}`, { token: owner.token });
    assert.equal(mine.body.stories.find((story) => story.id === first.body.id).views, 2);

    const stranger = await ctx.newUser('Xereta');
    assert.equal((await ctx.api('DELETE', `/api/stories/${first.body.id}`, { token: stranger.token })).status, 403);

    // Passadas as 24 horas, o story sai do ar sozinho.
    ctx.db.prepare(`UPDATE stories SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`).run(first.body.id);
    const later = await ctx.api('GET', '/api/stories');
    assert.equal(later.body.groups.find((item) => item.business.id === business.id).stories.length, 1);
});

test('catálogo: o dono cadastra, o cliente vê só o que está disponível e o pedido entra nas estatísticas', async () => {
    const owner = await ctx.newUser('Dono do Cardápio');
    const business = await ctx.newBusiness(owner.token, { name: 'Pizzaria Forno Capixaba', category: 'alimentacao' });
    const item = { business_id: business.id, name: 'Pizza de Camarão', section: 'Pizzas', price_cents: 5990, description: 'Grande, 8 fatias' };

    assert.equal((await ctx.api('POST', '/api/products', { token: owner.token, body: item })).status, 402);
    await ctx.subscribe(owner.token, business.id, 'comercio');
    const created = await ctx.api('POST', '/api/products', { token: owner.token, body: item });
    assert.equal(created.status, 201);
    await ctx.api('POST', '/api/products', { token: owner.token, body: { ...item, name: 'Refrigerante 2L', section: 'Bebidas', price_cents: 1200 } });
    assert.equal((await ctx.api('POST', '/api/products', { token: owner.token, body: { ...item, price_cents: 0 } })).status, 400);

    let shown = await ctx.api('GET', `/api/products?business_id=${business.id}`);
    assert.deepEqual(shown.body.products.map((product) => product.name), ['Refrigerante 2L', 'Pizza de Camarão']);

    // Marcar como indisponível tira da vitrine, mas mantém no painel.
    await ctx.api('PUT', `/api/products/${created.body.id}`, { token: owner.token, body: { ...item, available: false } });
    shown = await ctx.api('GET', `/api/products?business_id=${business.id}`);
    assert.equal(shown.body.products.length, 1);
    const mine = await ctx.api('GET', `/api/products/mine?business_id=${business.id}`, { token: owner.token });
    assert.equal(mine.body.products.length, 2);

    const stranger = await ctx.newUser('Concorrente');
    assert.equal((await ctx.api('DELETE', `/api/products/${created.body.id}`, { token: stranger.token })).status, 403);
    assert.equal((await ctx.api('DELETE', `/api/products/${created.body.id}`, { token: owner.token })).status, 200);

    await ctx.api('POST', `/api/businesses/${business.id}/event`, { body: { type: 'order' } });
    const stats = await ctx.api('GET', `/api/businesses/${business.id}/stats`, { token: owner.token });
    assert.equal(stats.body.totals.order, 1);
});

test('busca geral encontra comércio, produto, oferta, publicação e aviso, sem ligar para acentos', async () => {
    const owner = await ctx.newUser('Dona Açaí');
    const business = await ctx.newBusiness(owner.token, { name: 'Açaí do Porto', category: 'supermercado' });
    await ctx.subscribe(owner.token, business.id, 'supermercado');
    await ctx.api('POST', '/api/products', { token: owner.token, body: { business_id: business.id, name: 'Açaí 500ml com granola', price_cents: 1800 } });
    await ctx.api('POST', '/api/offers/batch', { token: owner.token, body: { business_id: business.id, items: [{ product: 'Polpa de Açaí 1kg', price_cents: 2500 }] } });
    await ctx.api('POST', '/api/posts', { token: owner.token, body: { business_id: business.id, caption: 'Hoje tem açaí em dobro!' } });
    await ctx.api('POST', '/api/notices', { token: owner.token, body: { category: 'evento', title: 'Festival do Açaí', text: 'Sábado na praça.' } });

    const found = await ctx.api('GET', `/api/search?q=${encodeURIComponent('ACAI')}`);
    assert.equal(found.body.businesses[0].name, 'Açaí do Porto');
    assert.equal(found.body.products[0].name, 'Açaí 500ml com granola');
    assert.equal(found.body.offers[0].product, 'Polpa de Açaí 1kg');
    assert.equal(found.body.posts[0].business_name, 'Açaí do Porto');
    assert.equal(found.body.notices[0].title, 'Festival do Açaí');

    const two = await ctx.api('GET', `/api/search?q=${encodeURIComponent('granola açaí')}`);
    assert.equal(two.body.products.length, 1);
    assert.equal(two.body.businesses.length, 0);
    assert.deepEqual((await ctx.api('GET', '/api/search?q=a')).body.businesses, []);
});

test('QR Code do comércio aponta para o perfil público', async () => {
    const owner = await ctx.newUser('Dono do QR');
    const business = await ctx.newBusiness(owner.token, { name: 'Banca do Zeca' });
    const result = await ctx.api('GET', `/api/businesses/${business.id}/qrcode`, { token: owner.token });
    assert.equal(result.body.url, 'https://conecta.example/c/banca-do-zeca');
    assert.match(result.body.qr, /^data:image\/png;base64,/);
    const stranger = await ctx.newUser('Outro');
    assert.equal((await ctx.api('GET', `/api/businesses/${business.id}/qrcode`, { token: stranger.token })).status, 403);
});

test('admin: bloquear conta, redefinir senha e promover a administrador', async () => {
    const created = await ctx.api('POST', '/api/auth/register', { body: { name: 'Fulano Problema', email: 'fulano@example.com', password: 'senha-antiga-1' } });
    const user = { token: created.body.token, ...created.body.user };

    assert.equal((await ctx.api('GET', '/api/admin/users', { token: user.token })).status, 403);
    const list = await ctx.api('GET', '/api/admin/users?q=fulano', { token: admin.token });
    assert.equal(list.body.users.length, 1);
    assert.equal(list.body.users[0].password_hash, undefined);

    // Bloqueada: o token antigo para de valer e o login é recusado.
    await ctx.api('PATCH', `/api/admin/users/${user.id}`, { token: admin.token, body: { blocked: true } });
    assert.equal((await ctx.api('GET', '/api/auth/me', { token: user.token })).status, 401);
    assert.equal((await ctx.api('POST', '/api/auth/login', { body: { email: 'fulano@example.com', password: 'senha-antiga-1' } })).status, 403);
    await ctx.api('PATCH', `/api/admin/users/${user.id}`, { token: admin.token, body: { blocked: false } });

    const reset = await ctx.api('POST', `/api/admin/users/${user.id}/reset-password`, { token: admin.token });
    assert.match(reset.body.password, /^[A-Z2-9]{10}$/);
    assert.equal((await ctx.api('POST', '/api/auth/login', { body: { email: 'fulano@example.com', password: 'senha-antiga-1' } })).status, 401);
    assert.equal((await ctx.api('POST', '/api/auth/login', { body: { email: 'fulano@example.com', password: reset.body.password } })).status, 200);

    await ctx.api('PATCH', `/api/admin/users/${user.id}`, { token: admin.token, body: { role: 'admin' } });
    assert.equal((await ctx.api('GET', '/api/admin/overview', { token: user.token })).status, 200);

    // Ninguém bloqueia ou rebaixa a própria conta por engano.
    assert.equal((await ctx.api('PATCH', `/api/admin/users/${admin.id}`, { token: admin.token, body: { blocked: true } })).status, 409);
});

test('admin: comunicados, assinaturas a vencer, gráficos e planilhas', async () => {
    const owner = await ctx.newUser('Assinante');
    const business = await ctx.newBusiness(owner.token, { name: '=SOMA(Loja Esperta)' });
    await ctx.subscribe(owner.token, business.id, 'comercio');
    const resident = await ctx.newUser('Só morador');

    const toSubscribers = await ctx.api('POST', '/api/admin/broadcast', {
        token: admin.token,
        body: { audience: 'subscribers', title: 'Novidade para assinantes', body: 'Agora tem stories.', link: '/painel/publicar' }
    });
    assert.ok(toSubscribers.body.sent >= 1);
    const ownerInbox = await ctx.api('GET', '/api/notifications', { token: owner.token });
    assert.equal(ownerInbox.body.notifications[0].title, 'Novidade para assinantes');
    assert.equal(ownerInbox.body.notifications[0].link, '/painel/publicar');
    const residentInbox = await ctx.api('GET', '/api/notifications', { token: resident.token });
    assert.ok(!residentInbox.body.notifications.some((item) => item.title === 'Novidade para assinantes'));

    const toAll = await ctx.api('POST', '/api/admin/broadcast', { token: admin.token, body: { audience: 'all', title: 'Aviso geral', link: 'https://golpe.example' } });
    assert.ok(toAll.body.sent > toSubscribers.body.sent);
    const after = await ctx.api('GET', '/api/notifications', { token: resident.token });
    assert.equal(after.body.notifications[0].title, 'Aviso geral');
    assert.equal(after.body.notifications[0].link, null);

    ctx.db.prepare('UPDATE subscriptions SET current_period_end = ? WHERE business_id = ?').run(new Date(Date.now() + 3 * 86400000).toISOString(), business.id);
    const expiring = await ctx.api('GET', '/api/admin/subscriptions?state=expiring', { token: admin.token });
    assert.ok(expiring.body.subscriptions.some((item) => item.business_id === business.id && item.days_left === 3));

    const charts = await ctx.api('GET', '/api/admin/charts', { token: admin.token });
    assert.equal(charts.body.revenue.length, 6);
    assert.ok(charts.body.revenue.at(-1).cents >= 3990);
    assert.equal(charts.body.signups.length, 14);
    assert.ok(charts.body.signups.at(-1).users >= 3);

    const response = await realFetch(`${ctx.base}/api/admin/export/businesses`, { headers: { Authorization: `Bearer ${admin.token}` } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/csv/);
    const bytes = Buffer.from(await response.arrayBuffer());
    // Começa com a marca que faz o Excel abrir os acentos certos.
    assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const csv = bytes.subarray(3).toString('utf8');
    assert.ok(csv.startsWith('"Comércio";"Categoria"'));
    // Nome que parece fórmula sai neutralizado.
    assert.ok(csv.includes(`"'=SOMA(Loja Esperta)"`));
    assert.equal((await realFetch(`${ctx.base}/api/admin/export/businesses`, { headers: { Authorization: `Bearer ${resident.token}` } })).status, 403);
    assert.equal((await ctx.api('GET', '/api/admin/export/payments', { token: admin.token })).status, 200);
    assert.equal((await ctx.api('GET', '/api/admin/export/users', { token: admin.token })).status, 200);
});

test('admin: suspende anúncio pago e fixa aviso oficial no topo do mural', async () => {
    const owner = await ctx.newUser('Anunciante 2');
    const business = await ctx.newBusiness(owner.token, { name: 'Ótica Boa Vista' });
    const created = await ctx.api('POST', '/api/ads', { token: owner.token, body: { business_id: business.id, title: 'Óculos em 10x', package_id: 'ad3', cta: 'profile' } });
    const adId = created.body.ad.id;
    assert.equal((await ctx.api('PATCH', `/api/admin/ads/${adId}`, { token: admin.token, body: { status: 'suspended' } })).status, 409);

    const checkout = await ctx.api('POST', '/api/billing/checkout', { token: owner.token, body: { business_id: business.id, kind: 'ad', ad_id: adId, method: 'pix' } });
    await ctx.api('POST', `/api/billing/payments/${checkout.body.payment.id}/simulate`, { token: owner.token });
    assert.ok((await ctx.api('GET', '/api/ads/active')).body.ads.some((ad) => ad.id === adId));

    await ctx.api('PATCH', `/api/admin/ads/${adId}`, { token: admin.token, body: { status: 'suspended' } });
    assert.ok(!(await ctx.api('GET', '/api/ads/active')).body.ads.some((ad) => ad.id === adId));
    const all = await ctx.api('GET', '/api/admin/ads', { token: admin.token });
    assert.equal(all.body.ads.find((ad) => ad.id === adId).state, 'suspended');
    await ctx.api('PATCH', `/api/admin/ads/${adId}`, { token: admin.token, body: { status: 'active' } });
    assert.ok((await ctx.api('GET', '/api/ads/active')).body.ads.some((ad) => ad.id === adId));

    const official = await ctx.api('POST', '/api/notices', { token: admin.token, body: { category: 'aviso', title: 'Mutirão de limpeza', text: 'Domingo, 8h.' } });
    const newer = await ctx.newUser('Morador novo');
    await ctx.api('POST', '/api/notices', { token: newer.token, body: { category: 'doacao', title: 'Doo um berço', text: 'Em bom estado.' } });
    assert.equal((await ctx.api('PATCH', `/api/admin/notices/${official.body.id}`, { token: newer.token, body: { pinned: true } })).status, 403);
    await ctx.api('PATCH', `/api/admin/notices/${official.body.id}`, { token: admin.token, body: { pinned: true } });

    const mural = await ctx.api('GET', '/api/notices');
    assert.equal(mural.body.notices[0].title, 'Mutirão de limpeza');
    assert.equal(mural.body.notices[0].pinned, true);
    assert.equal(mural.body.notices.filter((notice) => notice.id === official.body.id).length, 1);
});
