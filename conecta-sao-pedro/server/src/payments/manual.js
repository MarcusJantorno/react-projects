// Pagamento combinado com a administração: o aplicativo está no ar, mas ainda sem gateway de pagamento.
// Nenhuma cobrança é criada pelo aplicativo; a administração libera o plano em Administração > Comércios.
import { fail } from '../util.js';

export const name = 'manual';

const MESSAGE = 'O pagamento pelo aplicativo ainda não está ativo. Fale com a administração para liberar seu plano ou anúncio.';

export async function createPix(){
    fail(503, MESSAGE);
}

export async function createCheckout(){
    fail(503, MESSAGE);
}

export async function findStatus(){
    return null;
}

export async function getPayment(){
    return null;
}

export function verifyWebhook(){
    return false;
}
