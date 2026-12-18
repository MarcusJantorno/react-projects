// Mapas com Leaflet + OpenStreetMap (gratuito, sem chave de API).
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApp } from '../lib/app';

const TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

function createMap(element, meta, options = {}){
    const [[south, west], [north, east]] = meta.app.map.bounds;
    const map = L.map(element, {
        center: meta.app.map.center,
        zoom: meta.app.map.zoom,
        minZoom: 13,
        maxZoom: 19,
        // Um pouco de folga além da região para o mapa não "bater na parede" ao arrastar.
        maxBounds: [[south - 0.02, west - 0.02], [north + 0.02, east + 0.02]],
        zoomControl: false,
        ...options
    });
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(map);
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
    return map;
}

// De longe, quem não assina vira um ponto pequeno: com centenas de comércios, só pinos grandes tapariam o mapa.
const PIN_ZOOM = 17;

function pinIcon(kind, selected){
    return L.divIcon({
        className: `pin-wrap${kind === 'basic' && !selected ? ' pin-wrap--basic' : ''}`,
        html: `<span class="pin pin--${kind}${selected ? ' pin--on' : ''}"></span>`,
        iconSize: [30, 40],
        iconAnchor: [15, 38]
    });
}

// Mapa do comércio: um pino por ponto. Assinantes aparecem em destaque em qualquer aproximação.
export function MapView({ businesses, selectedId, onSelect, focus }){
    const { meta } = useApp();
    const element = useRef(null);
    const map = useRef(null);
    const layer = useRef(null);
    const me = useRef(null);

    useEffect(() => {
        map.current = createMap(element.current, meta);
        layer.current = L.layerGroup().addTo(map.current);
        const node = element.current;
        const syncZoom = () => node.classList.toggle('map--far', map.current.getZoom() < PIN_ZOOM);
        map.current.on('zoomend', syncZoom);
        syncZoom();
        return () => {
            map.current.remove();
            map.current = null;
        };
    }, [meta]);

    useEffect(() => {
        if(!layer.current){
            return;
        }
        layer.current.clearLayers();
        for(const business of businesses){
            if(business.lat === null || business.lng === null){
                continue;
            }
            const selected = business.id === selectedId;
            L.marker([business.lat, business.lng], {
                icon: pinIcon(business.subscriber ? 'pro' : 'basic', selected),
                title: business.name,
                alt: business.name,
                zIndexOffset: selected ? 1000 : (business.subscriber ? 100 : 0)
            }).on('click', () => onSelect(business.id)).addTo(layer.current);
        }
    }, [businesses, selectedId, onSelect]);

    // "focus" = { lat, lng, zoom?, me? }: centraliza o mapa (num comércio, num bairro ou em quem está usando).
    useEffect(() => {
        if(!map.current || !focus){
            return;
        }
        map.current.flyTo([focus.lat, focus.lng], focus.zoom || Math.max(map.current.getZoom(), 17), { duration: 0.6 });
        if(focus.me){
            if(me.current){
                me.current.remove();
            }
            me.current = L.circleMarker([focus.lat, focus.lng], { radius: 9, color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map.current);
        }
    }, [focus]);

    return <div className="map" ref={element} role="application" aria-label="Mapa do comércio da região" />;
}

// Usado no cadastro: o comerciante toca no mapa (ou arrasta o pino) para marcar onde fica o comércio.
export function MapPicker({ value, onChange, center }){
    const { meta } = useApp();
    const element = useRef(null);
    const map = useRef(null);
    const marker = useRef(null);
    const centered = useRef(false);
    const changed = useRef(onChange);
    changed.current = onChange;

    useEffect(() => {
        map.current = createMap(element.current, meta, { zoom: 16 });
        function place(latlng){
            if(marker.current){
                marker.current.setLatLng(latlng);
            }else{
                marker.current = L.marker(latlng, { icon: pinIcon('pro', true), draggable: true, title: 'Local do comércio' }).addTo(map.current);
                marker.current.on('dragend', () => {
                    const position = marker.current.getLatLng();
                    changed.current({ lat: Number(position.lat.toFixed(6)), lng: Number(position.lng.toFixed(6)) });
                });
            }
        }
        map.current.on('click', (event) => {
            centered.current = true;
            place(event.latlng);
            changed.current({ lat: Number(event.latlng.lat.toFixed(6)), lng: Number(event.latlng.lng.toFixed(6)) });
        });
        map.current.placePin = place;
        return () => {
            map.current.remove();
            map.current = null;
            marker.current = null;
            centered.current = false;
        };
    }, [meta]);

    useEffect(() => {
        if(map.current && value && value.lat !== null && value.lat !== undefined){
            map.current.placePin([value.lat, value.lng]);
            // Ao abrir um cadastro que já tem local, o mapa começa em cima do pino.
            if(!centered.current){
                centered.current = true;
                map.current.setView([value.lat, value.lng], 17);
            }
        }
    }, [value]);

    // Ao escolher o bairro, o mapa vai para o centro dele (se o pino ainda não foi marcado).
    useEffect(() => {
        if(map.current && center && !(value && value.lat)){
            map.current.setView([center.lat, center.lng], 16);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [center && center.lat, center && center.lng]);

    return <div className="map map--picker" ref={element} role="application" aria-label="Toque no mapa para marcar o local do comércio" />;
}
