// Integração com o Mercado Pago pela API REST (sem SDK), usando o fetch nativo do Node.
//   Pix ............ POST /v1/payments (payment_method_id = pix) -> QR Code e "copia e cola"
//   Cartão/boleto .. POST /checkout/preferences (Checkout Pro)   -> link de pagamento
//   Confirmação .... webhook + consulta por external_reference (funciona mesmo sem webhook)
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { HttpError, onlyDigits } from '../util.js';

export const name = 'mercadopago';

const API = 'https://api.mercadopago.com';

async function call(path, { method = 'GET', body, idempotencyKey } = {}){
    const headers = {
        Authorization: `Bearer ${config.mp.accessToken}`,
        'Content-Type': 'application/json'
    };
    if(idempotencyKey){
        headers['X-Idempotency-Key'] = idempotencyKey;
    }
    let response;
    try{
        response = await fetch(API + path, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(15000)
        });
    }catch(error){
        console.error('[mercadopago] falha de rede:', error.message);
        throw new HttpError(502, 'Não foi possível falar com o Mercado Pago agora. Tente de novo em instantes.', 'GATEWAY');
    }
    const data = await response.json().catch(() => ({}));
    if(!response.ok){
        console.error('[mercadopago]', method, path.split('?')[0], response.status, JSON.stringify(data).slice(0, 500));
        throw new HttpError(502, 'O Mercado Pago não aceitou a operação. Confira os dados e tente de novo.', 'GATEWAY');
    }
    return data;
}

function isHttps(){
    return config.publicUrl.startsWith('https://');
}

// O Mercado Pago só aceita endereço de notificação em https; em localhost a confirmação vem pela consulta.
function webhookUrl(){
    return isHttps() ? `${config.publicUrl}/api/webhooks/mercadopago` : undefined;
}

// Formato pedido pela API: 2026-01-31T18:30:00.000-03:00 (horário de Brasília, sem horário de verão).
export function toMpDate(iso){
    const shifted = new Date(new Date(iso).getTime() - 3 * 3600000);
    return shifted.toISOString().replace('Z', '-03:00');
}

function buildPayer(payer){
    const result = { email: payer.email };
    const [firstName, ...rest] = String(payer.name || '').trim().split(/\s+/);
    if(firstName){
        result.first_name = firstName;
    }
    if(rest.length){
        result.last_name = rest.join(' ');
    }
    const document = onlyDigits(payer.document);
    if(document.length === 11 || document.length === 14){
        result.identification = { type: document.length === 11 ? 'CPF' : 'CNPJ', number: document };
    }
    return result;
}

export function mapStatus(status){
    if(status === 'approved'){
        return 'approved';
    }
    if(status === 'rejected'){
        return 'rejected';
    }
    if(status === 'cancelled'){
        return 'cancelled';
    }
    if(status === 'refunded' || status === 'charged_back'){
        return 'refunded';
    }
    return 'pending';
}

function summarize(payment){
    return {
        providerId: String(payment.id),
        reference: payment.external_reference || null,
        status: mapStatus(payment.status),
        amountCents: Math.round(Number(payment.transaction_amount) * 100),
        currency: payment.currency_id
    };
}

export async function createPix({ reference, amountCents, description, payer, expiresAt }){
    const data = await call('/v1/payments', {
        method: 'POST',
        idempotencyKey: reference,
        body: {
            transaction_amount: amountCents / 100,
            description,
            payment_method_id: 'pix',
            external_reference: reference,
            date_of_expiration: toMpDate(expiresAt),
            notification_url: webhookUrl(),
            payer: buildPayer(payer)
        }
    });
    const transaction = (data.point_of_interaction && data.point_of_interaction.transaction_data) || {};
    if(!transaction.qr_code){
        console.error('[mercadopago] resposta do Pix sem qr_code:', JSON.stringify(data).slice(0, 500));
        throw new HttpError(502, 'O Mercado Pago não devolveu o código Pix. Tente de novo.', 'GATEWAY');
    }
    const pixQr = transaction.qr_code_base64
        ? `data:image/png;base64,${transaction.qr_code_base64}`
        : await QRCode.toDataURL(transaction.qr_code, { margin: 1, width: 320 });
    return { providerId: String(data.id), pixCode: transaction.qr_code, pixQr, expiresAt };
}

export async function createCheckout({ reference, amountCents, description, payer, returnPath }){
    const returnUrl = `${config.publicUrl}${returnPath}`;
    const body = {
        items: [{ id: reference, title: description, quantity: 1, unit_price: amountCents / 100, currency_id: 'BRL' }],
        external_reference: reference,
        payer: { email: payer.email },
        notification_url: webhookUrl()
    };
    // As URLs de retorno precisam ser https; em http o Mercado Pago descarta e o retorno automático falha.
    if(isHttps()){
        body.back_urls = { success: returnUrl, pending: returnUrl, failure: returnUrl };
        body.auto_return = 'approved';
    }
    const data = await call('/checkout/preferences', { method: 'POST', idempotencyKey: reference, body });
    if(!data.init_point){
        throw new HttpError(502, 'O Mercado Pago não devolveu o link de pagamento. Tente de novo.', 'GATEWAY');
    }
    return { providerId: String(data.id), checkoutUrl: data.init_point };
}

// Procura o pagamento pela nossa referência. Serve de plano B quando o webhook não chega.
export async function findStatus(reference){
    const query = new URLSearchParams({
        sort: 'date_created',
        criteria: 'desc',
        external_reference: reference,
        range: 'date_created',
        begin_date: 'NOW-30DAYS',
        end_date: 'NOW'
    });
    const data = await call(`/v1/payments/search?${query}`);
    const results = (data.results || []).filter((item) => item.external_reference === reference);
    if(!results.length){
        return null;
    }
    return summarize(results.find((item) => item.status === 'approved') || results[0]);
}

export async function getPayment(providerId){
    const data = await call(`/v1/payments/${encodeURIComponent(providerId)}`);
    return summarize(data);
}

// Confere o cabeçalho x-signature (ts=...,v1=...) com o segredo do webhook:
// HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;".
export function verifyWebhook({ signature, requestId, dataId }){
    const parts = {};
    for(const piece of String(signature || '').split(',')){
        const [key, value] = piece.split('=');
        if(key && value){
            parts[key.trim()] = value.trim();
        }
    }
    if(!parts.ts || !parts.v1){
        return false;
    }
    let manifest = '';
    if(dataId){
        manifest += `id:${String(dataId).toLowerCase()};`;
    }
    if(requestId){
        manifest += `request-id:${requestId};`;
    }
    manifest += `ts:${parts.ts};`;
    const expected = crypto.createHmac('sha256', config.mp.webhookSecret).update(manifest).digest('hex');
    const given = Buffer.from(parts.v1, 'utf8');
    const wanted = Buffer.from(expected, 'utf8');
    return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}
