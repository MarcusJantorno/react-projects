import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Crosshair, MagnifyingGlass, MapTrifold, NavigationArrow, PushPin, WhatsappLogo, X } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { openStatus, plural, routeLink, whatsappLink } from '../lib/format';
import { BusinessRow } from '../components/cards';
import { MapView } from '../components/MapView';
import { Chips, Empty, ErrorBox, Loading, Logo, PageHead } from '../components/ui';

export default function MapPage(){
    const { meta, toast, categoryName } = useApp();
    const [params, setParams] = useSearchParams();
    const bairro = params.get('bairro') || '';
    const category = params.get('categoria') || '';
    const [text, setText] = useState('');
    const [search, setSearch] = useState('');
    const [openOnly, setOpenOnly] = useState(false);
    const [selectedId, setSelectedId] = useState(Number(params.get('comercio')) || null);
    const [focus, setFocus] = useState(null);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(text.trim()), 350);
        return () => clearTimeout(timer);
    }, [text]);

    const query = new URLSearchParams();
    if(search){
        query.set('q', search);
    }
    if(category){
        query.set('category', category);
    }
    if(bairro){
        query.set('bairro', bairro);
    }
    const result = useLoad(() => api(`/businesses?${query}`), [search, category, bairro]);

    const businesses = useMemo(() => {
        const all = result.data ? result.data.businesses : [];
        return openOnly ? all.filter((business) => {
            const status = openStatus(business.hours);
            return status && status.open;
        }) : all;
    }, [result.data, openOnly]);
    const selected = businesses.find((business) => business.id === selectedId) || null;

    function update(key, value){
        const next = new URLSearchParams(params);
        if(value){
            next.set(key, value);
        }else{
            next.delete(key);
        }
        next.delete('comercio');
        setParams(next, { replace: true });
    }

    // Ao escolher um bairro, o mapa voa até ele.
    useEffect(() => {
        const center = meta.bairros.find((item) => item.name === bairro);
        if(center){
            setFocus({ lat: center.lat, lng: center.lng, zoom: 16 });
        }
    }, [bairro, meta.bairros]);

    // Chegou por um link "ver no mapa": centraliza no comércio pedido.
    useEffect(() => {
        if(selected && params.get('comercio') && selected.lat !== null){
            setFocus({ lat: selected.lat, lng: selected.lng });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [Boolean(selected)]);

    const select = useCallback((id) => {
        setSelectedId(id);
    }, []);

    function locate(){
        if(!navigator.geolocation){
            toast('Seu aparelho não informou a localização.', 'error');
            return;
        }
        navigator.geolocation.getCurrentPosition((position) => {
            const { latitude, longitude } = position.coords;
            const [[south, west], [north, east]] = meta.app.map.bounds;
            if(latitude < south || latitude > north || longitude < west || longitude > east){
                toast(`Você está fora da ${meta.app.region}. O mapa mostra só o comércio da região.`, 'info');
                return;
            }
            setFocus({ lat: latitude, lng: longitude, me: true });
        }, () => {
            toast('Não foi possível obter sua localização. Confira a permissão do navegador.', 'error');
        }, { enableHighAccuracy: true, timeout: 10000 });
    }

    const onMap = businesses.filter((business) => business.lat !== null).length;

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Comércio local" title="Mapa do comércio." subtitle={`Todos os pontos de comércio da ${meta.app.region}.`} />

            <label className="search">
                <MagnifyingGlass size={20} aria-hidden="true" />
                <input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Buscar padaria, farmácia, nome da loja..." aria-label="Buscar comércio" />
            </label>

            <div className="map-card card">
                <MapView businesses={businesses} selectedId={selectedId} onSelect={select} focus={focus} />
                <button className="map-card__locate" onClick={locate} aria-label="Mostrar onde estou">
                    <Crosshair size={20} />
                </button>
                <ul className="map-card__legend" aria-label="Legenda">
                    <li><span className="pin-dot pin-dot--pro" /> Assinante</li>
                    <li><span className="pin-dot pin-dot--basic" /> Demais comércios</li>
                </ul>
                {selected && (
                    <div className="map-card__selected">
                        <Link to={`/c/${selected.slug}`} className="map-card__info">
                            <Logo src={selected.logo_url} name={selected.name} size={44} />
                            <span>
                                <strong>{selected.name}</strong>
                                <small>{categoryName(selected.category)} · {selected.bairro}</small>
                            </span>
                        </Link>
                        <div className="map-card__actions">
                            {selected.whatsapp && (
                                <a className="icon-btn icon-btn--accent" href={whatsappLink(selected.whatsapp, `Olá! Encontrei ${selected.name} no ${meta.app.name}.`)} target="_blank" rel="noreferrer" aria-label="Chamar no WhatsApp" onClick={() => api(`/businesses/${selected.id}/event`, { method: 'POST', body: { type: 'whatsapp' } }).catch(() => {})}>
                                    <WhatsappLogo size={20} />
                                </a>
                            )}
                            <a className="icon-btn" href={routeLink(selected.lat, selected.lng)} target="_blank" rel="noreferrer" aria-label="Como chegar" onClick={() => api(`/businesses/${selected.id}/event`, { method: 'POST', body: { type: 'route' } }).catch(() => {})}>
                                <NavigationArrow size={20} />
                            </a>
                            <button className="icon-btn" onClick={() => setSelectedId(null)} aria-label="Fechar">
                                <X size={20} />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            <div className="filters">
                <label className="select-wrap">
                    <span className="sr-only">Bairro</span>
                    <select className="input" value={bairro} onChange={(event) => update('bairro', event.target.value)}>
                        <option value="">Todos os bairros</option>
                        {meta.bairros.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
                    </select>
                </label>
                <button className={`chip${openOnly ? ' chip--on' : ''}`} aria-pressed={openOnly} onClick={() => setOpenOnly((value) => !value)}>Aberto agora</button>
            </div>
            <Chips options={meta.categories} value={category} onChange={(value) => update('categoria', value)} label="Filtrar por categoria" />

            {result.loading && <Loading />}
            {result.error && <ErrorBox message={result.error} onRetry={result.reload} />}
            {result.data && (
                <>
                    <p className="muted" role="status">
                        {plural(businesses.length, 'comércio encontrado', 'comércios encontrados')}
                        {onMap < businesses.length ? ` · ${onMap} com local marcado no mapa` : ''}
                    </p>
                    {businesses.length === 0 ? (
                        <Empty icon={MapTrifold} title="Nenhum comércio com esses filtros">Tente outro bairro ou categoria.</Empty>
                    ) : (
                        <div className="stack stack--sm">
                            {businesses.map((business) => <BusinessRow key={business.id} business={business} />)}
                        </div>
                    )}
                </>
            )}

            <section className="cta card">
                <PushPin size={28} aria-hidden="true" />
                <div>
                    <h2>Faltou algum comércio?</h2>
                    <p className="muted">Ajude a mapear o bairro: indique um ponto comercial ou cadastre o seu.</p>
                </div>
                <Link to="/comercio/novo?indicar=1" className="btn btn--soft">Indicar comércio</Link>
            </section>
        </div>
    );
}
