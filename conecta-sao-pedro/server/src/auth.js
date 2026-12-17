import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { db } from './db.js';
import { fail } from './util.js';

export function signToken(user){
    return jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '30d' });
}

// Preenche req.user quando há um token válido; quem decide se o login é obrigatório é cada rota.
export function loadUser(req, res, next){
    const header = req.headers.authorization || '';
    if(header.startsWith('Bearer ')){
        try{
            const payload = jwt.verify(header.slice(7), config.jwtSecret);
            req.user = db.prepare('SELECT id, name, email, role, bairro, avatar_url, created_at FROM users WHERE id = ? AND blocked = 0').get(payload.sub) || null;
        }catch{
            req.user = null;
        }
    }
    next();
}

export function requireAuth(req, res, next){
    if(!req.user){
        fail(401, 'Entre na sua conta para continuar.', 'LOGIN');
    }
    next();
}

export function requireAdmin(req, res, next){
    if(!req.user){
        fail(401, 'Entre na sua conta para continuar.', 'LOGIN');
    }
    if(req.user.role !== 'admin'){
        fail(403, 'Área restrita à administração.');
    }
    next();
}

// Devolve o comércio se o usuário for o dono (ou admin); caso contrário, interrompe a requisição.
export function ownedBusiness(req, businessId){
    const business = db.prepare('SELECT * FROM businesses WHERE id = ?').get(Number(businessId) || 0);
    if(!business){
        fail(404, 'Comércio não encontrado.');
    }
    if(business.owner_id !== req.user.id && req.user.role !== 'admin'){
        fail(403, 'Você não administra este comércio.');
    }
    return business;
}
