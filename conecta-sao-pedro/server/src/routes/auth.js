import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { BAIRROS } from '../config.js';
import { db } from '../db.js';
import { signToken, requireAuth } from '../auth.js';
import { subscriptionOf } from '../services.js';
import { text, imageUrl, oneOf, nowISO, fail } from '../util.js';

export const router = Router();

const bairroNames = BAIRROS.map((bairro) => bairro.name);

// Freia tentativas de adivinhar senha e criação de contas em massa.
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: { error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' }
});

function publicUser(user){
    return { id: user.id, name: user.name, email: user.email, role: user.role, bairro: user.bairro, avatar_url: user.avatar_url };
}

function session(userId){
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const businesses = db.prepare(`
        SELECT id, name, slug, category, logo_url, status FROM businesses WHERE owner_id = ? ORDER BY id
    `).all(userId).map((business) => ({
        ...business,
        subscription: subscriptionOf(business.id),
        new_orders: db.prepare(`SELECT COUNT(*) AS total FROM orders WHERE business_id = ? AND status = 'new'`).get(business.id).total
    }));
    const unread = db.prepare('SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND read = 0').get(userId).total;
    return { user: publicUser(user), businesses, unread };
}

router.post('/register', authLimiter, (req, res) => {
    const name = text(req.body.name, 'Nome', { min: 2, max: 80 });
    const email = text(req.body.email, 'E-mail', { max: 120 }).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const bairro = oneOf(req.body.bairro, 'Bairro', bairroNames, null);
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
        fail(400, 'Informe um e-mail válido.');
    }
    if(password.length < 8 || password.length > 72){
        fail(400, 'A senha precisa ter entre 8 e 72 caracteres.');
    }
    if(db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)){
        fail(409, 'Já existe uma conta com este e-mail. Tente entrar.');
    }
    const result = db.prepare(`
        INSERT INTO users (name, email, password_hash, bairro, created_at) VALUES (?, ?, ?, ?, ?)
    `).run(name, email, bcrypt.hashSync(password, 10), bairro, nowISO());
    const id = Number(result.lastInsertRowid);
    res.status(201).json({ token: signToken({ id }), ...session(id) });
});

router.post('/login', authLimiter, (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if(!user || !bcrypt.compareSync(password.slice(0, 72), user.password_hash)){
        fail(401, 'E-mail ou senha incorretos.');
    }
    if(user.blocked){
        fail(403, 'Esta conta foi bloqueada pela administração.');
    }
    res.json({ token: signToken(user), ...session(user.id) });
});

router.get('/me', requireAuth, (req, res) => {
    res.json(session(req.user.id));
});

router.put('/me', requireAuth, (req, res) => {
    const name = text(req.body.name, 'Nome', { min: 2, max: 80 });
    const bairro = oneOf(req.body.bairro, 'Bairro', bairroNames, null);
    const avatar = imageUrl(req.body.avatar_url, 'Foto');
    db.prepare('UPDATE users SET name = ?, bairro = ?, avatar_url = ? WHERE id = ?').run(name, bairro, avatar, req.user.id);
    res.json(session(req.user.id));
});

router.put('/password', requireAuth, authLimiter, (req, res) => {
    const current = typeof req.body.current === 'string' ? req.body.current : '';
    const next = typeof req.body.next === 'string' ? req.body.next : '';
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if(!bcrypt.compareSync(current.slice(0, 72), user.password_hash)){
        fail(400, 'A senha atual não confere.');
    }
    if(next.length < 8 || next.length > 72){
        fail(400, 'A nova senha precisa ter entre 8 e 72 caracteres.');
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(next, 10), req.user.id);
    res.json({ ok: true });
});
