import { useState } from 'react';
import { ArrowsClockwise, Plus, Tag, Trash } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { dateBR, money, parseMoney } from '../../lib/format';
import { Empty, ErrorBox, Field, Loading } from '../../components/ui';
import { Paywall } from './Paywall';

const EMPTY_ROW = { product: '', price: '', oldPrice: '', unit: 'un', category: 'mercearia' };

function emptyRows(count = 3){
    return Array.from({ length: count }, (item, index) => ({ ...EMPTY_ROW, key: `${Date.now()}-${index}` }));
}

// Ofertas do dia: o mercado preenche várias linhas e envia tudo de uma vez.
export function PanelOffers({ business }){
    const { meta, toast } = useApp();
    const subscription = business.subscription;
    const active = Boolean(subscription && subscription.active);
    const canOffer = Boolean(active && subscription.features.offers);
    const mine = useLoad(() => (canOffer ? api(`/offers/mine?business_id=${business.id}`) : Promise.resolve({ offers: [], today: '' })), [business.id, canOffer]);
    const [rows, setRows] = useState(() => emptyRows());
    const [days, setDays] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    if(!canOffer){
        return (
            <Paywall title="Ofertas do dia são do Plano Supermercado" upgrade={active}>
                Envie as promoções do dia em lote, apareça no comparador de preços e avise seus seguidores assim que as ofertas saírem.
            </Paywall>
        );
    }

    function setRow(key, patch){
        setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    }

    async function submit(event){
        event.preventDefault();
        setError(null);
        const filled = rows.filter((row) => row.product.trim() || row.price);
        if(filled.length === 0){
            setError('Preencha pelo menos uma oferta.');
            return;
        }
        const items = [];
        for(const [index, row] of filled.entries()){
            const price = parseMoney(row.price);
            const oldPrice = row.oldPrice ? parseMoney(row.oldPrice) : null;
            if(row.product.trim().length < 2 || !price){
                setError(`Confira a linha ${index + 1}: informe o produto e o preço.`);
                return;
            }
            if(row.oldPrice && (!oldPrice || oldPrice <= price)){
                setError(`Confira a linha ${index + 1}: o preço "de" precisa ser maior que o preço da oferta.`);
                return;
            }
            items.push({ product: row.product.trim(), price_cents: price, old_price_cents: oldPrice, unit: row.unit, category: row.category });
        }
        const until = new Date(`${mine.data.today}T12:00:00-03:00`);
        until.setDate(until.getDate() + days);
        setBusy(true);
        try{
            const data = await api('/offers/batch', {
                method: 'POST',
                body: { business_id: business.id, valid_until: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(until), items }
            });
            toast(`${data.created} ${data.created === 1 ? 'oferta publicada' : 'ofertas publicadas'}.`);
            setRows(emptyRows());
            mine.reload();
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    async function repeat(){
        setBusy(true);
        try{
            const data = await api('/offers/repeat', { method: 'POST', body: { business_id: business.id } });
            toast(`${data.created} ${data.created === 1 ? 'oferta repetida' : 'ofertas repetidas'} para hoje.`);
            mine.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
        setBusy(false);
    }

    async function remove(offer){
        try{
            await api(`/offers/${offer.id}`, { method: 'DELETE' });
            mine.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
    }

    const today = mine.data ? mine.data.today : '';
    const current = mine.data ? mine.data.offers.filter((offer) => offer.valid_until >= today) : [];
    const past = mine.data ? mine.data.offers.filter((offer) => offer.valid_until < today) : [];

    return (
        <div className="stack stack--lg">
            <form className="card stack form-card" onSubmit={submit}>
                <h2>Enviar ofertas</h2>
                <p className="muted">Uma linha por produto. Preços em reais, por exemplo 24,90.</p>
                <div className="offer-rows">
                    {rows.map((row, index) => (
                        <fieldset className="offer-row" key={row.key}>
                            <legend className="sr-only">Oferta {index + 1}</legend>
                            <input className="input offer-row__product" value={row.product} onChange={(event) => setRow(row.key, { product: event.target.value })} placeholder="Produto (ex.: Arroz Tipo 1 5kg)" maxLength={80} aria-label={`Produto da oferta ${index + 1}`} />
                            <input className="input" value={row.price} onChange={(event) => setRow(row.key, { price: event.target.value })} placeholder="Por R$" inputMode="decimal" aria-label={`Preço da oferta ${index + 1}`} />
                            <input className="input" value={row.oldPrice} onChange={(event) => setRow(row.key, { oldPrice: event.target.value })} placeholder="De R$ (opcional)" inputMode="decimal" aria-label={`Preço antigo da oferta ${index + 1}`} />
                            <select className="input" value={row.unit} onChange={(event) => setRow(row.key, { unit: event.target.value })} aria-label={`Unidade da oferta ${index + 1}`}>
                                {meta.offer_units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                            </select>
                            <select className="input" value={row.category} onChange={(event) => setRow(row.key, { category: event.target.value })} aria-label={`Seção da oferta ${index + 1}`}>
                                {meta.offer_categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                            </select>
                            <button type="button" className="icon-btn icon-btn--sm" aria-label={`Remover linha ${index + 1}`} onClick={() => setRows((list) => (list.length > 1 ? list.filter((item) => item.key !== row.key) : emptyRows(1)))}>
                                <Trash size={18} />
                            </button>
                        </fieldset>
                    ))}
                </div>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRows((list) => [...list, ...emptyRows(1)])} disabled={rows.length >= meta.limits.offersPerBatch}>
                    <Plus size={16} aria-hidden="true" /> Adicionar linha
                </button>
                <Field label="Validade">
                    <select className="input" value={days} onChange={(event) => setDays(Number(event.target.value))}>
                        <option value={0}>Só hoje</option>
                        <option value={1}>Hoje e amanhã</option>
                        <option value={2}>3 dias</option>
                        <option value={6}>7 dias</option>
                    </select>
                </Field>
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="row row--wrap">
                    <button type="button" className="btn btn--soft row__grow" onClick={repeat} disabled={busy}>
                        <ArrowsClockwise size={18} aria-hidden="true" /> Repetir o último dia
                    </button>
                    <button className="btn row__grow" disabled={busy}>{busy ? 'Enviando...' : 'Publicar ofertas'}</button>
                </div>
            </form>

            <section className="stack">
                <h2 className="section-title">Valendo agora ({current.length})</h2>
                {mine.loading && <Loading />}
                {mine.error && <ErrorBox message={mine.error} onRetry={mine.reload} />}
                {mine.data && current.length === 0 && <Empty icon={Tag} title="Nenhuma oferta no ar">As ofertas enviadas aparecem na aba Ofertas e no seu perfil.</Empty>}
                {current.length > 0 && (
                    <ul className="table-list card">
                        {current.map((offer) => (
                            <li key={offer.id}>
                                <span>
                                    <strong>{offer.product}</strong>
                                    <small className="muted">até {dateBR(offer.valid_until)}</small>
                                </span>
                                <span className="table-list__value">
                                    <span><strong>{money(offer.price_cents)}</strong>/{offer.unit}</span>
                                    {offer.old_price_cents && <s>{money(offer.old_price_cents)}</s>}
                                </span>
                                <button className="icon-btn icon-btn--sm" aria-label={`Apagar oferta de ${offer.product}`} onClick={() => remove(offer)}>
                                    <Trash size={18} />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {past.length > 0 && <p className="muted">{past.length} {past.length === 1 ? 'oferta encerrada' : 'ofertas encerradas'} nos últimos 14 dias.</p>}
            </section>
        </div>
    );
}
