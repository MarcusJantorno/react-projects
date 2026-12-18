// Gera server/import/comercios.json a partir dos arquivos baixados das bases abertas.
//   node src/importer/prepare.js --overture lugares.geojson --osm overpass.json [--confianca 0.5]
// O passo a passo para baixar os arquivos está em server/import/LEIA-ME.md.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { APP } from '../config.js';
import { fromOverture, fromOsm, mergeRecords } from './sources.js';

function option(name){
    const index = process.argv.indexOf(`--${name}`);
    return index > -1 ? process.argv[index + 1] : null;
}

function convert(items, convertOne, label){
    const records = [];
    const skipped = {};
    for(const item of items){
        const result = convertOne(item);
        if(result.skip){
            skipped[result.skip] = (skipped[result.skip] || 0) + 1;
        }else{
            records.push(result);
        }
    }
    console.log(`${label}: ${items.length} lidos, ${records.length} aproveitados`, skipped);
    return records;
}

const overtureFile = option('overture');
const osmFile = option('osm');
const minConfidence = Number(option('confianca')) || 0.5;
if(!overtureFile && !osmFile){
    console.error('Informe ao menos um arquivo: --overture lugares.geojson e/ou --osm overpass.json');
    process.exit(1);
}

const overture = overtureFile
    ? convert(JSON.parse(fs.readFileSync(overtureFile, 'utf8')).features, (feature) => fromOverture(feature, { minConfidence }), 'Overture Maps')
    : [];
const osm = osmFile
    ? convert(JSON.parse(fs.readFileSync(osmFile, 'utf8')).elements, fromOsm, 'OpenStreetMap')
    : [];
const records = mergeRecords(overture, osm).map(({ confidence, ...record }) => record);

const snapshot = {
    region: APP.region,
    generated_at: new Date().toISOString().slice(0, 10),
    sources: [
        { id: 'overture', name: 'Overture Maps Foundation', license: 'CDLA-Permissive-2.0', url: 'https://overturemaps.org' },
        { id: 'osm', name: 'OpenStreetMap', license: 'ODbL', url: 'https://www.openstreetmap.org/copyright' }
    ],
    records
};
const target = fileURLToPath(new URL('../../import/comercios.json', import.meta.url));
const lines = records.map((record) => `        ${JSON.stringify(record)}`).join(',\n');
const head = JSON.stringify({ ...snapshot, records: [] }, null, 4).replace(/"records": \[\]/, `"records": [\n${lines}\n    ]`);
fs.writeFileSync(target, `${head}\n`);

const count = (key) => records.reduce((total, record) => ({ ...total, [record[key]]: (total[record[key]] || 0) + 1 }), {});
console.log(`\n${records.length} comércios gravados em ${target}`);
console.log('Por bairro:', count('bairro'));
console.log('Por categoria:', count('category'));
console.log('Por fonte:', count('source'));
