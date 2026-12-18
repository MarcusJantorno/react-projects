import { db, getPlan } from './db.js';
import { nowISO, addDays, todayBR, slugify, fail } from './util.js';

// ---- assinaturas ----

export function subscriptionOf(businessId){
    const row = db.prepare('SELECT * FROM subscriptions WHERE business_id = ?').get(businessId);
    if(!row){
        return null;
    }
    const plan = getPlan(row.plan_id);
    const msLeft = new Date(row.current_period_end).getTime() - Date.now();
    return {
        plan_id: row.plan_id,
        plan_name: plan ? plan.name : row.plan_id,
        features: plan ? plan.features : {},
        started_at: row.started_at,
        current_period_end: row.current_period_end,
        is_trial: Boolean(row.is_trial),
        active: msLeft > 0,
        days_left: Math.max(0, Math.ceil(msLeft / 86400000))
    };
}

// Regra central do aplicativo: só publica quem está com o plano em dia.
export function requireFeature(business, feature){
    const subscription = subscriptionOf(business.id);
    if(!subscription || !subscription.active){
        fail(402, 'Este recurso é para assinantes. Assine um plano para continuar.', 'PLAN_REQUIRED');
    }
    if(!subscription.features[feature]){
        fail(402, 'Seu plano atual não inclui este recurso. Faça o upgrade para o Plano Supermercado.', 'PLAN_UPGRADE');
    }
    return subscription;
}

// Renovar o mesmo plano soma dias ao fim do período; trocar de plano recomeça a contagem a partir de hoje.
export function extendSubscription(businessId, planId, days, { trial = false } = {}){
    const now = nowISO();
    const current = db.prepare('SELECT * FROM subscriptions WHERE business_id = ?').get(businessId);
    const samePlanRunning = current && current.plan_id === planId && current.current_period_end > now;
    const end = addDays(samePlanRunning ? current.current_period_end : now, days);
    db.prepare(`
        INSERT INTO subscriptions (business_id, plan_id, started_at, current_period_end, is_trial, reminded_for)
        VALUES (@business_id, @plan_id, @now, @end, @trial, NULL)
        ON CONFLICT (business_id) DO UPDATE SET
            plan_id = excluded.plan_id,
            started_at = CASE WHEN @same = 1 THEN subscriptions.started_at ELSE excluded.started_at END,
            current_period_end = excluded.current_period_end,
            is_trial = excluded.is_trial,
            reminded_for = NULL
    `).run({ business_id: businessId, plan_id: planId, now, end, trial: trial ? 1 : 0, same: samePlanRunning ? 1 : 0 });
    return end;
}

// ---- notificações ----

const insertNotification = db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, link, created_at)
    VALUES (@user_id, @type, @title, @body, @link, @created_at)
`);

export function notify(userId, { type, title, body = '', link = null }){
    if(!userId){
        return;
    }
    insertNotification.run({ user_id: userId, type, title, body, link, created_at: nowISO() });
}

export function notifyFollowers(businessId, notification){
    const followers = db.prepare('SELECT user_id FROM follows WHERE business_id = ?').all(businessId);
    for(const follower of followers){
        notify(follower.user_id, notification);
    }
    return followers.length;
}

// Avisa o dono 5 dias antes do vencimento e no dia em que o plano vence (uma vez por período).
export function sendExpiryReminders(){
    const now = nowISO();
    const soon = addDays(now, 5);
    const rows = db.prepare(`
        SELECT s.*, b.owner_id, b.name AS business_name
        FROM subscriptions s
        JOIN businesses b ON b.id = s.business_id
        WHERE b.owner_id IS NOT NULL AND s.current_period_end <= ?
    `).all(soon);
    const mark = db.prepare('UPDATE subscriptions SET reminded_for = ? WHERE business_id = ?');
    let sent = 0;
    for(const row of rows){
        const expired = row.current_period_end <= now;
        const tag = `${expired ? 'expired' : 'soon'}:${row.current_period_end}`;
        if(row.reminded_for === tag){
            continue;
        }
        notify(row.owner_id, expired ? {
            type: 'plan',
            title: `O plano de ${row.business_name} venceu`,
            body: 'Renove para voltar a publicar no feed.',
            link: '/painel/plano'
        } : {
            type: 'plan',
            title: `O plano de ${row.business_name} vence em breve`,
            body: 'Renove pelo Pix em menos de um minuto e não fique fora do feed.',
            link: '/painel/plano'
        });
        mark.run(tag, row.business_id);
        sent++;
    }
    return sent;
}

// ---- estatísticas do comércio ----

const bumpStat = db.prepare(`
    INSERT INTO business_stats (business_id, day, type, count) VALUES (?, ?, ?, 1)
    ON CONFLICT (business_id, day, type) DO UPDATE SET count = count + 1
`);

export function track(businessId, type){
    bumpStat.run(businessId, todayBR(), type);
}

// ---- leitura de comércios ----

// Campos públicos do comércio + selo de assinante, nota e seguidores. O documento (CPF/CNPJ) nunca sai daqui.
// Endereço do perfil (/c/nome-do-comercio): nomes repetidos ganham um número no fim.
export function uniqueSlug(name){
    const base = slugify(name);
    let slug = base;
    let suffix = 2;
    while(db.prepare('SELECT 1 FROM businesses WHERE slug = ?').get(slug)){
        slug = `${base}-${suffix++}`;
    }
    return slug;
}

export const BUSINESS_SELECT = `
    SELECT b.id, b.owner_id, b.name, b.slug, b.category, b.description, b.whatsapp, b.phone, b.instagram,
        b.address, b.bairro, b.lat, b.lng, b.logo_url, b.cover_url, b.hours, b.delivery, b.status, b.verified, b.created_at,
        b.orders_enabled, b.delivery_fee_cents, b.website, b.source,
        (SELECT s.plan_id FROM subscriptions s WHERE s.business_id = b.id AND s.current_period_end > @now) AS active_plan,
        (SELECT ROUND(AVG(r.rating), 1) FROM reviews r WHERE r.business_id = b.id) AS rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.business_id = b.id) AS reviews_count,
        (SELECT COUNT(*) FROM follows f WHERE f.business_id = b.id) AS followers
    FROM businesses b
`;

export function presentBusiness(row){
    const { owner_id: ownerId, hours, ...rest } = row;
    return {
        ...rest,
        hours: hours ? JSON.parse(hours) : null,
        delivery: Boolean(row.delivery),
        // Só recebe pedido pelo aplicativo quem deixou ligado e está com o plano em dia.
        orders_enabled: Boolean(row.orders_enabled && row.active_plan),
        verified: Boolean(row.verified),
        subscriber: Boolean(row.active_plan),
        claimed: Boolean(ownerId)
    };
}
