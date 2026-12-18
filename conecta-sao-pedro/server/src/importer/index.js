// Grava no banco os comércios vindos da base aberta ou de uma planilha, sem repetir quem já está cadastrado.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db } from '../db.js';
import { APP, BAIRROS, CATEGORIES } from '../config.js';
import { uniqueSlug } from '../services.js';
import { normalize, nowISO } from '../util.js';
import { sameBusiness } from './sources.js';

const snapshotFile = fileURLToPath(new URL('../../import/comercios.json', import.meta.url));
const bairroNames = BAIRROS.map((bairro) => bairro.name);
const categoryNames = new Map(CATEGORIES.map((category) => [category.id, category.name]));

let snapshot = null;

// Base pronta dos comércios reais da região (gerada por prepare.js a partir das bases abertas).
export function loadSnapshot(){
    if(!snapshot){
        snapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));
    }
    return snapshot;
}

function countBy(items, key){
    const totals = {};
    for(const item of items){
        totals[item[key]] = (totals[item[key]] || 0) + 1;
    }
    return totals;
}

export function snapshotSummary(){
    const { records, generated_at: generatedAt, sources } = loadSnapshot();
    return {
        total: records.length,
        generated_at: generatedAt,
        sources: sources.map(({ id, name, license, url }) => ({ id, name, license, url })),
        by_bairro: countBy(records, 'bairro'),
        by_category: countBy(records, 'category')
    };
}

function problemOf(record){
    if(typeof record.name !== 'string' || record.name.trim().length < 2 || record.name.length > 80){
        return 'Nome ausente ou longo demais.';
    }
    if(!categoryNames.has(record.category)){
        return 'Categoria desconhecida.';
    }
    if(!bairroNames.includes(record.bairro)){
        return 'Bairro fora da região.';
    }
    const hasLat = Number.isFinite(record.lat);
    const hasLng = Number.isFinite(record.lng);
    if(hasLat !== hasLng){
        return 'Localização incompleta.';
    }
    if(hasLat){
        const [[south, west], [north, east]] = APP.map.bounds;
        if(record.lat < south || record.lat > north || record.lng < west || record.lng > east){
            return `Ponto fora da ${APP.region}.`;
        }
    }
    return null;
}

// Importa uma lista de registros. Com dryRun, só confere e conta, sem gravar nada.
// Os comércios entram ativos e sem dono: o responsável assume depois pelo "Este comércio é seu?".
export function importRecords(records, { createdBy = null, dryRun = false } = {}){
    const report = { total: records.length, created: 0, existing: 0, duplicates: [], invalid: [] };
    const insert = db.prepare(`
        INSERT INTO businesses (owner_id, created_by, name, slug, category, description, whatsapp, phone, instagram, website, address,
            bairro, lat, lng, status, verified, search_text, source, source_id, created_at)
        VALUES (NULL, @created_by, @name, @slug, @category, @description, @whatsapp, @phone, @instagram, @website, @address,
            @bairro, @lat, @lng, 'active', 0, @search_text, @source, @source_id, @created_at)
    `);
    const run = db.transaction(() => {
        const known = db.prepare('SELECT name, bairro, lat, lng, phone, whatsapp, website, source, source_id FROM businesses').all()
            .map((row) => ({ ...row, phone: row.phone || row.whatsapp }));
        const sourceIds = new Set(known.filter((row) => row.source_id).map((row) => `${row.source}:${row.source_id}`));
        const now = nowISO();
        for(const record of records){
            const label = record.line ? { line: record.line, name: record.name } : { name: record.name };
            const problem = problemOf(record);
            if(problem){
                report.invalid.push({ ...label, error: problem });
                continue;
            }
            if(record.source_id && sourceIds.has(`${record.source}:${record.source_id}`)){
                report.existing++;
                continue;
            }
            const candidate = {
                name: record.name.trim(),
                bairro: record.bairro,
                lat: Number.isFinite(record.lat) ? record.lat : null,
                lng: Number.isFinite(record.lng) ? record.lng : null,
                phone: record.phone || record.whatsapp || null,
                website: record.website || null
            };
            const twin = known.find((row) => sameBusiness(row, candidate));
            if(twin){
                report.duplicates.push({ ...label, same_as: twin.name });
                continue;
            }
            if(!dryRun){
                const description = (record.description || '').slice(0, 600);
                insert.run({
                    created_by: createdBy,
                    name: candidate.name,
                    slug: uniqueSlug(candidate.name),
                    category: record.category,
                    description,
                    whatsapp: record.whatsapp || null,
                    phone: record.phone || null,
                    instagram: record.instagram || null,
                    website: candidate.website,
                    address: record.address || null,
                    bairro: record.bairro,
                    lat: candidate.lat,
                    lng: candidate.lng,
                    search_text: normalize(`${candidate.name} ${categoryNames.get(record.category)} ${record.bairro} ${description}`),
                    source: record.source || 'planilha',
                    source_id: record.source_id || null,
                    created_at: now
                });
            }
            if(record.source_id){
                sourceIds.add(`${record.source}:${record.source_id}`);
            }
            known.push(candidate);
            report.created++;
        }
    });
    run();
    return report;
}

export function importSnapshot(options){
    return importRecords(loadSnapshot().records, options);
}

// Primeira subida do servidor: com o banco ainda sem comércio nenhum, entra a base aberta. Depois disso não faz nada.
export function importIfEmpty(){
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM businesses').get();
    return total === 0 ? importSnapshot() : null;
}

// Números para a tela do admin: o que a base tem e quanto dela já está no aplicativo.
export function importStatus(){
    const totals = db.prepare(`
        SELECT COUNT(*) AS businesses,
            SUM(owner_id IS NULL) AS unclaimed,
            SUM(source IN ('overture', 'osm')) AS from_base,
            SUM(source = 'planilha') AS from_sheet
        FROM businesses
    `).get();
    return {
        base: snapshotSummary(),
        totals: {
            businesses: totals.businesses,
            unclaimed: totals.unclaimed || 0,
            from_base: totals.from_base || 0,
            from_sheet: totals.from_sheet || 0
        }
    };
}
