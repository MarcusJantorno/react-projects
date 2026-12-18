import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { db } from './db.js';
import { loadUser } from './auth.js';
import { HttpError } from './util.js';
import { router as hubRouter } from './routes/hub.js';
import { router as authRouter } from './routes/auth.js';
import { router as businessesRouter } from './routes/businesses.js';
import { router as postsRouter } from './routes/posts.js';
import { router as offersRouter } from './routes/offers.js';
import { router as adsRouter } from './routes/ads.js';
import { router as couponsRouter } from './routes/coupons.js';
import { router as communityRouter } from './routes/community.js';
import { router as billingRouter, webhookRouter } from './routes/billing.js';
import { router as adminRouter } from './routes/admin.js';
import { router as importRouter } from './routes/import.js';
import { router as uploadsRouter } from './routes/uploads.js';
import { router as storiesRouter } from './routes/stories.js';
import { router as productsRouter } from './routes/products.js';
import { router as ordersRouter } from './routes/orders.js';

export function createApp(){
    const app = express();

    app.set('trust proxy', config.trustProxy);
    app.disable('x-powered-by');

    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                'default-src': ["'self'"],
                'script-src': ["'self'"],
                'style-src': ["'self'", "'unsafe-inline'"],
                'img-src': ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'],
                'font-src': ["'self'", 'data:'],
                'connect-src': ["'self'"],
                'worker-src': ["'self'"],
                'manifest-src': ["'self'"],
                'object-src': ["'none'"],
                'frame-ancestors': ["'none'"],
                // Só força https quando o endereço público é https; em http (rede local) isso quebraria o carregamento.
                'upgrade-insecure-requests': config.publicUrl.startsWith('https://') ? [] : null
            }
        }
    }));
    // Endereços de atalho: painel.seudominio leva ao painel da loja e admin.seudominio, à administração.
    // O aplicativo vive em um endereço só (PUBLIC_URL), assim o login e a instalação valem para tudo.
    const shortcuts = new Map([[config.panelHost, '/painel'], [config.adminHost, '/admin']].filter(([host]) => host));
    if(shortcuts.size){
        app.use((req, res, next) => {
            const target = shortcuts.get(req.hostname);
            if(!target || req.path === '/api/health'){
                return next();
            }
            res.redirect(302, `${config.publicUrl}${target}`);
        });
    }

    // Usado pela hospedagem para saber se o servidor está de pé e com o banco respondendo.
    app.get('/api/health', (req, res) => {
        db.prepare('SELECT 1').get();
        res.json({ ok: true });
    });

    app.use(express.json({ limit: '300kb' }));

    // Freio geral contra enxurrada de curtidas, comentários e cadastros vindos do mesmo endereço.
    app.use('/api', rateLimit({
        windowMs: 5 * 60 * 1000,
        limit: 300,
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => req.method === 'GET' || req.path.startsWith('/webhooks/') || process.env.NODE_ENV === 'test',
        message: { error: 'Muitas ações em pouco tempo. Aguarde alguns minutos.' }
    }));

    app.use('/api', loadUser);
    app.use('/api', hubRouter);
    app.use('/api/auth', authRouter);
    app.use('/api/businesses', businessesRouter);
    app.use('/api/offers', offersRouter);
    app.use('/api/ads', adsRouter);
    app.use('/api/coupons', couponsRouter);
    app.use('/api/billing', billingRouter);
    app.use('/api/webhooks', webhookRouter);
    app.use('/api/admin/import', importRouter);
    app.use('/api/admin', adminRouter);
    app.use('/api/uploads', uploadsRouter);
    app.use('/api/stories', storiesRouter);
    app.use('/api/products', productsRouter);
    app.use('/api/orders', ordersRouter);
    app.use('/api', postsRouter);
    app.use('/api', communityRouter);
    app.use('/api', (req, res) => {
        res.status(404).json({ error: 'Rota não encontrada.' });
    });

    // Imagens enviadas: nomes aleatórios, cache longo e sem permissão para rodar script se abertas direto.
    app.use('/uploads', express.static(config.uploadsDir, {
        index: false,
        maxAge: '30d',
        setHeaders(res){
            res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
        }
    }));
    app.use('/uploads', (req, res) => {
        res.status(404).end();
    });

    // Em produção o mesmo servidor entrega o aplicativo web já compilado (npm run build).
    const indexFile = path.join(config.webDist, 'index.html');
    if(fs.existsSync(indexFile)){
        app.use(express.static(config.webDist, {
            index: false,
            setHeaders(res, filePath){
                // Arquivos em /assets têm hash no nome e podem ficar em cache para sempre; o resto é sempre revalidado.
                const hashed = filePath.includes(`${path.sep}assets${path.sep}`);
                res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
            }
        }));
        app.use((req, res, next) => {
            if(req.method !== 'GET' || path.extname(req.path)){
                return next();
            }
            res.setHeader('Cache-Control', 'no-cache');
            res.sendFile(indexFile);
        });
    }

    app.use((req, res) => {
        res.status(404).json({ error: 'Não encontrado.' });
    });

    // eslint-disable-next-line no-unused-vars
    app.use((error, req, res, next) => {
        if(error instanceof HttpError){
            return res.status(error.status).json({ error: error.message, code: error.code });
        }
        if(error instanceof multer.MulterError){
            const message = error.code === 'LIMIT_FILE_SIZE' ? 'A imagem é grande demais (máximo de 6 MB).' : 'Não foi possível receber a imagem.';
            return res.status(400).json({ error: message });
        }
        if(error.type === 'entity.parse.failed' || error.type === 'entity.too.large'){
            return res.status(400).json({ error: 'Não foi possível ler os dados enviados.' });
        }
        console.error(error);
        res.status(500).json({ error: 'Algo deu errado por aqui. Tente de novo em instantes.' });
    });

    return app;
}
