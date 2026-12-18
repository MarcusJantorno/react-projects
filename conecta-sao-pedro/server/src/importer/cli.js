// Importa comércios pelo terminal.
//   npm run import                         → base aberta da região (server/import/comercios.json)
//   npm run import -- --arquivo lista.csv  → planilha no formato do modelo
//   npm run import -- --conferir           → só mostra o que entraria, sem gravar
import fs from 'node:fs';
import { importRecords, importSnapshot, loadSnapshot } from './index.js';
import { recordsFromCsv } from './csv.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--conferir');
const fileIndex = args.indexOf('--arquivo');
const file = fileIndex > -1 ? args[fileIndex + 1] : null;

let report = null;
if(file){
    const { records, errors } = recordsFromCsv(fs.readFileSync(file, 'utf8'));
    report = importRecords(records, { dryRun });
    report.total += errors.length;
    report.invalid.push(...errors);
    console.log(`Planilha ${file}`);
}else{
    const snapshot = loadSnapshot();
    report = importSnapshot({ dryRun });
    console.log(`Base aberta da ${snapshot.region} (${snapshot.sources.map((source) => source.name).join(' + ')}), gerada em ${snapshot.generated_at}`);
}

console.log(`${report.total} registros lidos`);
console.log(`${report.created} ${dryRun ? 'entrariam' : 'comércios novos cadastrados'}`);
console.log(`${report.existing} já tinham sido importados antes`);
console.log(`${report.duplicates.length} já existiam no aplicativo com outro cadastro`);
for(const item of report.duplicates){
    console.log(`   = ${item.name} (igual a "${item.same_as}")`);
}
console.log(`${report.invalid.length} com problema`);
for(const item of report.invalid){
    console.log(`   ! ${item.line ? `linha ${item.line}: ` : ''}${item.name || ''} — ${item.error}`);
}
