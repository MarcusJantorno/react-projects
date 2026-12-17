// Gateway de mentirinha para desenvolver e demonstrar o aplicativo sem credenciais.
// Nenhum valor é cobrado: o pagamento só é "aprovado" pelo botão de simulação da tela.
import QRCode from 'qrcode';

export const name = 'simulado';

export async function createPix({ reference, amountCents, expiresAt }){
    const pixCode = `PIX-DE-TESTE-NAO-PAGAR|${reference}|${(amountCents / 100).toFixed(2)}`;
    const pixQr = await QRCode.toDataURL(pixCode, { margin: 1, width: 320 });
    return { providerId: `sim_${reference}`, pixCode, pixQr, expiresAt };
}

export async function createCheckout({ reference }){
    return { providerId: `sim_${reference}`, checkoutUrl: null };
}

// Não existe um serviço externo para consultar: o status só muda pela simulação.
export async function findStatus(){
    return null;
}

export async function getPayment(){
    return null;
}

export function verifyWebhook(){
    return false;
}
