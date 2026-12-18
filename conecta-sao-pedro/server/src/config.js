import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isProduction = process.env.NODE_ENV === 'production';
const devSecret = 'dev-secret-troque-em-producao';

// simulado: nenhum valor é cobrado e a tela tem um botão que aprova o pagamento (desenvolvimento e demonstração).
// mercadopago: Pix e cartão de verdade.
// manual: sem cobrança pelo aplicativo; a administração libera os planos à mão.
function pickProvider(){
    const asked = (process.env.PAYMENT_PROVIDER || '').toLowerCase();
    if(['simulado', 'mercadopago', 'manual'].includes(asked)){
        return asked;
    }
    if(process.env.MP_ACCESS_TOKEN){
        return 'mercadopago';
    }
    // No ar sem credenciais do gateway, o padrão seguro é não cobrar nem simular nada.
    return isProduction ? 'manual' : 'simulado';
}

function hostName(value){
    return (value || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
}

export const config = {
    isProduction,
    port: Number(process.env.PORT || 3333),
    // Quantos proxies existem na frente do servidor (Nginx, Render, Railway...). É o que dá o IP real ao limitador.
    trustProxy: process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) || false : (isProduction ? 1 : false),
    jwtSecret: process.env.JWT_SECRET || devSecret,
    dbPath: process.env.DB_PATH || path.join(root, 'data', 'conecta.db'),
    uploadsDir: process.env.UPLOADS_DIR || path.join(root, 'uploads'),
    webDist: path.resolve(root, '..', 'web', 'dist'),
    // Endereço público do aplicativo (usado nos retornos do pagamento e no webhook).
    publicUrl: (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, ''),
    paymentProvider: pickProvider(),
    mp: {
        accessToken: process.env.MP_ACCESS_TOKEN || '',
        webhookSecret: process.env.MP_WEBHOOK_SECRET || ''
    },
    admin: {
        email: process.env.ADMIN_EMAIL || '',
        password: process.env.ADMIN_PASSWORD || ''
    },
    // Endereços de atalho opcionais: quem abre painel.seudominio cai no painel da loja; admin.seudominio, na administração.
    panelHost: hostName(process.env.PANEL_HOST),
    adminHost: hostName(process.env.ADMIN_HOST),
    // Na primeira subida, com o banco vazio, já traz os comércios reais da região.
    importOnFirstStart: process.env.IMPORT_ON_FIRST_START === 'true'
};

// Trava de segurança: em produção não dá para subir com o segredo padrão nem com o Mercado Pago pela metade.
export function assertSafeConfig(){
    if(!isProduction){
        return;
    }
    if(config.jwtSecret === devSecret || config.jwtSecret.length < 24){
        throw new Error('Defina JWT_SECRET (24+ caracteres) antes de rodar em produção.');
    }
    if(config.paymentProvider === 'mercadopago' && !config.mp.accessToken){
        throw new Error('PAYMENT_PROVIDER=mercadopago exige MP_ACCESS_TOKEN.');
    }
    if(!process.env.PUBLIC_URL || !/^https?:\/\/[^/\s]+$/.test(config.publicUrl)){
        throw new Error('Defina PUBLIC_URL com o endereço público do aplicativo, por exemplo https://app.seudominio.com.br.');
    }
}

export const APP = {
    name: 'Conecta São Pedro',
    tagline: 'O comércio e as notícias da Grande São Pedro em um só lugar',
    region: 'Grande São Pedro',
    city: 'Vitória - ES',
    // Centro e limites da Região Administrativa VII (fonte: OpenStreetMap).
    map: {
        center: [-20.2775, -40.3290],
        zoom: 15,
        bounds: [[-20.2960, -40.3480], [-20.2600, -40.3090]]
    }
};

export const BAIRROS = [
    { name: 'Comdusa', lat: -20.2867, lng: -40.3344 },
    { name: 'Conquista', lat: -20.2752, lng: -40.3233 },
    { name: 'Ilha das Caieiras', lat: -20.2780, lng: -40.3355 },
    { name: 'Nova Palestina', lat: -20.2721, lng: -40.3269 },
    { name: 'Redenção', lat: -20.2788, lng: -40.3283 },
    { name: 'Resistência', lat: -20.2710, lng: -40.3187 },
    { name: 'Santo André', lat: -20.2789, lng: -40.3326 },
    { name: 'Santos Reis', lat: -20.2834, lng: -40.3340 },
    { name: 'São José', lat: -20.2828, lng: -40.3310 },
    { name: 'São Pedro', lat: -20.2820, lng: -40.3369 }
];

export const CATEGORIES = [
    { id: 'supermercado', name: 'Supermercados e açougues' },
    { id: 'alimentacao', name: 'Restaurantes e lanches' },
    { id: 'padaria', name: 'Padarias' },
    { id: 'peixaria', name: 'Peixarias e mariscos' },
    { id: 'bar', name: 'Bares e distribuidoras' },
    { id: 'farmacia', name: 'Farmácias' },
    { id: 'saude', name: 'Saúde' },
    { id: 'beleza', name: 'Beleza e estética' },
    { id: 'moda', name: 'Moda e acessórios' },
    { id: 'construcao', name: 'Material de construção' },
    { id: 'casa', name: 'Casa e móveis' },
    { id: 'automotivo', name: 'Oficinas e autopeças' },
    { id: 'tecnologia', name: 'Celulares e informática' },
    { id: 'pet', name: 'Pet shops' },
    { id: 'educacao', name: 'Educação e cursos' },
    { id: 'esporte', name: 'Academias e esporte' },
    { id: 'servicos', name: 'Serviços' },
    { id: 'outros', name: 'Outros' }
];

export const OFFER_CATEGORIES = [
    { id: 'hortifruti', name: 'Hortifrúti' },
    { id: 'acougue', name: 'Açougue e peixes' },
    { id: 'mercearia', name: 'Mercearia' },
    { id: 'padaria', name: 'Padaria e frios' },
    { id: 'bebidas', name: 'Bebidas' },
    { id: 'limpeza', name: 'Limpeza' },
    { id: 'higiene', name: 'Higiene e beleza' },
    { id: 'outros', name: 'Outros' }
];

export const OFFER_UNITS = ['un', 'kg', 'g', 'L', 'ml', 'pct', 'cx', 'dz'];

export const NOTICE_CATEGORIES = [
    { id: 'aviso', name: 'Avisos' },
    { id: 'evento', name: 'Eventos' },
    { id: 'emprego', name: 'Vagas de emprego' },
    { id: 'achados', name: 'Achados e perdidos' },
    { id: 'doacao', name: 'Doações' },
    { id: 'servico', name: 'Serviços e bicos' }
];

// Valores iniciais. Depois de criados no banco, os preços são editados no painel do administrador.
export const DEFAULT_PLANS = [
    {
        id: 'comercio',
        name: 'Plano Comércio',
        description: 'Para lojas, serviços e pequenos negócios do bairro.',
        price_cents: 3990,
        days: 30,
        features: { posts: true, coupons: true, stats: true, offers: false },
        highlights: [
            'Publicações ilimitadas no feed',
            'Cupons de desconto para os moradores',
            'Selo de assinante no perfil e no mapa',
            'Estatísticas de visitas e cliques no WhatsApp'
        ],
        sort: 1
    },
    {
        id: 'supermercado',
        name: 'Plano Supermercado',
        description: 'Para supermercados, mercearias, açougues e hortifrútis.',
        price_cents: 14990,
        days: 30,
        features: { posts: true, coupons: true, stats: true, offers: true },
        highlights: [
            'Tudo do Plano Comércio',
            'Ofertas do dia: envie as promoções em lote',
            'Presença no comparador de preços',
            'Seguidores avisados quando as ofertas saem'
        ],
        sort: 2
    }
];

export const DEFAULT_AD_PACKAGES = [
    { id: 'ad3', name: '3 dias', days: 3, price_cents: 1490, sort: 1 },
    { id: 'ad7', name: '7 dias', days: 7, price_cents: 2990, sort: 2 },
    { id: 'ad15', name: '15 dias', days: 15, price_cents: 4990, sort: 3 },
    { id: 'ad30', name: '30 dias', days: 30, price_cents: 8990, sort: 4 }
];

export const DEFAULT_SETTINGS = {
    // Dias de teste grátis do Plano Comércio para um comércio recém-cadastrado (0 = desligado).
    trial_days: '0'
};

export const LIMITS = {
    postImages: 4,
    noticesPerDay: 3,
    offersPerBatch: 60,
    offerMaxDays: 7,
    noticeDays: 30,
    storyHours: 24,
    storiesPerBusiness: 10,
    productsPerBusiness: 150,
    // O Mercado Pago aceita expiração do Pix a partir de 30 minutos; 60 dá folga para diferença de relógio.
    pixMinutes: 60
};
