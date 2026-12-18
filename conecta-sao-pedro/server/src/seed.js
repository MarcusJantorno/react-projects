// Dados de DEMONSTRAÇÃO: comércios, publicações e ofertas fictícios para ver o aplicativo funcionando.
// Uso: npm run seed            (só preenche um banco vazio)
//      npm run seed -- --reset (apaga tudo e recria os dados de exemplo)
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config, BAIRROS, CATEGORIES } from './config.js';
import { db } from './db.js';
import { extendSubscription } from './services.js';
import { normalize, slugify, addDays, nowISO, todayBR, randomCode } from './util.js';

const PASSWORD = 'conecta123';
const reset = process.argv.includes('--reset');

if(config.isProduction){
    console.error('O seed cria contas com senha conhecida e não roda em produção.');
    process.exit(1);
}

const hasData = db.prepare('SELECT COUNT(*) AS total FROM businesses').get().total > 0;
if(hasData && !reset){
    console.log('O banco já tem comércios. Use "npm run seed -- --reset" para apagar tudo e recriar os dados de exemplo.');
    process.exit(0);
}

if(reset){
    db.pragma('foreign_keys = OFF');
    for(const table of ['order_items', 'orders', 'stories', 'products', 'notifications', 'reports', 'notices', 'reviews', 'coupon_claims', 'coupons', 'offers', 'follows', 'comments',
        'post_saves', 'post_likes', 'posts', 'payments', 'ads', 'subscriptions', 'claims', 'business_stats', 'businesses', 'users']){
        db.prepare(`DELETE FROM ${table}`).run();
    }
    db.pragma('foreign_keys = ON');
    for(const file of fs.readdirSync(config.uploadsDir, { withFileTypes: true })){
        if(file.isFile() && file.name.startsWith('demo-')){
            fs.unlinkSync(path.join(config.uploadsDir, file.name));
        }
    }
}

fs.mkdirSync(config.uploadsDir, { recursive: true });

// ---- imagens de exemplo: cartões em SVG gerados aqui mesmo, sem depender de banco de imagens ----

const PALETTES = {
    supermercado: ['#0b3d2e', '#14805e', '#b9f5d8'],
    alimentacao: ['#4a1d0f', '#b5451b', '#ffd9b8'],
    padaria: ['#4a2f0b', '#a8691a', '#ffe7ba'],
    peixaria: ['#062c47', '#0f6aa3', '#c4e9ff'],
    farmacia: ['#3d0b1c', '#a3193f', '#ffd0dc'],
    beleza: ['#3a0b3d', '#8f2b96', '#f7d2fa'],
    pet: ['#0b2f3d', '#1c8196', '#c6f3fb'],
    moda: ['#2c0b3d', '#6a2bb0', '#e4d2ff'],
    construcao: ['#3d2a0b', '#96701c', '#fbeac6'],
    automotivo: ['#1c232b', '#44566b', '#d5e0ec'],
    tecnologia: ['#0b1c3d', '#2450b0', '#d0defc']
};

function escapeXml(value){
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function writeSvg(name, svg){
    fs.writeFileSync(path.join(config.uploadsDir, name), svg);
    return `/uploads/${name}`;
}

function cardImage(name, category, { label, lines, footer, number }){
    const [dark, mid, light] = PALETTES[category] || PALETTES.automotivo;
    const headline = lines.map((line, index) => `<text x="80" y="${470 + index * 104}" font-size="88" font-weight="700" fill="#ffffff">${escapeXml(line)}</text>`).join('');
    return writeSvg(name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" font-family="'DM Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">
    <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/></linearGradient>
    </defs>
    <rect width="1080" height="1080" fill="url(#g)"/>
    <circle cx="930" cy="170" r="260" fill="${light}" opacity="0.10"/>
    <circle cx="1010" cy="930" r="180" fill="${light}" opacity="0.08"/>
    <rect x="0" y="0" width="14" height="1080" fill="${light}"/>
    <text x="80" y="150" font-size="30" font-weight="600" letter-spacing="6" fill="${light}">${escapeXml(label.toUpperCase())}</text>
    <text x="1000" y="330" font-size="300" font-weight="700" text-anchor="end" fill="${light}" opacity="0.16">${escapeXml(number)}</text>
    ${headline}
    <rect x="80" y="900" width="920" height="2" fill="${light}" opacity="0.35"/>
    <text x="80" y="970" font-size="34" fill="${light}">${escapeXml(footer)}</text>
    <text x="1000" y="970" font-size="26" text-anchor="end" fill="${light}" opacity="0.7">imagem de exemplo</text>
</svg>`);
}

function storyImage(name, category, { label, lines, footer }){
    const [dark, mid, light] = PALETTES[category] || PALETTES.automotivo;
    const headline = lines.map((line, index) => `<text x="90" y="${820 + index * 130}" font-size="112" font-weight="700" fill="#ffffff">${escapeXml(line)}</text>`).join('');
    return writeSvg(name, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" font-family="'DM Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">
    <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/></linearGradient>
    </defs>
    <rect width="1080" height="1920" fill="url(#g)"/>
    <circle cx="900" cy="330" r="360" fill="${light}" opacity="0.10"/>
    <circle cx="140" cy="1700" r="300" fill="${light}" opacity="0.08"/>
    <text x="90" y="640" font-size="40" font-weight="600" letter-spacing="8" fill="${light}">${escapeXml(label.toUpperCase())}</text>
    ${headline}
    <rect x="90" y="1500" width="900" height="3" fill="${light}" opacity="0.35"/>
    <text x="90" y="1580" font-size="44" fill="${light}">${escapeXml(footer)}</text>
    <text x="90" y="1640" font-size="30" fill="${light}" opacity="0.7">imagem de exemplo</text>
</svg>`);
}

function logoImage(slug, name, category){
    const [dark, mid, light] = PALETTES[category] || PALETTES.automotivo;
    const initials = name.split(/\s+/).filter((word) => word.length > 2).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
    return writeSvg(`demo-logo-${slug}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" font-family="'DM Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
    <rect width="240" height="240" fill="url(#g)"/>
    <text x="120" y="150" font-size="96" font-weight="700" text-anchor="middle" fill="${light}">${escapeXml(initials)}</text>
</svg>`);
}

function coverImage(slug, category){
    const [dark, mid, light] = PALETTES[category] || PALETTES.automotivo;
    return writeSvg(`demo-cover-${slug}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="${mid}"/></linearGradient></defs>
    <rect width="1200" height="420" fill="url(#g)"/>
    <circle cx="1040" cy="60" r="220" fill="${light}" opacity="0.10"/>
    <circle cx="180" cy="430" r="200" fill="${light}" opacity="0.07"/>
    <path d="M0 330 Q 300 270 600 330 T 1200 330 V 420 H 0 Z" fill="${light}" opacity="0.10"/>
</svg>`);
}

// ---- usuários ----

const hash = bcrypt.hashSync(PASSWORD, 10);
const insertUser = db.prepare('INSERT INTO users (name, email, password_hash, role, bairro, created_at) VALUES (?, ?, ?, ?, ?, ?)');

function user(name, email, role = 'user', bairro = 'São Pedro', daysAgo = 40){
    return Number(insertUser.run(name, email, hash, role, bairro, addDays(nowISO(), -daysAgo)).lastInsertRowid);
}

const admin = user('Administração', 'admin@example.com', 'admin');
const residents = [
    user('Ana Paula (moradora)', 'morador@example.com', 'user', 'Ilha das Caieiras', 12),
    user('Carlos Henrique', 'carlos@example.com', 'user', 'Resistência', 8),
    user('Dona Marlene', 'marlene@example.com', 'user', 'Santo André', 5),
    user('Jéssica Lima', 'jessica@example.com', 'user', 'Nova Palestina', 2)
];

// ---- comércios (todos fictícios) ----

const WEEK = { 0: null, 1: { open: '08:00', close: '18:00' }, 2: { open: '08:00', close: '18:00' }, 3: { open: '08:00', close: '18:00' }, 4: { open: '08:00', close: '18:00' }, 5: { open: '08:00', close: '18:00' }, 6: { open: '08:00', close: '13:00' } };
const EVERYDAY = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((day) => [day, { open: '07:00', close: '21:00' }]));
const NIGHT = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((day) => [day, day === 1 ? null : { open: '11:00', close: '23:00' }]));

const BUSINESSES = [
    { key: 'mare', name: 'Supermercado Maré Alta', category: 'supermercado', bairro: 'São Pedro', plan: 'supermercado', email: 'mercado@example.com', hours: EVERYDAY, delivery: true, verified: true,
        description: 'Supermercado de bairro com açougue, padaria e hortifrúti fresquinho todo dia. Entregamos em toda a Grande São Pedro.' },
    { key: 'vizinho', name: 'Mercadinho Bom Vizinho', category: 'supermercado', bairro: 'Nova Palestina', plan: 'supermercado', email: 'mercadinho@example.com', hours: EVERYDAY, delivery: true,
        description: 'O mercadinho da esquina com preço de atacado. Ofertas novas todos os dias.' },
    { key: 'pao', name: 'Padaria Pão da Ilha', category: 'padaria', bairro: 'Ilha das Caieiras', plan: 'comercio', email: 'padaria@example.com', hours: EVERYDAY, verified: true,
        description: 'Pão quentinho de hora em hora, bolos caseiros e o melhor café coado da ilha.' },
    { key: 'peixe', name: 'Peixaria Maré Cheia', category: 'peixaria', bairro: 'Ilha das Caieiras', plan: 'comercio', email: 'peixaria@example.com', hours: WEEK,
        description: 'Peixe fresco, camarão e siri desfiado direto de quem pesca. Limpamos na hora.' },
    { key: 'moqueca', name: 'Restaurante Sabor da Moqueca', category: 'alimentacao', bairro: 'Ilha das Caieiras', plan: 'comercio', email: 'restaurante@example.com', hours: NIGHT, delivery: true, verified: true,
        description: 'Moqueca capixaba na panela de barro, torta capixaba e casquinha de siri com vista para a baía.' },
    { key: 'farmacia', name: 'Farmácia Vida Nova', category: 'farmacia', bairro: 'Santo André', plan: 'comercio', email: 'farmacia@example.com', hours: EVERYDAY, delivery: true,
        description: 'Medicamentos, perfumaria e aferição de pressão. Entrega grátis no bairro.' },
    { key: 'salao', name: 'Salão Bela Resistência', category: 'beleza', bairro: 'Resistência', plan: 'comercio', email: 'salao@example.com', hours: WEEK,
        description: 'Cabelo, unhas, sobrancelha e maquiagem. Atendimento com hora marcada pelo WhatsApp.' },
    { key: 'pet', name: 'Pet Shop Patinhas', category: 'pet', bairro: 'Conquista', plan: 'comercio', email: 'pet@example.com', hours: WEEK, delivery: true,
        description: 'Banho e tosa, rações e acessórios. Buscamos e levamos o seu pet.' },
    { key: 'lanche', name: 'Lanchonete Ponto Certo', category: 'alimentacao', bairro: 'Comdusa', plan: 'comercio', email: 'lanchonete@example.com', hours: NIGHT, delivery: true,
        description: 'Hambúrguer artesanal, pastel e açaí. Peça pelo WhatsApp e receba em casa.' },
    { key: 'moda', name: 'Moda Praia & Cia', category: 'moda', bairro: 'São Pedro', plan: null, email: 'moda@example.com', hours: WEEK,
        description: 'Moda feminina, masculina e infantil com parcelamento facilitado.' },
    { key: 'obra', name: 'Casa & Obra Materiais', category: 'construcao', bairro: 'Redenção', plan: null, email: 'obra@example.com', hours: WEEK, delivery: true,
        description: 'Cimento, areia, tintas e ferramentas. Entrega na obra.' },
    { key: 'cell', name: 'Cell Fix Assistência', category: 'tecnologia', bairro: 'Santos Reis', plan: null, email: 'cell@example.com', hours: WEEK,
        description: 'Conserto de celulares na hora, películas, capinhas e acessórios.' },
    { key: 'oficina', name: 'Oficina do Tião', category: 'automotivo', bairro: 'São José', plan: null, email: null, hours: WEEK,
        description: 'Mecânica geral, troca de óleo e alinhamento.' }
];

const insertBusiness = db.prepare(`
    INSERT INTO businesses (owner_id, created_by, name, slug, category, description, whatsapp, phone, instagram, address, bairro, lat, lng,
        logo_url, cover_url, hours, delivery, status, verified, search_text, created_at)
    VALUES (@owner_id, @created_by, @name, @slug, @category, @description, @whatsapp, NULL, NULL, @address, @bairro, @lat, @lng,
        @logo_url, @cover_url, @hours, @delivery, 'active', @verified, @search_text, @created_at)
`);

const ids = {};
BUSINESSES.forEach((business, index) => {
    const slug = slugify(business.name);
    const center = BAIRROS.find((bairro) => bairro.name === business.bairro);
    const ownerId = business.email ? user(`Responsável - ${business.name}`, business.email, 'user', business.bairro, index < 9 ? 40 + index : 13 - index) : null;
    const categoryName = CATEGORIES.find((category) => category.id === business.category).name;
    const result = insertBusiness.run({
        owner_id: ownerId,
        created_by: ownerId || admin,
        name: business.name,
        slug,
        category: business.category,
        description: business.description,
        // Números fictícios (prefixo 0000) para ninguém receber mensagem por engano.
        whatsapp: `279900000${String(index + 10).padStart(2, '0')}`,
        address: `Rua de Exemplo, ${100 + index * 37} (endereço fictício)`,
        bairro: business.bairro,
        // Espalha os pontos ao redor do centro do bairro.
        lat: Number((center.lat + Math.sin(index * 2.4) * 0.0012).toFixed(6)),
        lng: Number((center.lng + Math.cos(index * 2.4) * 0.0012).toFixed(6)),
        logo_url: logoImage(slug, business.name, business.category),
        cover_url: coverImage(slug, business.category),
        hours: JSON.stringify(business.hours),
        delivery: business.delivery ? 1 : 0,
        verified: business.verified ? 1 : 0,
        search_text: normalize(`${business.name} ${categoryName} ${business.bairro} ${business.description}`),
        created_at: addDays(nowISO(), -30 + index)
    });
    const id = Number(result.lastInsertRowid);
    ids[business.key] = { id, slug, ownerId, ...business };
    if(business.plan){
        extendSubscription(id, business.plan, 30);
    }
});

// ---- publicações ----

const insertPost = db.prepare('INSERT INTO posts (business_id, caption, images, created_at) VALUES (?, ?, ?, ?)');
const POSTS = [
    { key: 'mare', hours: 2, label: 'Festival de hortifrúti', lines: ['Feira fresca', 'toda terça', 'e quinta.'], caption: 'Terça e quinta tem Festival de Hortifrúti aqui no Maré Alta! Frutas, legumes e verduras chegando direto do produtor, com preço lá embaixo. Vem cedo que acaba rápido. 🥬🍅' },
    { key: 'moqueca', hours: 5, label: 'Prato do fim de semana', lines: ['Moqueca', 'capixaba', 'para 2 pessoas.'], caption: 'Moqueca é capixaba, o resto é peixada! 😄 Neste fim de semana, moqueca de badejo para duas pessoas com arroz, pirão e banana da terra. Reserve sua mesa pelo WhatsApp.' },
    { key: 'pao', hours: 9, label: 'Saiu do forno', lines: ['Pão quentinho', 'de hora', 'em hora.'], caption: 'Fornada nova às 6h, 9h, 15h e 18h. E hoje tem bolo de fubá com goiabada saindo agora. Quem resiste? ☕' },
    { key: 'pet', hours: 20, label: 'Banho e tosa', lines: ['Seu pet', 'cheiroso', 'e feliz.'], caption: 'Agenda aberta para banho e tosa nesta semana. Buscamos e entregamos o seu pet em toda a Grande São Pedro. Chama no WhatsApp para marcar!' },
    { key: 'peixe', hours: 28, label: 'Chegou hoje', lines: ['Peixe fresco', 'direto', 'do barco.'], caption: 'Chegou badejo, peroá e camarão VG fresquinho. Limpamos e cortamos na hora, do jeito que você pedir.' },
    { key: 'salao', hours: 34, label: 'Novidade', lines: ['Dia da', 'beleza', 'completo.'], caption: 'Pacote Dia da Beleza: escova + manicure + design de sobrancelha com preço especial de segunda a quarta. Vagas limitadas, marque pelo WhatsApp. 💅' },
    { key: 'farmacia', hours: 50, label: 'Saúde em dia', lines: ['Aferição', 'de pressão', 'gratuita.'], caption: 'Toda quarta-feira, das 8h às 12h, aferição de pressão e teste de glicemia gratuitos aqui na Vida Nova. Cuide de você!' },
    { key: 'lanche', hours: 60, label: 'Combo da semana', lines: ['Hambúrguer', 'artesanal', '+ batata.'], caption: 'Combo da semana: hambúrguer artesanal 150g + batata + refri. Peça pelo WhatsApp e receba quentinho em casa. 🍔' },
    { key: 'vizinho', hours: 70, label: 'Aviso aos vizinhos', lines: ['Agora abrimos', 'aos domingos', 'até 13h.'], caption: 'Novidade no Bom Vizinho: agora abrimos também aos domingos, das 7h às 13h. Precisou, é só chegar!' },
    { key: 'mare', hours: 96, label: 'Açougue', lines: ['Churrasco', 'garantido', 'no sábado.'], caption: 'Sexta e sábado tem promoção no açougue: picanha, linguiça toscana e coxinha da asa. Confira os preços na aba Ofertas do aplicativo.' }
];

const postIds = [];
POSTS.forEach((post, index) => {
    const business = ids[post.key];
    const image = cardImage(`demo-post-${index + 1}.svg`, business.category, {
        label: post.label,
        lines: post.lines,
        footer: business.name,
        number: String(index + 1).padStart(2, '0')
    });
    const result = insertPost.run(business.id, post.caption, JSON.stringify([image]), addDays(nowISO(), -post.hours / 24));
    postIds.push(Number(result.lastInsertRowid));
});
// O id define a ordem do feed, então as publicações entram da mais antiga para a mais nova.
db.prepare('UPDATE posts SET id = -id').run();
[...postIds].reverse().forEach((oldId, index) => {
    db.prepare('UPDATE posts SET id = ? WHERE id = ?').run(index + 1, -oldId);
});
const orderedPosts = db.prepare('SELECT id FROM posts ORDER BY id DESC').all().map((row) => row.id);

const insertLike = db.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)');
const insertComment = db.prepare('INSERT INTO comments (post_id, user_id, text, created_at) VALUES (?, ?, ?, ?)');
orderedPosts.forEach((postId, index) => {
    residents.slice(0, (index % 4) + 1).forEach((resident) => insertLike.run(postId, resident, nowISO()));
});
insertComment.run(orderedPosts[0], residents[2], 'Amo essa feira! A alface de vocês é a melhor.', addDays(nowISO(), -0.05));
insertComment.run(orderedPosts[1], residents[1], 'Vou reservar para domingo. Tem para viagem?', addDays(nowISO(), -0.15));
insertComment.run(orderedPosts[1], residents[3], 'Melhor moqueca da região, recomendo!', addDays(nowISO(), -0.1));
insertComment.run(orderedPosts[2], residents[0], 'O bolo de fubá é maravilhoso 😍', addDays(nowISO(), -0.3));

// ---- ofertas do dia (os dois mercados têm produtos em comum para o comparador de preços) ----

const insertOffer = db.prepare(`
    INSERT INTO offers (business_id, product, search_text, category, unit, price_cents, old_price_cents, valid_from, valid_until, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const today = todayBR();
const OFFERS = {
    mare: [
        ['Arroz Tipo 1 5kg', 'mercearia', 'pct', 2490, 2990], ['Feijão Carioca 1kg', 'mercearia', 'pct', 749, 899],
        ['Óleo de Soja 900ml', 'mercearia', 'un', 699, 849], ['Café Torrado 500g', 'mercearia', 'pct', 1790, 2190],
        ['Leite Integral 1L', 'padaria', 'un', 499, 599], ['Banana Prata', 'hortifruti', 'kg', 449, 599],
        ['Tomate', 'hortifruti', 'kg', 599, 899], ['Coxa e Sobrecoxa de Frango', 'acougue', 'kg', 999, 1299],
        ['Sabão em Pó 1,6kg', 'limpeza', 'cx', 1890, 2390], ['Papel Higiênico 12 rolos', 'higiene', 'pct', 1690, null]
    ],
    vizinho: [
        ['Arroz Tipo 1 5kg', 'mercearia', 'pct', 2390, 2890], ['Feijão Carioca 1kg', 'mercearia', 'pct', 799, null],
        ['Óleo de Soja 900ml', 'mercearia', 'un', 679, 799], ['Café Torrado 500g', 'mercearia', 'pct', 1850, null],
        ['Leite Integral 1L', 'padaria', 'un', 479, 569], ['Tomate', 'hortifruti', 'kg', 649, null],
        ['Refrigerante 2L', 'bebidas', 'un', 799, 999], ['Detergente 500ml', 'limpeza', 'un', 229, 299]
    ]
};
for(const [key, list] of Object.entries(OFFERS)){
    for(const [product, category, unit, price, oldPrice] of list){
        insertOffer.run(ids[key].id, product, normalize(product), category, unit, price, oldPrice, today, today, nowISO());
    }
}

// ---- anúncios no ar, cupons, avaliações, seguidores ----

const insertAd = db.prepare(`
    INSERT INTO ads (business_id, title, text, image_url, cta, package_id, days, status, starts_at, ends_at, impressions, clicks, created_at)
    VALUES (?, ?, ?, ?, ?, 'ad7', 7, 'active', ?, ?, ?, ?, ?)
`);
insertAd.run(ids.pet.id, 'Banho e tosa com 20% de desconto', 'Só nesta semana. Buscamos e levamos o seu pet.',
    cardImage('demo-ad-1.svg', 'pet', { label: 'Patrocinado', lines: ['Banho e tosa', 'com 20%', 'de desconto.'], footer: 'Pet Shop Patinhas', number: '%' }),
    'whatsapp', addDays(nowISO(), -2), addDays(nowISO(), 5), 318, 27, addDays(nowISO(), -2));
insertAd.run(ids.moqueca.id, 'Rodízio de frutos do mar na sexta', 'Reserve sua mesa e ganhe a sobremesa.',
    cardImage('demo-ad-2.svg', 'alimentacao', { label: 'Patrocinado', lines: ['Rodízio de', 'frutos do mar', 'toda sexta.'], footer: 'Restaurante Sabor da Moqueca', number: '★' }),
    'profile', addDays(nowISO(), -1), addDays(nowISO(), 6), 204, 19, addDays(nowISO(), -1));

const insertCoupon = db.prepare('INSERT INTO coupons (business_id, title, description, valid_until, max_claims, created_at) VALUES (?, ?, ?, ?, ?, ?)');
const couponIds = [
    insertCoupon.run(ids.pao.id, 'Café grátis na compra de 10 pães', 'Válido de segunda a sexta, um por cliente.', todayBR(20), 100, nowISO()).lastInsertRowid,
    insertCoupon.run(ids.salao.id, '15% de desconto na primeira visita', 'Para qualquer serviço. Apresente o código no caixa.', todayBR(30), 50, nowISO()).lastInsertRowid,
    insertCoupon.run(ids.lanche.id, 'Batata grande por conta da casa', 'Em pedidos acima de R$ 40,00.', todayBR(10), null, nowISO()).lastInsertRowid
];
db.prepare('INSERT INTO coupon_claims (coupon_id, user_id, code, created_at) VALUES (?, ?, ?, ?)').run(couponIds[0], residents[0], randomCode(), nowISO());

const insertReview = db.prepare('INSERT INTO reviews (business_id, user_id, rating, text, created_at) VALUES (?, ?, ?, ?, ?)');
insertReview.run(ids.moqueca.id, residents[0], 5, 'A melhor moqueca que já comi. Atendimento nota dez!', addDays(nowISO(), -6));
insertReview.run(ids.moqueca.id, residents[1], 4, 'Comida ótima, só demorou um pouco no domingo.', addDays(nowISO(), -3));
insertReview.run(ids.mare.id, residents[2], 5, 'Hortifrúti sempre fresco e entrega rápida.', addDays(nowISO(), -4));
insertReview.run(ids.pao.id, residents[3], 5, 'Pão quentinho o dia todo.', addDays(nowISO(), -2));
insertReview.run(ids.pet.id, residents[0], 4, 'Cuidaram muito bem da minha cachorra.', addDays(nowISO(), -8));

const insertFollow = db.prepare('INSERT OR IGNORE INTO follows (user_id, business_id, created_at) VALUES (?, ?, ?)');
for(const key of ['mare', 'pao', 'moqueca', 'pet']){
    residents.forEach((resident, index) => {
        if(index === 0 || (key.length + index) % 2 === 0){
            insertFollow.run(resident, ids[key].id, nowISO());
        }
    });
}

// ---- histórico de pagamentos (mensalidades dos últimos meses e os dois anúncios) ----

const insertPayment = db.prepare(`
    INSERT INTO payments (reference, business_id, user_id, kind, plan_id, days, description, amount_cents, method, provider, status, paid_at, applied, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pix', 'simulado', 'approved', ?, 1, ?)
`);
const PLAN_INFO = { comercio: ['Plano Comércio', 3990], supermercado: ['Plano Supermercado', 14990] };
let paymentCount = 0;
Object.values(ids).filter((business) => business.plan).forEach((business, order) => {
    const [planName, price] = PLAN_INFO[business.plan];
    for(let month = 0; month <= order % 4; month++){
        const when = addDays(nowISO(), -(2 + order + month * 30));
        insertPayment.run(`demo_${++paymentCount}`, business.id, business.ownerId, 'plan', business.plan, 30, `${planName} - ${business.name}`, price, when, when);
    }
});
for(const [key, daysAgo] of [['pet', 2], ['moqueca', 1]]){
    const when = addDays(nowISO(), -daysAgo);
    insertPayment.run(`demo_${++paymentCount}`, ids[key].id, ids[key].ownerId, 'ad', null, 7, `Anúncio 7 dias - ${ids[key].name}`, 2990, when, when);
}

// ---- stories no ar (24 horas) ----

const insertStory = db.prepare('INSERT INTO stories (business_id, image_url, caption, views, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)');
const STORIES = [
    { key: 'pao', hours: 1, label: 'Agora', lines: ['Saiu pão', 'quentinho!'], caption: 'Fornada das 15h saindo agora.' },
    { key: 'moqueca', hours: 3, label: 'Hoje', lines: ['Música', 'ao vivo', 'às 20h.'], caption: 'Reserve sua mesa pelo WhatsApp.' },
    { key: 'moqueca', hours: 2, label: 'Prato do dia', lines: ['Torta', 'capixaba.'], caption: 'Só enquanto durar!' },
    { key: 'mare', hours: 5, label: 'Só hoje', lines: ['Hortifrúti', 'com 20%', 'de desconto.'], caption: 'Veja todos os preços na aba Ofertas.' }
];
STORIES.forEach((story, index) => {
    const business = ids[story.key];
    const createdAt = addDays(nowISO(), -story.hours / 24);
    const image = storyImage(`demo-story-${index + 1}.svg`, business.category, { label: story.label, lines: story.lines, footer: business.name });
    insertStory.run(business.id, image, story.caption, 12 + index * 7, createdAt, addDays(createdAt, 1));
});

// ---- catálogo com pedido pelo WhatsApp ----

const insertProduct = db.prepare(`
    INSERT INTO products (business_id, name, description, section, price_cents, available, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)
`);
const PRODUCTS = {
    moqueca: [
        ['Moqueca capixaba de badejo', 'Para 2 pessoas, com arroz, pirão e banana da terra', 'Pratos', 12900],
        ['Torta capixaba', 'Fatia generosa', 'Pratos', 2800],
        ['Casquinha de siri', 'Unidade', 'Entradas', 1800],
        ['Bolinho de bacalhau', 'Porção com 8', 'Entradas', 3200],
        ['Suco natural', 'Laranja, abacaxi ou maracujá', 'Bebidas', 900]
    ],
    pao: [
        ['Pão francês', 'Quilo', 'Pães', 1690],
        ['Pão de queijo', 'Unidade', 'Pães', 350],
        ['Bolo de fubá com goiabada', 'Fatia', 'Doces', 600],
        ['Café coado', 'Copo', 'Bebidas', 400]
    ],
    lanche: [
        ['Hambúrguer artesanal', '150g, queijo, alface e tomate', 'Lanches', 2490],
        ['Pastel de carne', 'Unidade', 'Lanches', 900],
        ['Batata frita', 'Porção grande', 'Porções', 1400],
        ['Açaí 500ml', 'Com granola e banana', 'Sobremesas', 1800]
    ]
};
for(const [key, list] of Object.entries(PRODUCTS)){
    for(const [name, description, section, price] of list){
        insertProduct.run(ids[key].id, name, description, section, price, nowISO());
    }
}

// ---- pedidos pelo aplicativo (para o painel de vendas das lojas com catálogo) ----

const insertOrder = db.prepare(`
    INSERT INTO orders (code, business_id, user_id, customer_name, customer_phone, status, fulfillment, address, payment_method, note,
        subtotal_cents, delivery_fee_cents, total_cents, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertOrderItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, price_cents, quantity) VALUES (?, ?, ?, ?, ?)');
const CUSTOMERS = [[residents[0], 'Ana Paula'], [residents[1], 'Carlos Henrique'], [residents[2], 'Dona Marlene'], [residents[3], 'Jéssica Lima']];
let orderCount = 0;
for(const key of Object.keys(PRODUCTS)){
    const business = ids[key];
    const catalog = db.prepare('SELECT id, name, price_cents FROM products WHERE business_id = ? ORDER BY id').all(business.id);
    db.prepare('UPDATE businesses SET delivery_fee_cents = 500, pix_key = ? WHERE id = ?').run(`${key}@example.com`, business.id);
    // 14 pedidos concluídos espalhados pelos últimos dias e dois em aberto (um novo e um em preparo).
    for(let index = 0; index < 16; index++){
        const status = index === 15 ? 'new' : index === 14 ? 'accepted' : 'done';
        const hoursAgo = index >= 14 ? (index === 15 ? 0.2 : 0.6) : 6 + index * 23;
        const [userId, name] = CUSTOMERS[(index + key.length) % CUSTOMERS.length];
        const delivery = Boolean(business.delivery) && index % 2 === 0;
        const chosen = [catalog[index % catalog.length], catalog[(index + 2) % catalog.length]];
        const lines = chosen.map((product, position) => ({ ...product, quantity: 1 + ((index + position) % 2) }));
        const subtotal = lines.reduce((sum, line) => sum + line.price_cents * line.quantity, 0);
        const fee = delivery ? 500 : 0;
        const when = addDays(nowISO(), -hoursAgo / 24);
        const result = insertOrder.run(`DEMO${String(++orderCount).padStart(2, '0')}`, business.id, userId, name, '27990000001', status,
            delivery ? 'delivery' : 'pickup', delivery ? 'Rua de Exemplo, 45 (endereço fictício)' : null, ['pix', 'cash', 'card'][index % 3],
            index === 15 ? 'Sem cebola, por favor.' : '', subtotal, fee, subtotal + fee, when, when);
        for(const line of lines){
            insertOrderItem.run(result.lastInsertRowid, line.id, line.name, line.price_cents, line.quantity);
        }
    }
}

// ---- mural da comunidade ----

const insertNotice = db.prepare(`
    INSERT INTO notices (user_id, category, title, text, contact, bairro, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
const NOTICES = [
    [residents[1], 'evento', 'Festa da comunidade (exemplo)', 'Barracas, música ao vivo e muita comida boa na quadra do bairro. Leve a família! Toda a renda vai para a reforma da quadra.', null, 'Resistência', 3],
    [residents[2], 'achados', 'Encontrei um molho de chaves', 'Achei um molho de chaves com chaveiro azul perto do ponto de ônibus. Quem perdeu pode me chamar.', 'Falar com Marlene pelo aplicativo', 'Santo André', 8],
    [residents[3], 'emprego', 'Vaga para atendente de padaria (exemplo)', 'Padaria da região contrata atendente para o turno da manhã. Não precisa de experiência.', 'Deixar currículo no balcão', 'Ilha das Caieiras', 20],
    [residents[0], 'doacao', 'Doação de roupas de bebê', 'Tenho roupas de bebê de 0 a 6 meses em ótimo estado para doar. Quem precisar, é só combinar a retirada.', null, 'Ilha das Caieiras', 30],
    [admin, 'aviso', 'Bem-vindos ao mural da comunidade', 'Este espaço é gratuito para os moradores: avisos, eventos, vagas, achados e perdidos e doações. Publicações ofensivas ou enganosas serão removidas.', null, null, 48]
];
for(const [userId, category, title, text, contact, bairro, hoursAgo] of NOTICES){
    const createdAt = addDays(nowISO(), -hoursAgo / 24);
    insertNotice.run(userId, category, title, text, contact, bairro, createdAt, addDays(createdAt, 30));
}

// O aviso de boas-vindas da administração fica fixado no topo do mural, como aviso oficial.
db.prepare('UPDATE notices SET pinned = 1 WHERE user_id = ?').run(admin);

// ---- estatísticas dos últimos 30 dias (para o gráfico do painel do comerciante) ----

const insertStat = db.prepare('INSERT INTO business_stats (business_id, day, type, count) VALUES (?, ?, ?, ?)');
Object.values(ids).filter((business) => business.plan).forEach((business, order) => {
    for(let offset = -29; offset <= 0; offset++){
        const wave = 18 + Math.round(10 * Math.sin((offset + order * 3) / 3)) + (offset > -7 ? 8 : 0);
        insertStat.run(business.id, todayBR(offset), 'view', wave + order);
        insertStat.run(business.id, todayBR(offset), 'whatsapp', Math.max(1, Math.round(wave / 6)));
        insertStat.run(business.id, todayBR(offset), 'route', Math.max(0, Math.round(wave / 12)));
        if(PRODUCTS[business.key]){
            insertStat.run(business.id, todayBR(offset), 'order', Math.max(0, Math.round(wave / 9)));
        }
    }
});

console.log('Dados de exemplo criados (comércios, endereços e telefones são fictícios).');
console.log(`Senha de todas as contas de exemplo: ${PASSWORD}`);
console.log('  admin@example.com      administração');
console.log('  mercado@example.com    Supermercado Maré Alta (Plano Supermercado)');
console.log('  padaria@example.com    Padaria Pão da Ilha (Plano Comércio)');
console.log('  moda@example.com       Moda Praia & Cia (sem plano: veja o bloqueio de publicação)');
console.log('  morador@example.com    moradora');
