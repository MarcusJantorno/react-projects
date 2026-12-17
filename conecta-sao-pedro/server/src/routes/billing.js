import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config.js';
import { db, getPlan, listAdPackages } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { subscriptionOf } from '../services.js';
import { gateway, createCharge, applyPayment, syncPayment, handleWebhook, publicPayment } from '../payments/index.js';
import { oneOf, fail } from '../util.js';

export const router = Router();
export const webhookRouter = Router();

const checkoutLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: { error: 'Muitas cobranças geradas em pouco tempo. Aguarde alguns minutos.' }
});

function ownedPayment(req){
    const payment = db.prepare('SELECT id, business_id FROM payments WHERE id = ?').get(Number(req.params.id) || 0);
    if(!payment){
        fail(404, 'Pagamento não encontrado.');
    }
    ownedBusiness(req, payment.business_id);
    return payment;
}

// Situação do plano + histórico de pagamentos do comércio.
router.get('/summary', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const payments = db.prepare(`
        SELECT id, kind, plan_id, ad_id, description, amount_cents, method, provider, status, paid_at, created_at
        FROM payments WHERE business_id = ? ORDER BY id DESC LIMIT 30
    `).all(business.id);
    res.json({ subscription: subscriptionOf(business.id), payments, provider: gateway.name });
});

// Gera a cobrança de um plano (mensalidade) ou de um anúncio (pagamento por veiculação).
router.post('/checkout', requireAuth, checkoutLimiter, async (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    if(business.status !== 'active'){
        fail(403, 'Este comércio não está ativo no momento.');
    }
    const kind = oneOf(req.body.kind, 'Tipo de cobrança', ['plan', 'ad']);
    const method = oneOf(req.body.method, 'Forma de pagamento', ['pix', 'checkout']);
    let plan = null;
    let ad = null;
    let pack = null;
    if(kind === 'plan'){
        plan = getPlan(req.body.plan_id);
        if(!plan){
            fail(400, 'Escolha um plano.');
        }
    }else{
        ad = db.prepare('SELECT * FROM ads WHERE id = ? AND business_id = ?').get(Number(req.body.ad_id) || 0, business.id);
        if(!ad){
            fail(404, 'Anúncio não encontrado.');
        }
        if(ad.status !== 'awaiting_payment'){
            fail(409, 'Este anúncio já foi pago.');
        }
        pack = listAdPackages().find((item) => item.id === ad.package_id);
        if(!pack){
            fail(400, 'O período deste anúncio não está mais disponível. Crie o anúncio de novo.');
        }
    }
    const payment = await createCharge({ business, user: req.user, kind, plan, ad, pack, method });
    res.status(201).json({ payment, provider: gateway.name });
});

// A tela de pagamento consulta aqui a cada poucos segundos até o Pix cair.
router.get('/payments/:id', requireAuth, async (req, res) => {
    const payment = ownedPayment(req);
    await syncPayment(payment.id);
    res.json({ payment: publicPayment(payment.id), provider: gateway.name });
});

// Só existe no modo simulado: faz o papel do banco confirmando o Pix.
router.post('/payments/:id/simulate', requireAuth, (req, res) => {
    if(gateway.name !== 'simulado'){
        fail(404, 'Recurso indisponível.');
    }
    const payment = ownedPayment(req);
    const current = db.prepare('SELECT status FROM payments WHERE id = ?').get(payment.id);
    if(current.status !== 'pending'){
        fail(409, 'Esta cobrança não está mais pendente.');
    }
    applyPayment(payment.id);
    res.json({ payment: publicPayment(payment.id), provider: gateway.name });
});

// Webhook do Mercado Pago. Respondemos 200 depressa e conferimos o pagamento direto na API deles.
webhookRouter.post('/mercadopago', async (req, res) => {
    if(gateway.name !== 'mercadopago'){
        return res.status(404).json({ error: 'Webhook desativado.' });
    }
    const body = req.body || {};
    const type = req.query.type || req.query.topic || body.type;
    const dataId = req.query['data.id'] || (body.data && body.data.id) || req.query.id;
    if(config.mp.webhookSecret){
        const valid = gateway.verifyWebhook({
            signature: req.headers['x-signature'],
            requestId: req.headers['x-request-id'],
            dataId: req.query['data.id']
        });
        if(!valid){
            return res.status(401).json({ error: 'Assinatura inválida.' });
        }
    }
    if(type !== 'payment' || !dataId){
        return res.json({ ok: true, ignored: true });
    }
    try{
        await handleWebhook(String(dataId));
        res.json({ ok: true });
    }catch(error){
        // Devolver erro faz o Mercado Pago tentar de novo mais tarde.
        console.error('[webhook] falha ao processar pagamento', dataId, error.message);
        res.status(500).json({ error: 'Falha ao processar a notificação.' });
    }
});
