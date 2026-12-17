import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Cada arquivo de teste roda em um processo próprio, com banco em memória e pasta de uploads descartável.
export function setupEnv(extra = {}){
    process.env.NODE_ENV = 'test';
    process.env.DB_PATH = ':memory:';
    process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'conecta-uploads-'));
    process.env.JWT_SECRET = 'segredo-de-teste-com-mais-de-24-caracteres';
    process.env.PUBLIC_URL = 'https://conecta.example';
    Object.assign(process.env, extra);
}

export async function startServer(){
    const { createApp } = await import('../src/app.js');
    const { db } = await import('../src/db.js');
    const server = createApp().listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    // Chamada à API: devolve { status, body }.
    async function api(method, url, { token, body, headers } = {}){
        const response = await realFetch(base + url, {
            method,
            headers: {
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...headers
            },
            body: body ? JSON.stringify(body) : undefined
        });
        const text = await response.text();
        let parsed = null;
        try{
            parsed = JSON.parse(text);
        }catch{
            parsed = text;
        }
        return { status: response.status, body: parsed };
    }

    let counter = 0;
    async function newUser(name = 'Pessoa Teste'){
        counter++;
        const result = await api('POST', '/api/auth/register', {
            body: { name, email: `pessoa${counter}@example.com`, password: 'senha-segura-1', bairro: 'São Pedro' }
        });
        return { token: result.body.token, ...result.body.user };
    }

    async function newBusiness(token, overrides = {}){
        const result = await api('POST', '/api/businesses', {
            token,
            body: {
                name: 'Mercearia Teste',
                category: 'supermercado',
                bairro: 'São Pedro',
                description: 'Comércio criado pelos testes.',
                whatsapp: '27999990000',
                lat: -20.282,
                lng: -40.3369,
                ...overrides
            }
        });
        return result.body.business;
    }

    // Assina um plano pagando pelo Pix simulado.
    async function subscribe(token, businessId, planId){
        const checkout = await api('POST', '/api/billing/checkout', {
            token,
            body: { business_id: businessId, kind: 'plan', plan_id: planId, method: 'pix' }
        });
        return api('POST', `/api/billing/payments/${checkout.body.payment.id}/simulate`, { token });
    }

    return { api, base, db, server, newUser, newBusiness, subscribe };
}

// Guardado antes de qualquer teste trocar o fetch global para imitar o Mercado Pago.
export const realFetch = globalThis.fetch;
