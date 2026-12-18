// Converte os registros das bases abertas (Overture Maps e OpenStreetMap) para o formato do aplicativo.
import { normalize, onlyDigits } from '../util.js';
import { bairroOf, distanceMeters } from './geo.js';
import { classify, osmCategory } from './classify.js';

const STREET = /^(r|rua|av|avenida|rod|rodovia|tv|trav|travessa|beco|escadaria|praca|pc|rampa|estrada|alameda|largo|ladeira)\b/;

// "Multishow Supermercados São Pedro: Carnes, Bebidas, Vitória" → "Multishow Supermercados São Pedro"
export function cleanName(value){
    let name = String(value || '').replace(/\s+/g, ' ').trim();
    const colon = name.indexOf(': ');
    if(colon > 3 && name.slice(colon).includes(',')){
        name = name.slice(0, colon);
    }
    name = name.replace(/,\s*(rod|rua|r\.|av)\b.*$/i, '');
    name = name.replace(/[\s.,;|_-]+$/, '').trim();
    return name.slice(0, 80);
}

// Fica só com endereço de verdade: muita página preenche o campo com "Brasil" ou "Salão de beleza".
export function cleanAddress(value){
    const address = String(value || '').replace(/\s+/g, ' ').trim();
    if(!address){
        return null;
    }
    const clean = normalize(address);
    if(!STREET.test(clean) && !/\d/.test(clean)){
        return null;
    }
    return address.slice(0, 160);
}

// Telefone brasileiro com DDD, só os números. Só aceita DDD do Espírito Santo (27 e 28).
export function cleanPhone(value){
    let digits = onlyDigits(value).replace(/^0+/, '');
    if(digits.startsWith('55') && digits.length >= 12){
        digits = digits.slice(2).replace(/^0+/, '');
    }
    if((digits.length !== 10 && digits.length !== 11) || !/^2[78]/.test(digits)){
        return null;
    }
    if(digits.length === 11 && digits[2] !== '9'){
        return null;
    }
    return digits;
}

function hostOf(url){
    const match = /^https?:\/\/([^/?#]+)/i.exec(String(url || '').trim());
    return match ? match[1].toLowerCase().replace(/^www\./, '') : null;
}

function instagramOf(links){
    for(const link of links){
        if(hostOf(link) === 'instagram.com'){
            const handle = /instagram\.com\/([\w.]+)/i.exec(link);
            if(handle && !['p', 'explore', 'reel', 'stories'].includes(handle[1]) && handle[1].length <= 40){
                return handle[1].replace(/\.$/, '');
            }
        }
    }
    return null;
}

// Número que o próprio comércio divulga em link do WhatsApp (wa.me ou api.whatsapp.com).
function whatsappOf(links){
    for(const link of links){
        const host = hostOf(link);
        if(host === 'wa.me' || host === 'api.whatsapp.com'){
            const number = /(?:wa\.me\/(?:c\/)?|phone=)\+?(\d{10,13})/i.exec(link);
            const phone = number && cleanPhone(number[1]);
            if(phone && phone.length === 11){
                return phone;
            }
        }
    }
    return null;
}

const SOCIAL_HOSTS = new Set(['instagram.com', 'wa.me', 'api.whatsapp.com', 'm.me', 'plus.google.com', 'bit.ly', 'l.ead.me', 'youtube.com']);

function websiteOf(websites, socials){
    const own = websites.find((link) => {
        const host = hostOf(link);
        return host && host !== 'facebook.com' && !SOCIAL_HOSTS.has(host) && link.length <= 200;
    });
    if(own){
        return own.trim();
    }
    const facebook = [...websites, ...socials].find((link) => hostOf(link) === 'facebook.com' && link.length <= 200);
    return facebook ? facebook.trim() : null;
}

// Um "place" da Overture Maps (GeoJSON) → registro pronto, ou { skip: motivo }.
export function fromOverture(feature, { minConfidence = 0.5 } = {}){
    const props = feature.properties || {};
    const [lng, lat] = (feature.geometry && feature.geometry.coordinates) || [];
    const bairro = bairroOf(lat, lng);
    if(!bairro){
        return { skip: 'fora da região' };
    }
    if((props.confidence || 0) < minConfidence){
        return { skip: 'pouca confirmação' };
    }
    if(props.operating_status && props.operating_status !== 'open'){
        return { skip: 'fechado' };
    }
    const name = cleanName(props.names && props.names.primary);
    const taxonomy = props.taxonomy || {};
    const result = classify(name, {
        type: taxonomy.primary || null,
        basic: props.basic_category || null,
        group: (taxonomy.hierarchy || [])[0] || null
    });
    if(result.skip){
        return result;
    }
    const websites = (props.websites || []).filter(Boolean);
    const socials = (props.socials || []).filter(Boolean);
    const links = [...websites, ...socials];
    const address = (props.addresses || [])[0] || {};
    return {
        source: 'overture',
        source_id: String(feature.id || props.id),
        name,
        category: result.category,
        bairro,
        address: cleanAddress(address.freeform),
        phone: (props.phones || []).map(cleanPhone).find(Boolean) || null,
        whatsapp: whatsappOf(links),
        instagram: instagramOf(links),
        website: websiteOf(websites, socials),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        confidence: Number((props.confidence || 0).toFixed(2))
    };
}

// Um elemento do OpenStreetMap (resposta da Overpass com "out center tags") → registro pronto, ou { skip: motivo }.
export function fromOsm(element){
    const tags = element.tags || {};
    const lat = element.lat ?? (element.center && element.center.lat);
    const lng = element.lon ?? (element.center && element.center.lon);
    const bairro = bairroOf(lat, lng);
    if(!bairro){
        return { skip: 'fora da região' };
    }
    const name = cleanName(tags.name);
    const result = classify(name, { fallback: osmCategory(tags) });
    if(result.skip){
        return result;
    }
    const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ');
    const links = [tags.website, tags['contact:website'], tags['contact:instagram'], tags['contact:facebook']].filter(Boolean);
    return {
        source: 'osm',
        source_id: `${element.type}/${element.id}`,
        name,
        category: result.category,
        bairro,
        address: cleanAddress(street),
        phone: cleanPhone(tags.phone || tags['contact:phone']),
        whatsapp: cleanPhone(tags['contact:whatsapp']),
        instagram: instagramOf(links),
        website: websiteOf(links, []),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6))
    };
}

function editDistance(a, b){
    const row = Array.from({ length: b.length + 1 }, (unused, index) => index);
    for(let i = 1; i <= a.length; i++){
        let previous = row[0];
        row[0] = i;
        for(let j = 1; j <= b.length; j++){
            const current = row[j];
            row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
            previous = current;
        }
    }
    return row[b.length];
}

// "Sipolati" e "Sipolatti", "Nossa Rede" e "Nossa Rede Supermercados": o mesmo lugar escrito de dois jeitos.
export function sameName(a, b){
    const first = normalize(a);
    const second = normalize(b);
    if(!first || !second){
        return false;
    }
    if(first === second){
        return true;
    }
    const [short, long] = first.length <= second.length ? [first, second] : [second, first];
    if(short.length >= 6 && long.includes(short)){
        return true;
    }
    return short.length >= 6 && editDistance(first, second) <= 2;
}

// O mesmo comércio aparece mais de uma vez nas bases (e nas duas bases): fica um só.
export function sameBusiness(a, b, meters = 150){
    if(!sameName(a.name, b.name)){
        return false;
    }
    if(a.phone && a.phone === b.phone){
        return true;
    }
    const exact = normalize(a.name) === normalize(b.name);
    if(exact && a.website && a.website === b.website){
        return true;
    }
    if(!Number.isFinite(a.lat) || !Number.isFinite(b.lat)){
        return a.bairro === b.bairro;
    }
    // Nome idêntico a poucos quarteirões é o mesmo lugar marcado duas vezes; mais longe, pode ser filial.
    return distanceMeters(a, b) <= Math.max(meters, exact ? 400 : 0);
}

// Junta as duas bases. Em caso de repetido, fica o registro mais completo, com o ponto do OpenStreetMap,
// que foi marcado à mão por quem conhece a rua.
export function mergeRecords(overture, osm){
    const records = [];
    const sorted = [...overture].sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
    for(const record of sorted){
        if(!records.some((kept) => sameBusiness(kept, record))){
            records.push(record);
        }
    }
    for(const record of osm){
        const twin = records.find((kept) => sameBusiness(kept, record, 250));
        if(twin){
            if(twin.source !== 'osm'){
                twin.lat = record.lat;
                twin.lng = record.lng;
                twin.bairro = record.bairro;
            }
            twin.address = twin.address || record.address;
            twin.phone = twin.phone || record.phone;
        }else{
            records.push(record);
        }
    }
    return records.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}
