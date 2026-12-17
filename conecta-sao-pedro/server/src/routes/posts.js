import { Router } from 'express';
import { BAIRROS, CATEGORIES, LIMITS } from '../config.js';
import { db } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { requireFeature, notify, notifyFollowers } from '../services.js';
import { text, imageUrl, nowISO, addDays, fail } from '../util.js';

export const router = Router();

const bairroNames = BAIRROS.map((bairro) => bairro.name);
const categoryIds = CATEGORIES.map((category) => category.id);
const PAGE_SIZE = 10;

const POST_SELECT = `
    SELECT p.id, p.caption, p.images, p.created_at,
        b.id AS business_id, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo,
        b.category AS business_category, b.bairro AS business_bairro, b.verified AS business_verified,
        b.whatsapp AS business_whatsapp, b.owner_id AS business_owner,
        (SELECT COUNT(*) FROM post_likes l WHERE l.post_id = p.id) AS likes,
        (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comments,
        EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = @viewer) AS liked,
        EXISTS (SELECT 1 FROM post_saves s WHERE s.post_id = p.id AND s.user_id = @viewer) AS saved
    FROM posts p
    JOIN businesses b ON b.id = p.business_id
`;

function presentPost(row, viewer){
    const { business_owner: ownerId, ...rest } = row;
    return {
        ...rest,
        images: JSON.parse(row.images),
        liked: Boolean(row.liked),
        saved: Boolean(row.saved),
        business_verified: Boolean(row.business_verified),
        can_delete: Boolean(viewer && (viewer.id === ownerId || viewer.role === 'admin'))
    };
}

function findPost(id){
    const post = db.prepare(`
        SELECT p.*, b.owner_id, b.name AS business_name, b.slug AS business_slug
        FROM posts p JOIN businesses b ON b.id = p.business_id
        WHERE p.id = ? AND b.status = 'active'
    `).get(Number(id) || 0);
    if(!post){
        fail(404, 'Publicação não encontrada.');
    }
    return post;
}

// Comércios que publicaram ou soltaram ofertas nas últimas 48 horas: viram a faixa de destaques do feed.
function highlights(){
    const since = addDays(nowISO(), -2);
    return db.prepare(`
        SELECT b.id, b.name, b.slug, b.logo_url, b.category,
            (SELECT MAX(p.created_at) FROM posts p WHERE p.business_id = b.id) AS last_post,
            (SELECT MAX(o.created_at) FROM offers o WHERE o.business_id = b.id) AS last_offer
        FROM businesses b
        WHERE b.status = 'active' AND (
            EXISTS (SELECT 1 FROM posts p WHERE p.business_id = b.id AND p.created_at > @since)
            OR EXISTS (SELECT 1 FROM offers o WHERE o.business_id = b.id AND o.created_at > @since)
        )
        ORDER BY MAX(IFNULL(last_post, ''), IFNULL(last_offer, '')) DESC
        LIMIT 20
    `).all({ since }).map(({ last_post: lastPost, last_offer: lastOffer, ...business }) => ({
        ...business,
        has_offers: Boolean(lastOffer && lastOffer > since)
    }));
}

// sort=recent (padrão, com paginação por cursor) | sort=top (mais curtidas e comentários dos últimos 30 dias)
router.get('/feed', (req, res) => {
    const viewer = req.user;
    const top = req.query.sort === 'top';
    const where = [`b.status = 'active'`];
    const params = { viewer: viewer ? viewer.id : 0, limit: top ? 30 : PAGE_SIZE + 1 };
    const cursor = Number(req.query.cursor) || 0;
    if(cursor > 0 && !top){
        where.push('p.id < @cursor');
        params.cursor = cursor;
    }
    if(top){
        where.push('p.created_at > @since');
        params.since = addDays(nowISO(), -30);
    }
    if(bairroNames.includes(req.query.bairro)){
        where.push('b.bairro = @bairro');
        params.bairro = req.query.bairro;
    }
    if(categoryIds.includes(req.query.category)){
        where.push('b.category = @category');
        params.category = req.query.category;
    }
    if(Number(req.query.business_id) > 0){
        where.push('b.id = @business_id');
        params.business_id = Number(req.query.business_id);
    }
    if(req.query.following === '1'){
        where.push('EXISTS (SELECT 1 FROM follows f WHERE f.business_id = b.id AND f.user_id = @viewer)');
    }
    if(req.query.saved === '1'){
        where.push('EXISTS (SELECT 1 FROM post_saves s WHERE s.post_id = p.id AND s.user_id = @viewer)');
    }
    const order = top ? '(likes + comments * 2) DESC, p.id DESC' : 'p.id DESC';
    const rows = db.prepare(`${POST_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT @limit`).all(params);
    const hasMore = !top && rows.length > PAGE_SIZE;
    const posts = (top ? rows : rows.slice(0, PAGE_SIZE)).map((row) => presentPost(row, viewer));
    const body = { posts, next_cursor: hasMore ? posts[posts.length - 1].id : null };
    if(req.query.highlights === '1'){
        body.highlights = highlights();
    }
    res.json(body);
});

router.get('/posts/:id', (req, res) => {
    const viewer = req.user;
    const row = db.prepare(`${POST_SELECT} WHERE p.id = @id AND b.status = 'active'`).get({ viewer: viewer ? viewer.id : 0, id: Number(req.params.id) || 0 });
    if(!row){
        fail(404, 'Publicação não encontrada.');
    }
    res.json({ post: presentPost(row, viewer) });
});

router.post('/posts', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    if(business.status !== 'active'){
        fail(403, 'Este comércio não está ativo no momento.');
    }
    requireFeature(business, 'posts');
    const images = Array.isArray(req.body.images) ? req.body.images.slice(0, LIMITS.postImages).map((url) => imageUrl(url, 'Foto', { required: true })) : [];
    const caption = text(req.body.caption, 'Texto da publicação', { max: 2000, required: images.length === 0 });
    const result = db.prepare('INSERT INTO posts (business_id, caption, images, created_at) VALUES (?, ?, ?, ?)')
        .run(business.id, caption, JSON.stringify(images), nowISO());
    notifyFollowers(business.id, {
        type: 'post',
        title: `${business.name} publicou uma novidade`,
        body: caption.slice(0, 120),
        link: `/p/${result.lastInsertRowid}`
    });
    res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.delete('/posts/:id', requireAuth, (req, res) => {
    const post = findPost(req.params.id);
    if(post.owner_id !== req.user.id && req.user.role !== 'admin'){
        fail(403, 'Você não pode apagar esta publicação.');
    }
    db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    res.json({ ok: true });
});

function likeState(postId, userId){
    return {
        liked: Boolean(db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(postId, userId)),
        likes: db.prepare('SELECT COUNT(*) AS total FROM post_likes WHERE post_id = ?').get(postId).total
    };
}

router.post('/posts/:id/like', requireAuth, (req, res) => {
    const post = findPost(req.params.id);
    db.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(post.id, req.user.id, nowISO());
    res.json(likeState(post.id, req.user.id));
});

router.delete('/posts/:id/like', requireAuth, (req, res) => {
    const post = findPost(req.params.id);
    db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(post.id, req.user.id);
    res.json(likeState(post.id, req.user.id));
});

router.post('/posts/:id/save', requireAuth, (req, res) => {
    const post = findPost(req.params.id);
    db.prepare('INSERT OR IGNORE INTO post_saves (post_id, user_id, created_at) VALUES (?, ?, ?)').run(post.id, req.user.id, nowISO());
    res.json({ saved: true });
});

router.delete('/posts/:id/save', requireAuth, (req, res) => {
    db.prepare('DELETE FROM post_saves WHERE post_id = ? AND user_id = ?').run(Number(req.params.id) || 0, req.user.id);
    res.json({ saved: false });
});

router.get('/posts/:id/comments', (req, res) => {
    const post = findPost(req.params.id);
    const viewer = req.user;
    const comments = db.prepare(`
        SELECT c.id, c.text, c.created_at, c.user_id, u.name AS user_name, u.avatar_url AS user_avatar
        FROM comments c JOIN users u ON u.id = c.user_id
        WHERE c.post_id = ?
        ORDER BY c.id
        LIMIT 300
    `).all(post.id).map(({ user_id: userId, ...comment }) => ({
        ...comment,
        can_delete: Boolean(viewer && (viewer.id === userId || viewer.id === post.owner_id || viewer.role === 'admin'))
    }));
    res.json({ comments });
});

router.post('/posts/:id/comments', requireAuth, (req, res) => {
    const post = findPost(req.params.id);
    const comment = text(req.body.text, 'Comentário', { max: 500 });
    const result = db.prepare('INSERT INTO comments (post_id, user_id, text, created_at) VALUES (?, ?, ?, ?)')
        .run(post.id, req.user.id, comment, nowISO());
    if(post.owner_id !== req.user.id){
        notify(post.owner_id, {
            type: 'comment',
            title: `${req.user.name} comentou na publicação de ${post.business_name}`,
            body: comment.slice(0, 120),
            link: `/p/${post.id}`
        });
    }
    res.status(201).json({
        comment: {
            id: Number(result.lastInsertRowid),
            text: comment,
            created_at: nowISO(),
            user_name: req.user.name,
            user_avatar: req.user.avatar_url,
            can_delete: true
        }
    });
});

router.delete('/comments/:id', requireAuth, (req, res) => {
    const comment = db.prepare(`
        SELECT c.id, c.user_id, b.owner_id
        FROM comments c JOIN posts p ON p.id = c.post_id JOIN businesses b ON b.id = p.business_id
        WHERE c.id = ?
    `).get(Number(req.params.id) || 0);
    if(!comment){
        fail(404, 'Comentário não encontrado.');
    }
    if(comment.user_id !== req.user.id && comment.owner_id !== req.user.id && req.user.role !== 'admin'){
        fail(403, 'Você não pode apagar este comentário.');
    }
    db.prepare('DELETE FROM comments WHERE id = ?').run(comment.id);
    res.json({ ok: true });
});
