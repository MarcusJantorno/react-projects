// Planilha de comércios (CSV): o admin preenche no Excel ou no Google Planilhas e sobe pelo painel.
import { APP, BAIRROS, CATEGORIES } from '../config.js';
import { normalize, onlyDigits } from '../util.js';
import { bairroOf } from './geo.js';
import { guessCategory } from './classify.js';

export const CSV_COLUMNS = ['nome', 'categoria', 'bairro', 'endereco', 'telefone', 'whatsapp', 'instagram', 'site', 'latitude', 'longitude', 'descricao'];
export const CSV_MAX_ROWS = 2000;

const EXAMPLES = [
    ['Mercearia da Dona Maria', 'Supermercados e açougues', 'São Pedro', 'Rua Natalino de Freitas Neves, 100', '27 3333-0000', '27 99999-0000', 'merceariadamaria', '', '-20,2815', '-40,3371', 'Hortifrúti fresco todo dia.'],
    ['Barbearia do Zé', 'Beleza e estética', 'Nova Palestina', 'Rodovia Serafim Derenzi, 6000', '', '27 98888-0000', '', '', '', '', '']
];

function cell(value){
    const clean = String(value ?? '');
    return /[";\n\r]/.test(clean) ? `"${clean.replace(/"/g, '""')}"` : clean;
}

// Modelo com as colunas certas e duas linhas de exemplo (ponto e vírgula, como o Excel em português espera).
export function csvTemplate(){
    return [CSV_COLUMNS, ...EXAMPLES].map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n';
}

// Lê o texto do CSV respeitando aspas. Descobre sozinho se o separador é ; ou , (ou tabulação).
export function parseCsv(input){
    const text = String(input || '').replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const separator = [';', '\t', ','].find((char) => firstLine.includes(char)) || ';';
    const rows = [];
    let row = [];
    let value = '';
    let quoted = false;
    for(let index = 0; index < text.length; index++){
        const char = text[index];
        if(quoted){
            if(char === '"' && text[index + 1] === '"'){
                value += '"';
                index++;
            }else if(char === '"'){
                quoted = false;
            }else{
                value += char;
            }
        }else if(char === '"' && value === ''){
            quoted = true;
        }else if(char === separator){
            row.push(value);
            value = '';
        }else if(char === '\n' || char === '\r'){
            if(char === '\r' && text[index + 1] === '\n'){
                index++;
            }
            row.push(value);
            rows.push(row);
            row = [];
            value = '';
        }else{
            value += char;
        }
    }
    if(value !== '' || row.length){
        row.push(value);
        rows.push(row);
    }
    return rows.map((cells) => cells.map((item) => item.trim()));
}

const categoryByName = new Map();
for(const category of CATEGORIES){
    categoryByName.set(normalize(category.id), category.id);
    categoryByName.set(normalize(category.name), category.id);
}
const bairroByName = new Map(BAIRROS.map((bairro) => [normalize(bairro.name), bairro.name]));

// Aceita o nome da categoria como aparece no aplicativo; se vier diferente, tenta entender ("salão", "oficina"...).
function categoryOf(value, name){
    const clean = normalize(value);
    return categoryByName.get(clean) || guessCategory(value) || guessCategory(name) || (clean ? null : 'outros');
}

function phoneOf(value, label){
    let digits = onlyDigits(value);
    if(!digits){
        return null;
    }
    if(digits.length >= 12 && digits.startsWith('55')){
        digits = digits.slice(2);
    }
    if(digits.length < 10 || digits.length > 11){
        throw new Error(`${label} inválido: informe o DDD e o número.`);
    }
    return digits;
}

function coordinateOf(value, label){
    if(!value){
        return null;
    }
    const number = Number(String(value).replace(',', '.'));
    if(!Number.isFinite(number)){
        throw new Error(`${label} inválida.`);
    }
    return number;
}

function instagramOf(value){
    const handle = String(value || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?].*$/, '');
    if(handle && !/^[\w.]{1,40}$/.test(handle)){
        throw new Error('Instagram inválido: informe só o nome de usuário.');
    }
    return handle || null;
}

function siteOf(value){
    let site = String(value || '').trim();
    if(!site){
        return null;
    }
    if(!/^https?:\/\//i.test(site)){
        site = `https://${site}`;
    }
    if(site.length > 200 || /\s/.test(site) || !URL.canParse(site) || !new URL(site).hostname.includes('.')){
        throw new Error('Site inválido.');
    }
    return site;
}

function recordOf(row, line){
    const name = (row.nome || '').replace(/\s+/g, ' ');
    if(name.length < 2 || name.length > 80){
        throw new Error('Preencha o nome do comércio (de 2 a 80 letras).');
    }
    const category = categoryOf(row.categoria, name);
    if(!category){
        throw new Error(`Categoria "${row.categoria}" não existe. Use uma das categorias do aplicativo.`);
    }
    const lat = coordinateOf(row.latitude, 'Latitude');
    const lng = coordinateOf(row.longitude, 'Longitude');
    if((lat === null) !== (lng === null)){
        throw new Error('Informe latitude e longitude juntas, ou deixe as duas vazias.');
    }
    let bairro = bairroByName.get(normalize(row.bairro)) || null;
    if(lat !== null){
        const [[south, west], [north, east]] = APP.map.bounds;
        if(lat < south || lat > north || lng < west || lng > east){
            throw new Error(`O ponto informado fica fora da ${APP.region}.`);
        }
        bairro = bairro || bairroOf(lat, lng);
    }
    if(!bairro){
        throw new Error(row.bairro ? `Bairro "${row.bairro}" não faz parte da ${APP.region}.` : 'Informe o bairro.');
    }
    if((row.endereco || '').length > 160){
        throw new Error('Endereço longo demais (até 160 letras).');
    }
    return {
        line,
        source: 'planilha',
        source_id: null,
        name,
        category,
        bairro,
        address: row.endereco || null,
        phone: phoneOf(row.telefone, 'Telefone'),
        whatsapp: phoneOf(row.whatsapp, 'WhatsApp'),
        instagram: instagramOf(row.instagram),
        website: siteOf(row.site),
        lat,
        lng,
        description: (row.descricao || '').slice(0, 600)
    };
}

// Texto da planilha → { records, errors }. Cada erro diz a linha e o que precisa ser corrigido.
export function recordsFromCsv(input){
    const rows = parseCsv(input).filter((cells) => cells.some(Boolean));
    if(rows.length < 2){
        return { records: [], errors: [{ line: 1, error: 'A planilha está vazia. Baixe o modelo e preencha uma linha por comércio.' }] };
    }
    const header = rows[0].map((title) => normalize(title).replace(/ /g, '_'));
    const aliases = { endereco: ['endereco', 'endereço'], telefone: ['telefone', 'fone'], site: ['site', 'website'], latitude: ['latitude', 'lat'], longitude: ['longitude', 'lng', 'lon'], descricao: ['descricao', 'descrição'] };
    const columnOf = (column) => header.findIndex((title) => (aliases[column] || [column]).map((alias) => normalize(alias)).includes(title));
    const positions = Object.fromEntries(CSV_COLUMNS.map((column) => [column, columnOf(column)]));
    if(positions.nome < 0){
        return { records: [], errors: [{ line: 1, error: 'Não achei a coluna "nome". A primeira linha precisa ter os títulos do modelo.' }] };
    }
    if(rows.length - 1 > CSV_MAX_ROWS){
        return { records: [], errors: [{ line: 1, error: `A planilha tem mais de ${CSV_MAX_ROWS} linhas. Divida em arquivos menores.` }] };
    }
    const records = [];
    const errors = [];
    rows.slice(1).forEach((cells, index) => {
        const line = index + 2;
        const row = Object.fromEntries(CSV_COLUMNS.map((column) => [column, positions[column] >= 0 ? cells[positions[column]] || '' : '']));
        try{
            records.push(recordOf(row, line));
        }catch(error){
            errors.push({ line, name: row.nome || '', error: error.message });
        }
    });
    return { records, errors };
}
