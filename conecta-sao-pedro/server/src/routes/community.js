import { Router } from 'express';
import { BAIRROS, NOTICE_CATEGORIES, LIMITS } from '../config.js';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';
import { text, oneOf, integer, imageUrl, nowISO, addDays, fail } from '../util.js';

export const router = Router();

const bairroNames = BAIRROS.map((bairro) => bairro.name);
const noticeCategoryIds = NOTICE_CATEGORIES.map((category) => category.id);
const REPORT_TARGETS = ['post', 'comment', 'notice', 'business'];

// ---- mural da comunidade: avisos, eventos, vagas, achados e perdidos (grátis para moradores) ----

router.get('/notices', (req, res) => {
    const viewer = req.user;
    const where = ['n.expires_at > @now'];
    const params = { now: nowISO() };
    if(noticeCategoryIds.includes(req.query.category)){
        where.push('n.category = @category');
        params.category = req.query.category;
    }
    const cursor = Number(req.query.cursor) || 0;
    if(cursor > 0){
        where.push('n.id < @cursor');
        params.cursor = cursor;
    }
    const rows = db.prepare(`
        SELECT n.id, n.category, n.title, n.text, n.image_url, n.contact, n.bairro, n.created_at, n.user_id, n.pinned,
            u.name AS user_name, u.avatar_url AS user_avatar
        FROM notices n JOIN users u ON u.id = n.user_id
        WHERE ${where.join(' AND ')}
        ORDER BY n.id DESC
        LIMIT 21
    `).all(params);
    const page = rows.slice(0, 20).map(({ user_id: userId, ...notice }) => ({
        ...notice,
        pinned: Boolean(notice.pinned),
        can_delete: Boolean(viewer && (viewer.id === userId || viewer.role === 'admin'))
    }));
    // Os avisos oficiais (fixados pela administração) aparecem no topo da primeira página.
    let notices = page;
    if(cursor === 0){
        const pinnedParams = { now: params.now };
        const pinnedWhere = ['n.expires_at > @now', 'n.pinned = 1'];
        if(params.category){
            pinnedWhere.push('n.category = @category');
            pinnedParams.category = params.category;
        }
        const pinned = db.prepare(`
            SELECT n.id, n.category, n.title, n.text, n.image_url, n.contact, n.bairro, n.created_at, n.user_id, n.pinned,
                u.name AS user_name, u.avatar_url AS user_avatar
            FROM notices n JOIN users u ON u.id = n.user_id
            WHERE ${pinnedWhere.join(' AND ')}
            ORDER BY n.id DESC LIMIT 5
        `).all(pinnedParams).map(({ user_id: userId, ...notice }) => ({
            ...notice,
            pinned: true,
            can_delete: Boolean(viewer && (viewer.id === userId || viewer.role === 'admin'))
        }));
        const pinnedIds = new Set(pinned.map((notice) => notice.id));
        notices = [...pinned, ...page.filter((notice) => !pinnedIds.has(notice.id))];
    }
    res.json({ notices, next_cursor: rows.length > 20 ? page[page.length - 1].id : null });
});

router.post('/notices', requireAuth, (req, res) => {
    const now = nowISO();
    if(req.user.role !== 'admin'){
        const recent = db.prepare('SELECT COUNT(*) AS total FROM notices WHERE user_id = ? AND created_at > ?')
            .get(req.user.id, addDays(now, -1)).total;
        if(recent >= LIMITS.noticesPerDay){
            fail(429, `Cada morador pode publicar até ${LIMITS.noticesPerDay} avisos por dia. Tente de novo amanhã.`);
        }
    }
    const result = db.prepare(`
        INSERT INTO notices (user_id, category, title, text, image_url, contact, bairro, created_at, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        req.user.id,
        oneOf(req.body.category, 'Categoria', noticeCategoryIds),
        text(req.body.title, 'Título', { min: 3, max: 100 }),
        text(req.body.text, 'Texto', { max: 1500 }),
        imageUrl(req.body.image_url, 'Foto'),
        text(req.body.contact, 'Contato', { max: 80, required: false }) || null,
        oneOf(req.body.bairro, 'Bairro', bairroNames, null),
        now,
        addDays(now, LIMITS.noticeDays)
    );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/notices/:id', requireAuth, (req, res) => {
    const notice = db.prepare('SELECT id, user_id FROM notices WHERE id = ?').get(Number(req.params.id) || 0);
    if(!notice){
        fail(404, 'Aviso não encontrado.');
    }
    if(notice.user_id !== req.user.id && req.user.role !== 'admin'){
        fail(403, 'Você não pode apagar este aviso.');
    }
    db.prepare('DELETE FROM notices WHERE id = ?').run(notice.id);
    res.json({ ok: true });
});

// ---- denúncias: vão para a fila da administração ----

router.post('/reports', requireAuth, (req, res) => {
    const targetType = oneOf(req.body.target_type, 'Tipo', REPORT_TARGETS);
    const targetId = integer(req.body.target_id, 'Conteúdo', { min: 1 });
    const reason = text(req.body.reason, 'Motivo', { min: 3, max: 300 });
    const duplicate = db.prepare(`
        SELECT 1 FROM reports WHERE user_id = ? AND target_type = ? AND target_id = ? AND status = 'open'
    `).get(req.user.id, targetType, targetId);
    if(!duplicate){
        db.prepare('INSERT INTO reports (user_id, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?)')
            .run(req.user.id, targetType, targetId, reason, nowISO());
    }
    res.status(201).json({ ok: true });
});

// ---- notificações do usuário ----

router.get('/notifications', requireAuth, (req, res) => {
    const notifications = db.prepare(`
        SELECT id, type, title, body, link, read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60
    `).all(req.user.id).map((item) => ({ ...item, read: Boolean(item.read) }));
    res.json({ notifications });
});

router.post('/notifications/read', requireAuth, (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0').run(req.user.id);
    res.json({ ok: true });
});
