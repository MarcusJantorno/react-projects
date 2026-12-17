import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupEnv, startServer, realFetch } from './helpers.js';

setupEnv({ PAYMENT_PROVIDER: 'simulado' });

let ctx;
before(async () => {
    ctx = await startServer();
});
after(() => {
    ctx.server.close();
});

test('meta traz planos, bairros e o modo de pagamento', async () => {
    const { status, body } = await ctx.api('GET', '/api/meta');
    assert.equal(status, 200);
    assert.equal(body.bairros.length, 10);
    assert.deepEqual(body.plans.map((plan) => plan.id), ['comercio', 'supermercado']);
    assert.equal(body.payment_provider, 'simulado');
});

test('cadastro, login e sessão', async () => {
    const created = await ctx.api('POST', '/api/auth/register', {
        body: { name: 'Maria', email: 'maria@example.com', password: 'senha-segura-1', bairro: 'Resistência' }
    });
    assert.equal(created.status, 201);
    assert.ok(created.body.token);

    const duplicate = await ctx.api('POST', '/api/auth/register', {
        body: { name: 'Maria', email: 'MARIA@example.com', password: 'senha-segura-1' }
    });
    assert.equal(duplicate.status, 409);

    const weak = await ctx.api('POST', '/api/auth/register', { body: { name: 'Zé', email: 'ze@example.com', password: '123' } });
    assert.equal(weak.status, 400);

    const wrong = await ctx.api('POST', '/api/auth/login', { body: { email: 'maria@example.com', password: 'errada' } });
    assert.equal(wrong.status, 401);

    const login = await ctx.api('POST', '/api/auth/login', { body: { email: 'maria@example.com', password: 'senha-segura-1' } });
    assert.equal(login.status, 200);
    const me = await ctx.api('GET', '/api/auth/me', { token: login.body.token });
    assert.equal(me.body.user.name, 'Maria');
    assert.equal(me.body.user.password_hash, undefined);

    const anonymous = await ctx.api('GET', '/api/auth/me');
    assert.equal(anonymous.status, 401);
});

test('só publica quem tem plano ativo; o Pix simulado libera o plano uma única vez', async () => {
    const owner = await ctx.newUser('Dona Lúcia');
    const business = await ctx.newBusiness(owner.token, { name: 'Loja da Lúcia', category: 'moda' });
    assert.equal(business.status, 'active');

    const blocked = await ctx.api('POST', '/api/posts', { token: owner.token, body: { business_id: business.id, caption: 'Chegou coleção nova!' } });
    assert.equal(blocked.status, 402);
    assert.equal(blocked.body.code, 'PLAN_REQUIRED');

    const checkout = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'plan', plan_id: 'comercio', method: 'pix' }
    });
    assert.equal(checkout.status, 201);
    const payment = checkout.body.payment;
    assert.equal(payment.status, 'pending');
    assert.equal(payment.amount_cents, 3990);
    assert.match(payment.pix_qr, /^data:image\/png;base64,/);
    assert.ok(payment.pix_code.includes('NAO-PAGAR'));

    // Pedir de novo reaproveita a mesma cobrança em vez de gerar outra.
    const again = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'plan', plan_id: 'comercio', method: 'pix' }
    });
    assert.equal(again.body.payment.id, payment.id);

    const pending = await ctx.api('GET', `/api/billing/payments/${payment.id}`, { token: owner.token });
    assert.equal(pending.body.payment.status, 'pending');

    // Outra pessoa não enxerga nem confirma o pagamento alheio.
    const stranger = await ctx.newUser('Curioso');
    assert.equal((await ctx.api('GET', `/api/billing/payments/${payment.id}`, { token: stranger.token })).status, 403);
    assert.equal((await ctx.api('POST', `/api/billing/payments/${payment.id}/simulate`, { token: stranger.token })).status, 403);

    const paid = await ctx.api('POST', `/api/billing/payments/${payment.id}/simulate`, { token: owner.token });
    assert.equal(paid.body.payment.status, 'approved');
    assert.equal((await ctx.api('POST', `/api/billing/payments/${payment.id}/simulate`, { token: owner.token })).status, 409);

    const summary = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(summary.body.subscription.active, true);
    assert.equal(summary.body.subscription.plan_id, 'comercio');
    assert.equal(summary.body.subscription.days_left, 30);

    const posted = await ctx.api('POST', '/api/posts', { token: owner.token, body: { business_id: business.id, caption: 'Chegou coleção nova!' } });
    assert.equal(posted.status, 201);

    // Renovar o mesmo plano soma mais 30 dias ao período.
    await ctx.subscribe(owner.token, business.id, 'comercio');
    const renewed = await ctx.api('GET', `/api/billing/summary?business_id=${business.id}`, { token: owner.token });
    assert.equal(renewed.body.subscription.days_left, 60);

    // Plano vencido volta a bloquear.
    ctx.db.prepare(`UPDATE subscriptions SET current_period_end = '2020-01-01T00:00:00.000Z' WHERE business_id = ?`).run(business.id);
    const expired = await ctx.api('POST', '/api/posts', { token: owner.token, body: { business_id: business.id, caption: 'Outra' } });
    assert.equal(expired.status, 402);

    // Quem não é dono não publica pelo comércio dos outros.
    const intruder = await ctx.api('POST', '/api/posts', { token: stranger.token, body: { business_id: business.id, caption: 'Invasão' } });
    assert.equal(intruder.status, 403);
});

test('feed: curtir, comentar, salvar, seguir e notificar seguidores', async () => {
    const owner = await ctx.newUser('Seu Jorge');
    const business = await ctx.newBusiness(owner.token, { name: 'Padaria do Jorge', category: 'padaria' });
    await ctx.subscribe(owner.token, business.id, 'comercio');
    const fan = await ctx.newUser('Ana');

    assert.equal((await ctx.api('POST', `/api/businesses/${business.id}/follow`, { token: fan.token })).body.following, true);
    const posted = await ctx.api('POST', '/api/posts', { token: owner.token, body: { business_id: business.id, caption: 'Pão quentinho saindo agora' } });
    const postId = posted.body.id;

    const notifications = await ctx.api('GET', '/api/notifications', { token: fan.token });
    assert.equal(notifications.body.notifications[0].type, 'post');
    assert.equal(notifications.body.notifications[0].link, `/p/${postId}`);

    assert.equal((await ctx.api('POST', `/api/posts/${postId}/like`)).status, 401);
    const liked = await ctx.api('POST', `/api/posts/${postId}/like`, { token: fan.token });
    assert.deepEqual(liked.body, { liked: true, likes: 1 });
    await ctx.api('POST', `/api/posts/${postId}/like`, { token: fan.token });
    assert.equal((await ctx.api('GET', `/api/posts/${postId}`, { token: fan.token })).body.post.likes, 1);

    const comment = await ctx.api('POST', `/api/posts/${postId}/comments`, { token: fan.token, body: { text: 'Guarda dois pra mim!' } });
    assert.equal(comment.status, 201);
    await ctx.api('POST', `/api/posts/${postId}/save`, { token: fan.token });

    const feed = await ctx.api('GET', `/api/feed?business_id=${business.id}&highlights=1`, { token: fan.token });
    assert.equal(feed.body.posts.length, 1);
    assert.equal(feed.body.posts[0].liked, true);
    assert.equal(feed.body.posts[0].saved, true);
    assert.equal(feed.body.posts[0].comments, 1);
    assert.equal(feed.body.posts[0].can_delete, false);
    assert.ok(feed.body.highlights.some((item) => item.id === business.id));

    const following = await ctx.api('GET', '/api/feed?following=1', { token: fan.token });
    assert.ok(following.body.posts.every((post) => post.business_id === business.id));
    const saved = await ctx.api('GET', '/api/feed?saved=1', { token: fan.token });
    assert.equal(saved.body.posts.length, 1);
    const top = await ctx.api('GET', '/api/feed?sort=top');
    assert.equal(top.body.posts[0].id, postId);

    // O dono do comércio pode moderar os comentários da própria publicação.
    const removed = await ctx.api('DELETE', `/api/comments/${comment.body.comment.id}`, { token: owner.token });
    assert.equal(removed.status, 200);
    assert.equal((await ctx.api('DELETE', `/api/posts/${postId}`, { token: fan.token })).status, 403);
    assert.equal((await ctx.api('DELETE', `/api/posts/${postId}`, { token: owner.token })).status, 200);
});

test('ofertas do dia são do Plano Supermercado e alimentam o comparador de preços', async () => {
    const ownerA = await ctx.newUser('Mercado A');
    const marketA = await ctx.newBusiness(ownerA.token, { name: 'Supermercado Alfa' });
    const ownerB = await ctx.newUser('Mercado B');
    const marketB = await ctx.newBusiness(ownerB.token, { name: 'Supermercado Beta' });

    await ctx.subscribe(ownerA.token, marketA.id, 'comercio');
    const item = { product: 'Arroz Tipo 1 5kg', price_cents: 2490, old_price_cents: 2990, unit: 'pct', category: 'mercearia' };
    const upgrade = await ctx.api('POST', '/api/offers/batch', { token: ownerA.token, body: { business_id: marketA.id, items: [item] } });
    assert.equal(upgrade.status, 402);
    assert.equal(upgrade.body.code, 'PLAN_UPGRADE');

    await ctx.subscribe(ownerA.token, marketA.id, 'supermercado');
    await ctx.subscribe(ownerB.token, marketB.id, 'supermercado');
    const fan = await ctx.newUser('Cliente');
    await ctx.api('POST', `/api/businesses/${marketA.id}/follow`, { token: fan.token });

    const batch = await ctx.api('POST', '/api/offers/batch', {
        token: ownerA.token,
        body: { business_id: marketA.id, items: [item, { product: 'Feijão Carioca 1kg', price_cents: 799, unit: 'pct', category: 'mercearia' }] }
    });
    assert.deepEqual(batch.body, { created: 2 });
    await ctx.api('POST', '/api/offers/batch', {
        token: ownerB.token,
        body: { business_id: marketB.id, items: [{ ...item, price_cents: 2290, old_price_cents: null }] }
    });

    const invalid = await ctx.api('POST', '/api/offers/batch', {
        token: ownerA.token,
        body: { business_id: marketA.id, items: [{ product: 'Leite', price_cents: 500, old_price_cents: 400 }] }
    });
    assert.equal(invalid.status, 400);

    const compare = await ctx.api('GET', '/api/offers?q=arroz');
    assert.equal(compare.body.offers.length, 2);
    assert.equal(compare.body.offers[0].business_name, 'Supermercado Beta');
    assert.equal(compare.body.offers[0].best_price, true);
    assert.equal(compare.body.offers[1].best_price, false);
    assert.equal(compare.body.markets.length, 2);

    const accent = await ctx.api('GET', '/api/offers?q=feijao');
    assert.equal(accent.body.offers.length, 1);

    // Os seguidores recebem um aviso só, mesmo com mais de um envio no dia.
    await ctx.api('POST', '/api/offers/batch', {
        token: ownerA.token,
        body: { business_id: marketA.id, items: [{ product: 'Óleo de Soja 900ml', price_cents: 699, unit: 'un' }] }
    });
    const notifications = await ctx.api('GET', '/api/notifications', { token: fan.token });
    assert.equal(notifications.body.notifications.filter((entry) => entry.type === 'offers').length, 1);

    // "Repetir" copia as ofertas do último dia publicado e não duplica o que já está valendo.
    ctx.db.prepare(`UPDATE offers SET valid_from = '2020-01-01', valid_until = '2020-01-01' WHERE business_id = ?`).run(marketB.id);
    const repeated = await ctx.api('POST', '/api/offers/repeat', { token: ownerB.token, body: { business_id: marketB.id } });
    assert.deepEqual(repeated.body, { created: 1 });
    assert.equal((await ctx.api('POST', '/api/offers/repeat', { token: ownerB.token, body: { business_id: marketB.id } })).status, 409);
});

test('anúncio só entra no ar depois de pago e conta impressões e cliques', async () => {
    const owner = await ctx.newUser('Anunciante');
    const business = await ctx.newBusiness(owner.token, { name: 'Pet Shop Amigo', category: 'pet' });

    // Anúncio é avulso: não exige plano mensal.
    const created = await ctx.api('POST', '/api/ads', {
        token: owner.token,
        body: { business_id: business.id, title: 'Banho e tosa com 20% off', text: 'Só esta semana', package_id: 'ad7', cta: 'whatsapp' }
    });
    assert.equal(created.status, 201);
    const ad = created.body.ad;
    assert.equal(ad.state, 'awaiting_payment');
    assert.ok(!(await ctx.api('GET', '/api/ads/active')).body.ads.some((item) => item.id === ad.id));

    const checkout = await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'ad', ad_id: ad.id, method: 'pix' }
    });
    assert.equal(checkout.body.payment.amount_cents, 2990);
    await ctx.api('POST', `/api/billing/payments/${checkout.body.payment.id}/simulate`, { token: owner.token });

    const active = await ctx.api('GET', '/api/ads/active');
    assert.ok(active.body.ads.some((item) => item.id === ad.id));
    await ctx.api('POST', `/api/ads/${ad.id}/impression`);
    await ctx.api('POST', `/api/ads/${ad.id}/impression`);
    await ctx.api('POST', `/api/ads/${ad.id}/click`);

    const mine = await ctx.api('GET', `/api/ads/mine?business_id=${business.id}`, { token: owner.token });
    assert.equal(mine.body.ads[0].state, 'active');
    assert.equal(mine.body.ads[0].impressions, 2);
    assert.equal(mine.body.ads[0].clicks, 1);

    assert.equal((await ctx.api('POST', '/api/billing/checkout', {
        token: owner.token,
        body: { business_id: business.id, kind: 'ad', ad_id: ad.id, method: 'pix' }
    })).status, 409);
    assert.equal((await ctx.api('DELETE', `/api/ads/${ad.id}`, { token: owner.token })).status, 409);

    // Quando o prazo acaba, o anúncio sai do ar sozinho.
    ctx.db.prepare(`UPDATE ads SET ends_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`).run(ad.id);
    assert.ok(!(await ctx.api('GET', '/api/ads/active')).body.ads.some((item) => item.id === ad.id));
    assert.equal((await ctx.api('GET', `/api/ads/mine?business_id=${business.id}`, { token: owner.token })).body.ads[0].state, 'ended');
});

test('cupons: morador pega um código e o comerciante dá baixa uma única vez', async () => {
    const owner = await ctx.newUser('Dono');
    const business = await ctx.newBusiness(owner.token, { name: 'Lanchonete Sabor', category: 'alimentacao' });
    const validUntil = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const body = { business_id: business.id, title: '10% no combo', valid_until: validUntil, max_claims: 1 };

    assert.equal((await ctx.api('POST', '/api/coupons', { token: owner.token, body })).status, 402);
    await ctx.subscribe(owner.token, business.id, 'comercio');
    const created = await ctx.api('POST', '/api/coupons', { token: owner.token, body });
    assert.equal(created.status, 201);

    const first = await ctx.newUser('Primeiro');
    const second = await ctx.newUser('Segundo');
    const claimed = await ctx.api('POST', `/api/coupons/${created.body.id}/claim`, { token: first.token });
    assert.match(claimed.body.code, /^[A-Z2-9]{6}$/);
    const sameCode = await ctx.api('POST', `/api/coupons/${created.body.id}/claim`, { token: first.token });
    assert.equal(sameCode.body.code, claimed.body.code);
    assert.equal((await ctx.api('POST', `/api/coupons/${created.body.id}/claim`, { token: second.token })).status, 409);

    const list = await ctx.api('GET', `/api/coupons?business_id=${business.id}`, { token: first.token });
    assert.equal(list.body.coupons[0].my_code, claimed.body.code);
    assert.equal(list.body.coupons[0].sold_out, true);

    const wrongStore = await ctx.newBusiness(owner.token, { name: 'Outra Loja' });
    assert.equal((await ctx.api('POST', '/api/coupons/redeem', { token: owner.token, body: { business_id: wrongStore.id, code: claimed.body.code } })).status, 404);
    const redeemed = await ctx.api('POST', '/api/coupons/redeem', { token: owner.token, body: { business_id: business.id, code: claimed.body.code.toLowerCase() } });
    assert.equal(redeemed.body.user_name, 'Primeiro');
    assert.equal((await ctx.api('POST', '/api/coupons/redeem', { token: owner.token, body: { business_id: business.id, code: claimed.body.code } })).status, 409);
});

test('mural tem limite diário e denúncias chegam à administração', async () => {
    const resident = await ctx.newUser('Morador');
    const notice = { category: 'achados', title: 'Chave encontrada na praça', text: 'Encontrei um molho de chaves perto do campo.' };
    for(let index = 0; index < 3; index++){
        assert.equal((await ctx.api('POST', '/api/notices', { token: resident.token, body: notice })).status, 201);
    }
    assert.equal((await ctx.api('POST', '/api/notices', { token: resident.token, body: notice })).status, 429);
    assert.equal((await ctx.api('POST', '/api/notices', { body: notice })).status, 401);

    const list = await ctx.api('GET', '/api/notices?category=achados');
    assert.equal(list.body.notices.length, 3);
    const target = list.body.notices[0].id;

    const reporter = await ctx.newUser('Vizinho');
    await ctx.api('POST', '/api/reports', { token: reporter.token, body: { target_type: 'notice', target_id: target, reason: 'Conteúdo repetido' } });

    assert.equal((await ctx.api('GET', '/api/admin/reports', { token: reporter.token })).status, 403);
    const admin = await ctx.newUser('Admin');
    ctx.db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(admin.id);
    const reports = await ctx.api('GET', '/api/admin/reports', { token: admin.token });
    assert.equal(reports.body.reports.length, 1);
    assert.ok(reports.body.reports[0].target.text.includes('Chave encontrada'));
    await ctx.api('POST', `/api/admin/reports/${reports.body.reports[0].id}`, { token: admin.token, body: { action: 'remove' } });
    assert.equal((await ctx.api('GET', '/api/notices?category=achados')).body.notices.length, 2);
});

test('morador indica um comércio, a administração aprova e o dono assume o perfil', async () => {
    const resident = await ctx.newUser('Indicador');
    const suggested = await ctx.newBusiness(resident.token, { name: 'Borracharia do Zé', category: 'automotivo', mode: 'suggestion' });
    assert.equal(suggested.status, 'pending');
    assert.equal((await ctx.api('GET', `/api/businesses/${suggested.slug}`)).status, 404);

    const admin = await ctx.newUser('Admin 2');
    ctx.db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(admin.id);
    await ctx.api('PATCH', `/api/admin/businesses/${suggested.id}`, { token: admin.token, body: { status: 'active' } });

    const visible = await ctx.api('GET', `/api/businesses/${suggested.slug}`);
    assert.equal(visible.body.business.claimed, false);
    assert.equal(visible.body.business.document, undefined);

    const realOwner = await ctx.newUser('Zé');
    assert.equal((await ctx.api('POST', `/api/businesses/${suggested.id}/claim`, { token: realOwner.token, body: { message: 'Sou o dono' } })).status, 201);
    assert.equal((await ctx.api('POST', `/api/businesses/${suggested.id}/claim`, { token: realOwner.token, body: {} })).status, 409);
    const claims = await ctx.api('GET', '/api/admin/claims', { token: admin.token });
    await ctx.api('POST', `/api/admin/claims/${claims.body.claims[0].id}`, { token: admin.token, body: { action: 'approve' } });

    const session = await ctx.api('GET', '/api/auth/me', { token: realOwner.token });
    assert.equal(session.body.businesses[0].id, suggested.id);

    // Cortesia / pagamento em dinheiro: a administração libera o plano na mão.
    const grant = await ctx.api('POST', `/api/admin/businesses/${suggested.id}/grant`, { token: admin.token, body: { plan_id: 'comercio', days: 15, amount_cents: 2000 } });
    assert.equal(grant.status, 200);
    const posted = await ctx.api('POST', '/api/posts', { token: realOwner.token, body: { business_id: suggested.id, caption: 'Agora no aplicativo!' } });
    assert.equal(posted.status, 201);
    const overview = await ctx.api('GET', '/api/admin/overview', { token: admin.token });
    assert.ok(overview.body.overview.revenue_total_cents >= 2000);
});

test('cadastro de comércio valida mapa, telefone e categoria; avaliações e estatísticas', async () => {
    const owner = await ctx.newUser('Validador');
    const outside = await ctx.api('POST', '/api/businesses', {
        token: owner.token,
        body: { name: 'Fora da região', category: 'outros', bairro: 'São Pedro', lat: -23.55, lng: -46.63 }
    });
    assert.equal(outside.status, 400);
    const badPhone = await ctx.api('POST', '/api/businesses', {
        token: owner.token,
        body: { name: 'Telefone ruim', category: 'outros', bairro: 'São Pedro', whatsapp: '123' }
    });
    assert.equal(badPhone.status, 400);

    const business = await ctx.newBusiness(owner.token, { name: 'Açaí da Praça', whatsapp: '+55 (27) 99888-7766', document: '123.456.789-09' });
    const same = await ctx.newBusiness(owner.token, { name: 'Açaí da Praça' });
    assert.equal(business.slug, 'acai-da-praca');
    assert.equal(same.slug, 'acai-da-praca-2');
    const manage = await ctx.api('GET', `/api/businesses/${business.id}/manage`, { token: owner.token });
    assert.equal(manage.body.business.whatsapp, '27998887766');
    assert.equal(manage.body.business.document, '12345678909');

    const search = await ctx.api('GET', '/api/businesses?q=acai');
    assert.equal(search.body.businesses.length, 2);

    const client = await ctx.newUser('Cliente fiel');
    assert.equal((await ctx.api('POST', `/api/businesses/${business.id}/reviews`, { token: owner.token, body: { rating: 5 } })).status, 403);
    await ctx.api('POST', `/api/businesses/${business.id}/reviews`, { token: client.token, body: { rating: 4, text: 'Muito bom' } });
    await ctx.api('POST', `/api/businesses/${business.id}/reviews`, { token: client.token, body: { rating: 5, text: 'Melhor ainda' } });
    const detail = await ctx.api('GET', `/api/businesses/${business.slug}`, { token: client.token });
    assert.equal(detail.body.business.rating, 5);
    assert.equal(detail.body.business.reviews_count, 1);
    assert.equal(detail.body.business.my_review.rating, 5);

    await ctx.api('POST', `/api/businesses/${business.id}/event`, { body: { type: 'view' } });
    await ctx.api('POST', `/api/businesses/${business.id}/event`, { body: { type: 'whatsapp' } });
    const stats = await ctx.api('GET', `/api/businesses/${business.id}/stats`, { token: owner.token });
    assert.equal(stats.body.totals.view, 1);
    assert.equal(stats.body.totals.whatsapp, 1);
    assert.equal(stats.body.series.length, 30);
    assert.equal((await ctx.api('GET', `/api/businesses/${business.id}/stats`, { token: client.token })).status, 403);
});

test('upload aceita só imagem de verdade', async () => {
    const user = await ctx.newUser('Fotógrafo');
    async function send(bytes, name, type){
        const form = new FormData();
        form.append('file', new Blob([bytes], { type }), name);
        const response = await realFetch(`${ctx.base}/api/uploads`, { method: 'POST', headers: { Authorization: `Bearer ${user.token}` }, body: form });
        return { status: response.status, body: await response.json() };
    }
    const fake = await send(Buffer.from('<script>alert(1)</script>'), 'foto.png', 'image/png');
    assert.equal(fake.status, 400);

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const real = await send(png, 'qualquer-nome.exe', 'application/octet-stream');
    assert.equal(real.status, 201);
    assert.match(real.body.url, /^\/uploads\/[0-9a-f]{32}\.png$/);
    const served = await realFetch(ctx.base + real.body.url);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');

    const external = await ctx.api('PUT', '/api/auth/me', { token: user.token, body: { name: 'Fotógrafo', avatar_url: 'https://site-externo.example/foto.jpg' } });
    assert.equal(external.status, 400);
});

test('lembrete de vencimento é enviado uma vez por período', async () => {
    const { sendExpiryReminders } = await import('../src/services.js');
    const owner = await ctx.newUser('Esquecido');
    const business = await ctx.newBusiness(owner.token, { name: 'Loja Quase Vencendo' });
    await ctx.subscribe(owner.token, business.id, 'comercio');
    await ctx.api('POST', '/api/notifications/read', { token: owner.token });

    const inThreeDays = new Date(Date.now() + 3 * 86400000).toISOString();
    ctx.db.prepare('UPDATE subscriptions SET current_period_end = ? WHERE business_id = ?').run(inThreeDays, business.id);
    sendExpiryReminders();
    sendExpiryReminders();
    const unread = () => ctx.db.prepare(`SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND type = 'plan'`).get(owner.id).total;
    assert.equal(unread(), 1);

    ctx.db.prepare(`UPDATE subscriptions SET current_period_end = '2020-01-01T00:00:00.000Z' WHERE business_id = ?`).run(business.id);
    sendExpiryReminders();
    sendExpiryReminders();
    assert.equal(unread(), 2);
});
