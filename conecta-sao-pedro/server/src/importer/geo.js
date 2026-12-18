// Limites dos bairros da Grande São Pedro (contornos do OpenStreetMap) e contas de distância.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../../import/bairros.json', import.meta.url));
const bairros = JSON.parse(fs.readFileSync(file, 'utf8'));

function insideRing(lat, lng, ring){
    let inside = false;
    for(let i = 0, j = ring.length - 1; i < ring.length; j = i++){
        const [latA, lngA] = ring[i];
        const [latB, lngB] = ring[j];
        if((latA > lat) !== (latB > lat) && lng < ((lngB - lngA) * (lat - latA)) / (latB - latA) + lngA){
            inside = !inside;
        }
    }
    return inside;
}

// Nome do bairro onde o ponto cai, ou null quando fica fora da região.
export function bairroOf(lat, lng){
    if(!Number.isFinite(lat) || !Number.isFinite(lng)){
        return null;
    }
    const found = bairros.find((bairro) => bairro.polygons.some((ring) => insideRing(lat, lng, ring)));
    return found ? found.name : null;
}

export function distanceMeters(a, b){
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
