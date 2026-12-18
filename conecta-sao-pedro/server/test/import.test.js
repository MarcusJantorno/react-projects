// Importação de comércios: base aberta da região (Overture Maps + OpenStreetMap) e planilha da administração.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupEnv, startServer, realFetch } from './helpers.js';

setupEnv();

let ctx;
let admin;
let resident;
before(async () => {
    ctx = await startServer();
    admin = await ctx.newUser('Admin Importação');
    ctx.db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(admin.id);
    resident = await ctx.newUser('Moradora Importação');
});
after(() => {
    ctx.server.close();
});

test('classificador separa comércio de igreja, escola e posto público e acerta a categoria pelo nome', async () => {
    const { classify } = await import('../src/importer/classify.js');
    assert.equal(classify('Igreja Batista Nova Palestina', { group: 'cultural_and_historic' }).skip, 'não é comércio');
    assert.equal(classify('EMEF Neusa Nunes Gonçalves', { group: 'education' }).skip, 'não é comércio');
    assert.equal(classify('Unidade de Saúde Ilha das Caieiras', { group: 'health_care' }).skip, 'não é comércio');
    assert.equal(classify('São José', { type: 'grocery_store' }).skip, 'nome de bairro');
    assert.equal(classify('Jeferson', {}).skip, 'sem categoria');
    assert.equal(classify('Lápis de Cor Papelaria', { type: 'furniture_store', group: 'shopping' }).category, 'outros');
    assert.equal(classify('Neto estética automotiva', { basic: 'automotive_service' }).category, 'automotivo');
    assert.equal(classify('Borges refrigeração', { group: 'services_and_business' }).category, 'servicos');
    assert.equal(classify('Bar e Restaurante do Aguinaldo', { type: 'brazilian_restaurant' }).category, 'alimentacao');
    assert.equal(classify('Barbearia Dias', { type: 'barber' }).category, 'beleza');
    assert.equal(classify('Supermercado Ovelha', { type: 'grocery_store' }).category, 'supermercado');
    assert.equal(classify('Sipolatti', { type: 'appliance_store', group: 'shopping' }).category, 'casa');
    assert.equal(classify('Academia Ilha Fitness', { type: 'gym' }).category, 'esporte');
});

test('conversores limpam nome, endereço e telefone e só aceitam pontos dentro dos bairros', async () => {
    const { fromOverture, fromOsm, cleanName, cleanAddress, cleanPhone, sameBusiness } = await import('../src/importer/sources.js');
    assert.equal(cleanName('Multishow Supermercados São Pedro: Carnes, Bebidas, Vitória'), 'Multishow Supermercados São Pedro');
    assert.equal(cleanName('Sousa Confecções, Rod Serafim Derenze Num 4075'), 'Sousa Confecções');
    assert.equal(cleanAddress('Brasil'), null);
    assert.equal(cleanAddress('R. Central, 52'), 'R. Central, 52');
    assert.equal(cleanPhone('+5527997411134'), '27997411134');
    assert.equal(cleanPhone('055 027 3233-1645'), '2732331645');
    assert.equal(cleanPhone('+557788342347'), null);

    const feature = {
        id: 'gers-1',
        geometry: { type: 'Point', coordinates: [-40.3369, -20.2820] },
        properties: {
            confidence: 0.97,
            names: { primary: 'Padaria Los Manos.' },
            taxonomy: { primary: 'bakery', hierarchy: ['food_and_drink', 'casual_eatery', 'bakery'] },
            basic_category: 'casual_eatery',
            phones: ['+5527996425345'],
            emails: ['contato@example.com'],
            websites: ['https://www.instagram.com/padarialosmanos/'],
            socials: ['https://www.facebook.com/123456', 'https://wa.me/5527996425345'],
            addresses: [{ freeform: 'R. Natalino de Freitas Neves, 89' }]
        }
    };
    const record = fromOverture(feature);
    assert.deepEqual(record, {
        source: 'overture',
        source_id: 'gers-1',
        name: 'Padaria Los Manos',
        category: 'padaria',
        bairro: 'São Pedro',
        address: 'R. Natalino de Freitas Neves, 89',
        phone: '27996425345',
        whatsapp: '27996425345',
        instagram: 'padarialosmanos',
        website: 'https://www.facebook.com/123456',
        lat: -20.282,
        lng: -40.3369,
        confidence: 0.97
    });
    assert.equal(fromOverture({ ...feature, properties: { ...feature.properties, confidence: 0.2 } }).skip, 'pouca confirmação');
    assert.equal(fromOverture({ ...feature, geometry: { type: 'Point', coordinates: [-40.30, -20.32] } }).skip, 'fora da região');

    const osm = fromOsm({ type: 'way', id: 51446895, center: { lat: -20.2789424, lon: -40.3283 }, tags: { name: 'Rede Show', shop: 'supermarket' } });
    assert.equal(osm.source_id, 'way/51446895');
    assert.equal(osm.category, 'supermercado');
    assert.equal(osm.bairro, 'Redenção');

    const base = { name: 'Sipolatti', bairro: 'São José', lat: -20.2817, lng: -40.3310 };
    assert.equal(sameBusiness(base, { name: 'Sipolati', bairro: 'São José', lat: -20.2816, lng: -40.3311 }), true);
    assert.equal(sameBusiness(base, { name: 'Sipolatti', bairro: 'Resistência', lat: -20.2710, lng: -40.3187 }), false);
    assert.equal(sameBusiness(base, { name: 'Casa do Ciclista', bairro: 'São José', lat: -20.2817, lng: -40.3310 }), false);
});

test('base aberta entra uma vez só, sem dono, e aparece na listagem e na busca', async () => {
    const forbidden = await ctx.api('GET', '/api/admin/import', { token: resident.token });
    assert.equal(forbidden.status, 403);

    const status = await ctx.api('GET', '/api/admin/import', { token: admin.token });
    assert.equal(status.status, 200);
    assert.ok(status.body.base.total > 200);
    assert.equal(Object.keys(status.body.base.by_bairro).length, 10);
    assert.equal(status.body.totals.from_base, 0);

    const first = await ctx.api('POST', '/api/admin/import/base', { token: admin.token });
    assert.equal(first.status, 200);
    assert.equal(first.body.report.created, status.body.base.total);
    assert.equal(first.body.report.invalid.length, 0);
    assert.equal(first.body.totals.from_base, status.body.base.total);
    assert.equal(first.body.totals.unclaimed, status.body.base.total);

    const again = await ctx.api('POST', '/api/admin/import/base', { token: admin.token });
    assert.equal(again.body.report.created, 0);
    assert.equal(again.body.report.existing, status.body.base.total);

    const list = await ctx.api('GET', '/api/businesses?bairro=' + encodeURIComponent('Nova Palestina'));
    assert.ok(list.body.businesses.length > 20);
    const sample = list.body.businesses[0];
    assert.equal(sample.claimed, false);
    assert.ok(['overture', 'osm'].includes(sample.source));
    assert.equal(sample.owner_id, undefined);

    const search = await ctx.api('GET', '/api/search?q=supermercado');
    assert.ok(search.body.businesses.length > 0);

    const unclaimed = await ctx.api('GET', '/api/admin/businesses?owner=none', { token: admin.token });
    assert.ok(unclaimed.body.businesses.every((business) => business.owner_id === null));
});

test('morador pede a posse de um comércio importado e passa a ser o dono', async () => {
    const list = await ctx.api('GET', '/api/businesses?q=padaria');
    const target = list.body.businesses.find((business) => !business.claimed);
    assert.ok(target);
    const claim = await ctx.api('POST', `/api/businesses/${target.id}/claim`, { token: resident.token, body: { message: 'Sou o dono.' } });
    assert.equal(claim.status, 201);
    const claims = await ctx.api('GET', '/api/admin/claims', { token: admin.token });
    const pending = claims.body.claims.find((item) => item.business_id === target.id);
    const approve = await ctx.api('POST', `/api/admin/claims/${pending.id}`, { token: admin.token, body: { action: 'approve' } });
    assert.equal(approve.status, 200);
    const detail = await ctx.api('GET', `/api/businesses/${target.slug}`, { token: resident.token });
    assert.equal(detail.body.business.claimed, true);
    assert.equal(detail.body.business.is_owner, true);

    const manage = await ctx.api('GET', `/api/businesses/${target.id}/manage`, { token: resident.token });
    const update = await ctx.api('PUT', `/api/businesses/${target.id}`, {
        token: resident.token,
        body: { ...manage.body.business, description: 'Pão quentinho toda hora.', website: 'www.padaria.example' }
    });
    assert.equal(update.status, 200);
    const after = await ctx.api('GET', `/api/businesses/${target.slug}`);
    assert.equal(after.body.business.website, 'https://www.padaria.example');

    // Reimportar não desfaz o que o dono mudou nem cria o comércio de novo.
    const again = await ctx.api('POST', '/api/admin/import/base', { token: admin.token });
    assert.equal(again.body.report.created, 0);
});

test('planilha: confere antes, aponta a linha com erro, não repete e grava só quando confirma', async () => {
    const template = await realFetch(`${ctx.base}/api/admin/import/template`, { headers: { Authorization: `Bearer ${admin.token}` } });
    assert.equal(template.status, 200);
    const bytes = Buffer.from(await template.arrayBuffer());
    assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
    assert.ok(bytes.subarray(3).toString('utf8').startsWith('nome;categoria;bairro;endereco;telefone;whatsapp;instagram;site;latitude;longitude;descricao'));

    const csv = [
        'Nome;Categoria;Bairro;Endereço;Telefone;WhatsApp;Instagram;Site;Latitude;Longitude;Descrição',
        'Mercearia Planilha Um;Supermercados e açougues;sao pedro;"Rua A, 10";27 3333-1111;(27) 99999-1111;@merceariaum;;-20,2815;-40,3371;Aberta todo dia',
        'Salão Planilha Dois;;Resistência;;;;;;;;',
        'Loja Sem Bairro;moda;;;;;;;;;',
        'Oficina Fora;automotivo;Jardim Camburi;;;;;;;;',
        'Lanchonete Telefone Ruim;alimentacao;Conquista;;123;;;;;;',
        'Mercearia Planilha Um;supermercado;São Pedro;;;;;;-20,2815;-40,3371;'
    ].join('\r\n');

    const preview = await ctx.api('POST', '/api/admin/import/csv', { token: admin.token, body: { csv } });
    assert.equal(preview.status, 200);
    assert.equal(preview.body.saved, false);
    assert.equal(preview.body.report.total, 6);
    assert.equal(preview.body.report.created, 2);
    assert.deepEqual(preview.body.report.invalid.map((item) => item.line), [4, 5, 6]);
    assert.match(preview.body.report.invalid[0].error, /bairro/i);
    assert.match(preview.body.report.invalid[1].error, /Jardim Camburi/);
    assert.match(preview.body.report.invalid[2].error, /Telefone/);
    assert.deepEqual(preview.body.report.duplicates.map((item) => item.line), [7]);
    const before = await ctx.api('GET', '/api/businesses?q=planilha');
    assert.equal(before.body.businesses.length, 0);

    const saved = await ctx.api('POST', '/api/admin/import/csv', { token: admin.token, body: { csv, confirm: true } });
    assert.equal(saved.body.saved, true);
    assert.equal(saved.body.report.created, 2);
    const list = await ctx.api('GET', '/api/businesses?q=planilha');
    assert.equal(list.body.businesses.length, 2);
    const mercearia = list.body.businesses.find((business) => business.name === 'Mercearia Planilha Um');
    assert.equal(mercearia.category, 'supermercado');
    assert.equal(mercearia.bairro, 'São Pedro');
    assert.equal(mercearia.address, 'Rua A, 10');
    assert.equal(mercearia.phone, '2733331111');
    assert.equal(mercearia.whatsapp, '27999991111');
    assert.equal(mercearia.instagram, 'merceariaum');
    assert.equal(mercearia.lat, -20.2815);
    assert.equal(mercearia.source, 'planilha');
    const salao = list.body.businesses.find((business) => business.name === 'Salão Planilha Dois');
    assert.equal(salao.category, 'beleza');
    assert.equal(salao.lat, null);

    const repeat = await ctx.api('POST', '/api/admin/import/csv', { token: admin.token, body: { csv, confirm: true } });
    assert.equal(repeat.body.report.created, 0);
    assert.equal(repeat.body.report.duplicates.length, 3);

    const empty = await ctx.api('POST', '/api/admin/import/csv', { token: admin.token, body: { csv: 'coluna;outra\r\nx;y' } });
    assert.match(empty.body.report.invalid[0].error, /coluna "nome"/);
    const none = await ctx.api('POST', '/api/admin/import/csv', { token: admin.token, body: {} });
    assert.equal(none.status, 400);
});
