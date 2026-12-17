import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config.js';
import { requireAuth } from '../auth.js';
import { fail } from '../util.js';

export const router = Router();

fs.mkdirSync(config.uploadsDir, { recursive: true });

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 6 * 1024 * 1024, files: 1 }
});

const uploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 150,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: { error: 'Muitos envios de imagem. Tente de novo mais tarde.' }
});

// Decide a extensão pelo conteúdo real do arquivo, não pelo nome que o navegador mandou.
function detectImage(buffer){
    if(buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff){
        return 'jpg';
    }
    if(buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))){
        return 'png';
    }
    if(buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP'){
        return 'webp';
    }
    return null;
}

router.post('/', requireAuth, uploadLimiter, upload.single('file'), (req, res) => {
    if(!req.file){
        fail(400, 'Nenhuma imagem enviada.');
    }
    const extension = detectImage(req.file.buffer);
    if(!extension){
        fail(400, 'Envie uma imagem JPG, PNG ou WebP.');
    }
    const name = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
    fs.writeFileSync(path.join(config.uploadsDir, name), req.file.buffer);
    res.status(201).json({ url: `/uploads/${name}` });
});
