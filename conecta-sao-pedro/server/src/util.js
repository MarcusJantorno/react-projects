import crypto from 'node:crypto';

export class HttpError extends Error {
    constructor(status, message, code){
        super(message);
        this.status = status;
        this.code = code || null;
    }
}

export function fail(status, message, code){
    throw new HttpError(status, message, code);
}

export function nowISO(){
    return new Date().toISOString();
}

export function addDays(iso, days){
    return new Date(new Date(iso).getTime() + days * 86400000).toISOString();
}

// Data de hoje (AAAA-MM-DD) no horário de Brasília, que é o que vale para "ofertas do dia".
export function todayBR(offsetDays = 0){
    const date = new Date(Date.now() + offsetDays * 86400000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(date);
}

export function normalize(value){
    return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

export function slugify(value){
    return normalize(value).replace(/ /g, '-').slice(0, 60) || 'comercio';
}

export function randomCode(length = 6){
    // Sem 0/O e 1/I para ninguém se confundir lendo o código no balcão.
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for(const byte of crypto.randomBytes(length)){
        code += alphabet[byte % alphabet.length];
    }
    return code;
}

export function onlyDigits(value){
    return String(value || '').replace(/\D/g, '');
}

// ---- validação de entrada ----

export function text(value, label, { min = 1, max = 500, required = true } = {}){
    const clean = typeof value === 'string' ? value.trim() : '';
    if(!clean){
        if(required){
            fail(400, `Preencha o campo "${label}".`);
        }
        return '';
    }
    if(clean.length < min){
        fail(400, `"${label}" precisa ter pelo menos ${min} caracteres.`);
    }
    if(clean.length > max){
        fail(400, `"${label}" pode ter no máximo ${max} caracteres.`);
    }
    return clean;
}

export function oneOf(value, label, allowed, fallback){
    if(allowed.includes(value)){
        return value;
    }
    if(fallback !== undefined && (value === undefined || value === null || value === '')){
        return fallback;
    }
    fail(400, `Valor inválido para "${label}".`);
}

export function integer(value, label, { min = 0, max = Number.MAX_SAFE_INTEGER, required = true } = {}){
    if(value === undefined || value === null || value === ''){
        if(required){
            fail(400, `Preencha o campo "${label}".`);
        }
        return null;
    }
    const number = Number(value);
    if(!Number.isInteger(number) || number < min || number > max){
        fail(400, `Valor inválido para "${label}".`);
    }
    return number;
}

export function coordinate(value, min, max){
    if(value === undefined || value === null || value === ''){
        return null;
    }
    const number = Number(value);
    if(!Number.isFinite(number) || number < min || number > max){
        fail(400, 'Localização inválida.');
    }
    return number;
}

// Só aceitamos imagens que passaram pelo nosso upload: nada de links para outros sites.
export function imageUrl(value, label = 'Imagem', { required = false } = {}){
    if(!value){
        if(required){
            fail(400, `Envie a imagem de "${label}".`);
        }
        return null;
    }
    if(typeof value !== 'string' || !/^\/uploads\/[\w-]+\.(jpg|png|webp|svg)$/.test(value)){
        fail(400, `"${label}" inválida.`);
    }
    return value;
}

export function dateOnly(value, label){
    if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))){
        fail(400, `Data inválida em "${label}".`);
    }
    return value;
}

export function formatBRL(cents){
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Endereço de site ou rede social: aceita sem o "https://" na frente e só deixa passar link da web.
export function webUrl(value, label){
    let clean = typeof value === 'string' ? value.trim() : '';
    if(!clean){
        return null;
    }
    if(!/^https?:\/\//i.test(clean)){
        clean = `https://${clean}`;
    }
    let url = null;
    try{
        url = new URL(clean);
    }catch{
        url = null;
    }
    if(!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || /\s/.test(clean) || clean.length > 200){
        fail(400, `${label} inválido. Use um endereço como www.minhaloja.com.br.`);
    }
    return clean;
}
