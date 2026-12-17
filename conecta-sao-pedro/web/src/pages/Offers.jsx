import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ListChecks, MagnifyingGlass, Minus, PaperPlaneTilt, Plus, Tag, Trash } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { money, plural } from '../lib/format';
import { OfferCard } from '../components/cards';
import { Chips, Empty, ErrorBox, Loading, Logo, Modal, PageHead } from '../components/ui';

const LIST_KEY = 'csp_lista';

// Lista de compras guardada no próprio aparelho. Como as ofertas mudam todo dia, ela recomeça a cada dia.
function useShoppingList(today){
    const [items, setItems] = useState([]);

    useEffect(() => {
        if(!today){
            return;
        }
        try{
            const saved = JSON.parse(localStorage.getItem(LIST_KEY) || 'null');
            setItems(saved && saved.day === today ? saved.items : []);
        }catch{
            setItems([]);
        }
    }, [today]);

    function save(next){
        setItems(next);
        localStorage.setItem(LIST_KEY, JSON.stringify({ day: today, items: next }));
    }

    return {
        items,
        has: (id) => items.some((item) => item.id === id),
        toggle(offer){
            if(items.some((item) => item.id === offer.id)){
                save(items.filter((item) => item.id !== offer.id));
            }else{
                save([...items, {
                    id: offer.id,
                    product: offer.product,
                    unit: offer.unit,
                    price_cents: offer.price_cents,
                    business_name: offer.business_name,
                    quantity: 1
                }]);
            }
        },
        setQuantity(id, quantity){
            save(quantity <= 0 ? items.filter((item) => item.id !== id) : items.map((item) => (item.id === id ? { ...item, quantity } : item)));
        },
        clear: () => save([])
    };
}

function ShoppingList({ list, onClose }){
    const { toast, meta } = useApp();
    const groups = useMemo(() => {
        const byStore = new Map();
        for(const item of list.items){
            byStore.set(item.business_name, [...(byStore.get(item.business_name) || []), item]);
        }
        return [...byStore.entries()];
    }, [list.items]);
    const total = list.items.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);

    async function share(){
        const lines = [`Minha lista de compras (${meta.app.name})`];
        for(const [store, items] of groups){
            lines.push('', `${store}:`);
            for(const item of items){
                lines.push(`- ${item.quantity}x ${item.product} (${money(item.price_cents)}/${item.unit})`);
            }
        }
        lines.push('', `Total estimado: ${money(total)}`);
        const text = lines.join('\n');
        try{
            if(navigator.share){
                await navigator.share({ text });
            }else{
                await navigator.clipboard.writeText(text);
                toast('Lista copiada. Cole no WhatsApp para enviar.');
            }
        }catch{
            // Compartilhamento cancelado.
        }
    }

    return (
        <Modal title="Minha lista de compras" onClose={onClose}>
            {list.items.length === 0 ? (
                <Empty icon={ListChecks} title="Sua lista está vazia">Toque em "Pôr na lista" nas ofertas que interessarem.</Empty>
            ) : (
                <div className="stack">
                    {groups.map(([store, items]) => (
                        <section key={store} className="shoplist">
                            <h3>{store} <small>{money(items.reduce((sum, item) => sum + item.price_cents * item.quantity, 0))}</small></h3>
                            {items.map((item) => (
                                <div className="shoplist__item" key={item.id}>
                                    <span>
                                        <strong>{item.product}</strong>
                                        <small className="muted">{money(item.price_cents)}/{item.unit}</small>
                                    </span>
                                    <div className="stepper">
                                        <button className="icon-btn icon-btn--sm" onClick={() => list.setQuantity(item.id, item.quantity - 1)} aria-label={`Diminuir ${item.product}`}>
                                            {item.quantity === 1 ? <Trash size={16} /> : <Minus size={16} />}
                                        </button>
                                        <span aria-live="polite">{item.quantity}</span>
                                        <button className="icon-btn icon-btn--sm" onClick={() => list.setQuantity(item.id, item.quantity + 1)} aria-label={`Aumentar ${item.product}`}>
                                            <Plus size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </section>
                    ))}
                    <p className="shoplist__total">Total estimado <strong>{money(total)}</strong></p>
                    <p className="muted">Os preços valem só hoje e podem acabar. Confirme na loja.</p>
                    <div className="row">
                        <button className="btn btn--ghost" onClick={list.clear}>Limpar</button>
                        <button className="btn row__grow" onClick={share}><PaperPlaneTilt size={18} aria-hidden="true" /> Compartilhar lista</button>
                    </div>
                </div>
            )}
        </Modal>
    );
}

export function Offers(){
    const { meta } = useApp();
    const [params, setParams] = useSearchParams();
    const market = params.get('mercado') || '';
    const [text, setText] = useState('');
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [showList, setShowList] = useState(false);

    // Espera a pessoa parar de digitar antes de buscar.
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
    if(market){
        query.set('business_id', market);
    }
    const offers = useLoad(() => api(`/offers?${query}`), [search, category, market]);
    const list = useShoppingList(offers.data ? offers.data.today : null);
    const markets = offers.data ? offers.data.markets : [];

    function chooseMarket(id){
        const next = new URLSearchParams(params);
        if(id && String(id) !== market){
            next.set('mercado', id);
        }else{
            next.delete('mercado');
        }
        setParams(next, { replace: true });
    }

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Economia no bairro" title="Ofertas de hoje." subtitle="As promoções do dia dos mercados da região. Busque um produto para comparar os preços." />

            <label className="search">
                <MagnifyingGlass size={20} aria-hidden="true" />
                <input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Comparar preços: arroz, café, frango..." aria-label="Buscar produto" />
            </label>

            {markets.length > 0 && (
                <div className="hscroll hscroll--tight" role="group" aria-label="Filtrar por mercado">
                    {markets.map((item) => (
                        <button key={item.id} className={`market${String(item.id) === market ? ' is-on' : ''}`} aria-pressed={String(item.id) === market} onClick={() => chooseMarket(item.id)}>
                            <Logo src={item.logo_url} name={item.name} size={30} round />
                            <span>{item.name}</span>
                        </button>
                    ))}
                </div>
            )}

            <Chips options={meta.offer_categories} value={category} onChange={setCategory} allLabel="Todas" label="Filtrar por seção" />

            {offers.loading && <Loading />}
            {offers.error && <ErrorBox message={offers.error} onRetry={offers.reload} />}
            {offers.data && offers.data.offers.length === 0 && (
                <Empty icon={Tag} title={search ? `Nenhuma oferta de "${search}" hoje` : 'Nenhuma oferta publicada hoje'}>
                    {search ? 'Tente outro nome ou volte mais tarde.' : 'Os mercados assinantes publicam as promoções todos os dias. Volte mais tarde.'}
                </Empty>
            )}
            {offers.data && offers.data.offers.length > 0 && (
                <>
                    {search && <p className="muted" role="status">{plural(offers.data.offers.length, 'oferta encontrada', 'ofertas encontradas')}, da mais barata para a mais cara.</p>}
                    <div className="offer-grid">
                        {offers.data.offers.map((offer) => (
                            <OfferCard key={offer.id} offer={offer} onAdd={list.toggle} added={list.has(offer.id)} />
                        ))}
                    </div>
                </>
            )}

            {list.items.length > 0 && (
                <button className="fab" onClick={() => setShowList(true)}>
                    <ListChecks size={20} aria-hidden="true" /> Minha lista ({list.items.length})
                </button>
            )}
            {showList && <ShoppingList list={list} onClose={() => setShowList(false)} />}
        </div>
    );
}
