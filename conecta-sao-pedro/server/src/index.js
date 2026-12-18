import bcrypt from 'bcryptjs';
import { config, assertSafeConfig, APP } from './config.js';
import { db } from './db.js';
import { createApp } from './app.js';
import { sendExpiryReminders } from './services.js';
import { importIfEmpty } from './importer/index.js';
import { nowISO } from './util.js';

assertSafeConfig();

// Cria (ou promove) a conta de administrador informada em ADMIN_EMAIL / ADMIN_PASSWORD.
function ensureAdmin(){
    const { email, password } = config.admin;
    if(!email){
        return;
    }
    const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
    if(existing){
        if(existing.role !== 'admin'){
            db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).run(existing.id);
            console.log(`[admin] ${email} agora é administrador.`);
        }
        return;
    }
    if(password.length < 8){
        console.warn('[admin] ADMIN_PASSWORD precisa ter pelo menos 8 caracteres; conta de administrador não criada.');
        return;
    }
    db.prepare(`INSERT INTO users (name, email, password_hash, role, created_at) VALUES ('Administração', ?, ?, 'admin', ?)`)
        .run(email, bcrypt.hashSync(password, 10), nowISO());
    console.log(`[admin] conta de administrador criada para ${email}.`);
}

ensureAdmin();

if(config.importOnFirstStart){
    const report = importIfEmpty();
    if(report){
        console.log(`[importação] ${report.created} comércios reais da região cadastrados na primeira subida.`);
    }
}

const PAYMENT_MODES = {
    mercadopago: 'Mercado Pago',
    simulado: 'modo simulado (nenhum valor é cobrado)',
    manual: 'sem cobrança pelo aplicativo (a administração libera os planos)'
};

const app = createApp();
app.listen(config.port, () => {
    console.log(`${APP.name} - API em http://localhost:${config.port}`);
    console.log(`Endereço público: ${config.publicUrl}`);
    console.log(`Pagamentos: ${PAYMENT_MODES[config.paymentProvider]}`);
});

// De hora em hora: avisa quem está com o plano para vencer ou vencido.
function hourly(){
    try{
        sendExpiryReminders();
    }catch(error){
        console.error('[rotina] falha ao enviar lembretes de vencimento:', error.message);
    }
}
hourly();
setInterval(hourly, 3600000).unref();
