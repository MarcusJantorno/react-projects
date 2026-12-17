import { Router } from 'express';
import { db, listAdPackages } from '../db.js';
import { requireAuth, ownedBusiness } from '../auth.js';
import { text, oneOf, imageUrl, nowISO, fail } from '../util.js';

export const router = Router();

// O anúncio é pago por veiculação: nasce aguardando pagamento e entra no ar quando o Pix cai.
function presentAd(ad){
    let state = ad.status;
    if(ad.status === 'active' && ad.ends_at <= nowISO()){
        state = 'ended';
    }
    return { ...ad, state };
}

// Anúncios no ar agora, em ordem sorteada para todos os anunciantes aparecerem.
router.get('/active', (req, res) => {
    const ads = db.prepare(`
        SELECT a.id, a.title, a.text, a.image_url, a.cta,
            b.id AS business_id, b.name AS business_name, b.slug AS business_slug, b.logo_url AS business_logo,
            b.whatsapp AS business_whatsapp, b.bairro AS business_bairro
        FROM ads a
        JOIN businesses b ON b.id = a.business_id
        WHERE a.status = 'active' AND a.ends_at > ? AND b.status = 'active'
        ORDER BY RANDOM()
        LIMIT 8
    `).all(nowISO());
    res.json({ ads });
});

router.get('/mine', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.query.business_id);
    const ads = db.prepare('SELECT * FROM ads WHERE business_id = ? ORDER BY id DESC LIMIT 100').all(business.id);
    res.json({ ads: ads.map(presentAd) });
});

router.post('/', requireAuth, (req, res) => {
    const business = ownedBusiness(req, req.body.business_id);
    if(business.status !== 'active'){
        fail(403, 'Este comércio não está ativo no momento.');
    }
    const pack = listAdPackages().find((item) => item.id === req.body.package_id);
    if(!pack){
        fail(400, 'Escolha um período para o anúncio.');
    }
    const cta = oneOf(req.body.cta, 'Botão do anúncio', ['profile', 'whatsapp'], 'profile');
    if(cta === 'whatsapp' && !business.whatsapp){
        fail(400, 'Cadastre o WhatsApp do comércio para usar o botão "Chamar no WhatsApp".');
    }
    const result = db.prepare(`
        INSERT INTO ads (business_id, title, text, image_url, cta, package_id, days, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        business.id,
        text(req.body.title, 'Título', { min: 3, max: 60 }),
        text(req.body.text, 'Texto', { max: 160, required: false }),
        imageUrl(req.body.image_url, 'Imagem'),
        cta,
        pack.id,
        pack.days,
        nowISO()
    );
    const ad = db.prepare('SELECT * FROM ads WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ ad: presentAd(ad) });
});

router.delete('/:id', requireAuth, (req, res) => {
    const ad = db.prepare('SELECT * FROM ads WHERE id = ?').get(Number(req.params.id) || 0);
    if(!ad){
        fail(404, 'Anúncio não encontrado.');
    }
    ownedBusiness(req, ad.business_id);
    if(ad.status !== 'awaiting_payment'){
        fail(409, 'Só dá para apagar anúncios que ainda não foram pagos.');
    }
    db.prepare('DELETE FROM ads WHERE id = ?').run(ad.id);
    res.json({ ok: true });
});

function count(column){
    const statement = db.prepare(`UPDATE ads SET ${column} = ${column} + 1 WHERE id = ? AND status = 'active' AND ends_at > ?`);
    return (req, res) => {
        statement.run(Number(req.params.id) || 0, nowISO());
        res.json({ ok: true });
    };
}

router.post('/:id/impression', count('impressions'));
router.post('/:id/click', count('clicks'));
