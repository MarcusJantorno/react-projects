import crypto from 'node:crypto';
import { config, LIMITS } from '../config.js';
import { db } from '../db.js';
import { extendSubscription, notify } from '../services.js';
import { nowISO, addDays } from '../util.js';
import * as mercadopago from './mercadopago.js';
import * as simulado from './simulado.js';
import * as manual from './manual.js';

export const gateway = { mercadopago, simulado, manual }[config.paymentProvider];

const PUBLIC_FIELDS = `id, business_id, kind, plan_id, ad_id, days, description, amount_cents, method, provider,
    status, pix_code, pix_qr, checkout_url, expires_at, paid_at, created_at`;

export function publicPayment(id){
    return db.prepare(`SELECT ${PUBLIC_FIELDS} FROM payments WHERE id = ?`).get(id);
}

// Cria a cobrança no gateway e guarda o registro como pendente.
// Uma cobrança Pix ainda válida para o mesmo item é reaproveitada, para não empilhar QR Codes.
export async function createCharge({ business, user, kind, plan, ad, pack, method }){
    const amountCents = kind === 'plan' ? plan.price_cents : pack.price_cents;
    const days = kind === 'plan' ? plan.days : pack.days;
    const description = kind === 'plan' ? `${plan.name} - ${business.name}` : `Anúncio ${pack.name} - ${business.name}`;
    const now = nowISO();

    const reusable = db.prepare(`
        SELECT id FROM payments
        WHERE business_id = ? AND kind = ? AND IFNULL(plan_id, '') = ? AND IFNULL(ad_id, 0) = ?
            AND method = ? AND provider = ? AND status = 'pending' AND amount_cents = ? AND days = ?
            AND (expires_at IS NULL OR expires_at > ?) AND created_at > ?
        ORDER BY id DESC LIMIT 1
    `).get(
        business.id, kind, plan ? plan.id : '', ad ? ad.id : 0,
        method, gateway.name, amountCents, days,
        addDays(now, 5 / 1440), addDays(now, -1)
    );
    if(reusable){
        return publicPayment(reusable.id);
    }

    const reference = `csp_${Date.now().toString(36)}_${crypto.randomBytes(8).toString('hex')}`;
    const payer = { email: user.email, name: user.name, document: business.document };
    const expiresAt = method === 'pix' ? addDays(now, LIMITS.pixMinutes / 1440) : null;
    const charge = method === 'pix'
        ? await gateway.createPix({ reference, amountCents, description, payer, expiresAt })
        : await gateway.createCheckout({ reference, amountCents, description, payer, returnPath: `/painel/${kind === 'plan' ? 'plano' : 'anuncios'}` });

    const result = db.prepare(`
        INSERT INTO payments (reference, business_id, user_id, kind, plan_id, ad_id, days, description, amount_cents,
            method, provider, provider_id, status, pix_code, pix_qr, checkout_url, expires_at, created_at)
        VALUES (@reference, @business_id, @user_id, @kind, @plan_id, @ad_id, @days, @description, @amount_cents,
            @method, @provider, @provider_id, 'pending', @pix_code, @pix_qr, @checkout_url, @expires_at, @created_at)
    `).run({
        reference,
        business_id: business.id,
        user_id: user.id,
        kind,
        plan_id: plan ? plan.id : null,
        ad_id: ad ? ad.id : null,
        days,
        description,
        amount_cents: amountCents,
        method,
        provider: gateway.name,
        provider_id: charge.providerId || null,
        pix_code: charge.pixCode || null,
        pix_qr: charge.pixQr || null,
        checkout_url: charge.checkoutUrl || null,
        expires_at: expiresAt,
        created_at: now
    });
    return publicPayment(result.lastInsertRowid);
}

// Entrega o que foi comprado. Roda dentro de uma transação e só tem efeito uma vez por pagamento,
// então pode ser chamada pelo webhook e pela consulta ao mesmo tempo sem liberar em dobro.
export const applyPayment = db.transaction((paymentId, providerId = null) => {
    const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
    if(!payment || payment.applied){
        return payment;
    }
    const now = nowISO();
    const business = db.prepare('SELECT id, name, owner_id FROM businesses WHERE id = ?').get(payment.business_id);

    if(payment.kind === 'plan'){
        const end = extendSubscription(payment.business_id, payment.plan_id, payment.days);
        notify(business.owner_id, {
            type: 'payment',
            title: 'Pagamento confirmado: seu plano está ativo',
            body: `${business.name} pode publicar até ${new Date(end).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
            link: '/painel'
        });
    }else if(payment.kind === 'ad' && payment.ad_id){
        db.prepare(`UPDATE ads SET status = 'active', starts_at = ?, ends_at = ? WHERE id = ?`)
            .run(now, addDays(now, payment.days), payment.ad_id);
        notify(business.owner_id, {
            type: 'payment',
            title: 'Pagamento confirmado: seu anúncio está no ar',
            body: `O anúncio de ${business.name} fica em destaque por ${payment.days} dias.`,
            link: '/painel/anuncios'
        });
    }

    db.prepare(`
        UPDATE payments SET status = 'approved', paid_at = ?, applied = 1, provider_id = COALESCE(?, provider_id) WHERE id = ?
    `).run(now, providerId, paymentId);
    return db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
});

// Aplica no nosso registro o que o gateway informou sobre o pagamento.
function settle(payment, remote){
    if(remote.status === 'approved'){
        // Só libera se o valor pago bate com o valor cobrado.
        if(remote.currency !== 'BRL' || remote.amountCents < payment.amount_cents){
            console.error(`[pagamentos] valor divergente na cobrança ${payment.reference}: esperado ${payment.amount_cents}, recebido ${remote.amountCents} ${remote.currency}`);
            return;
        }
        applyPayment(payment.id, remote.providerId);
        return;
    }
    if(remote.status === 'refunded'){
        db.prepare(`UPDATE payments SET status = 'refunded' WHERE id = ?`).run(payment.id);
        return;
    }
    if(!payment.applied && (remote.status === 'rejected' || remote.status === 'cancelled')){
        const expired = remote.status === 'cancelled' && payment.expires_at && payment.expires_at <= nowISO();
        db.prepare('UPDATE payments SET status = ?, provider_id = COALESCE(?, provider_id) WHERE id = ?')
            .run(expired ? 'expired' : remote.status, remote.providerId, payment.id);
    }
}

// Consulta ativa do status: é o que mantém tudo funcionando quando o webhook não chega (ex.: localhost).
export async function syncPayment(paymentId){
    const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
    if(!payment || payment.status !== 'pending'){
        return;
    }
    const remote = await gateway.findStatus(payment.reference);
    if(remote){
        settle(payment, remote);
    }
    const fresh = db.prepare('SELECT status, expires_at FROM payments WHERE id = ?').get(paymentId);
    if(fresh.status === 'pending' && fresh.expires_at && fresh.expires_at <= nowISO()){
        db.prepare(`UPDATE payments SET status = 'expired' WHERE id = ? AND status = 'pending'`).run(paymentId);
    }
}

// Notificação do Mercado Pago: nunca confiamos no corpo recebido, sempre buscamos o pagamento na API.
export async function handleWebhook(providerPaymentId){
    const remote = await gateway.getPayment(providerPaymentId);
    if(!remote || !remote.reference){
        return false;
    }
    const payment = db.prepare('SELECT * FROM payments WHERE reference = ?').get(remote.reference);
    if(!payment){
        return false;
    }
    settle(payment, remote);
    return true;
}
