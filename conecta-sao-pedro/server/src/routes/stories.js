import { Router } from 'express';
import { LIMITS } from '../config.js';
import { db } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { requireFeature } from '../services.js';
import { text, imageUrl, nowISO, addDays, fail } from '../util.js';

export const router = Router();

// Stories: uma foto com legenda curta que some sozinha depois de 24 horas.
// Devolve os stories no ar agrupados por comércio, do que publicou por último para o mais antigo.
router.get('/', (req, res) => {
    const rows = db.prepare(`
        SELECT s.id, s.image_url, s.caption, s.created_at, s.expires_at,
            b.id AS business_id, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo,
            b.whatsapp AS business_whatsapp
        FROM stories s
        JOIN businesses b ON b.id = s.business_id
        WHERE s.expires_at > ? AND b.status = 'active'
        ORDER BY s.id
    `).all(nowISO());
    const groups = new Map();
    for(const row of rows){
        if(!groups.has(row.business_id)){
            groups.set(row.business_id, {
                business: { id: row.business_id, name: row.business_name, slug: row.business_slug, logo_url: row.business_logo, whatsapp: row.business_whatsapp },
                latest: row.created_at,
                stories: []
            });
        }
        const group = groups.get(row.business_id);
        group.latest = row.created_at;
        group.stories.push({ id: row.id, image_url: row.image_url, caption: row.caption, created_at: row.created_at });
    }
    const list = [...groups.values()].sort((a, b) => (a.latest < b.latest ? 1 : -1)).map(({ latest, ...group }) => group);
    res.json({ groups: list });
});

router.get('/mine', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const stories = db.prepare(`
        SELECT id, image_url, caption, views, created_at, expires_at FROM stories
        WHERE business_id = ? AND expires_at > ? ORDER BY id DESC
    `).all(business.id, nowISO());
    res.json({ stories, limit: LIMITS.storiesPerBusiness });
});

router.post('/', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    if(business.status !== 'active'){
        fail(403, 'Este comércio não está ativo no momento.');
    }
    requireFeature(business, 'posts');
    const now = nowISO();
    const active = db.prepare('SELECT COUNT(*) AS total FROM stories WHERE business_id = ? AND expires_at > ?').get(business.id, now).total;
    if(active >= LIMITS.storiesPerBusiness){
        fail(429, `Você já tem ${LIMITS.storiesPerBusiness} stories no ar. Espere um deles sair ou apague um.`);
    }
    const result = db.prepare('INSERT INTO stories (business_id, image_url, caption, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
        business.id,
        imageUrl(req.body.image_url, 'Foto', { required: true }),
        text(req.body.caption, 'Legenda', { max: 120, required: false }),
        now,
        addDays(now, LIMITS.storyHours / 24)
    );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/:id', requireAuth, (req, res) => {
    const story = db.prepare('SELECT id, business_id FROM stories WHERE id = ?').get(Number(req.params.id) || 0);
    if(!story){
        fail(404, 'Story não encontrado.');
    }
    ownedBusiness(req, story.business_id);
    db.prepare('DELETE FROM stories WHERE id = ?').run(story.id);
    res.json({ ok: true });
});

router.post('/:id/view', (req, res) => {
    db.prepare('UPDATE stories SET views = views + 1 WHERE id = ? AND expires_at > ?').run(Number(req.params.id) || 0, nowISO());
    res.json({ ok: true });
});
