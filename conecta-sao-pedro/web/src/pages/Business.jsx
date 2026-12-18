import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
    ChartLineUp, Clock, Flag, Globe, InstagramLogo, MapPin, MapTrifold, Minus, Motorcycle, NavigationArrow, Newspaper, Phone, Plus, SealCheck, Star,
    Storefront, Tag, Ticket, WhatsappLogo
} from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad, useLoginGuard } from '../lib/app';
import { WEEKDAYS, dateBR, money, openStatus, phoneMask, plural, routeLink, timeAgo, whatsappLink } from '../lib/format';
import { CouponCard, OfferCard } from '../components/cards';
import { OrderModal } from '../components/OrderModal';
import { ReportModal } from '../components/PostCard';
import { Empty, ErrorBox, Field, Loading, Logo, Modal, Stars, Tabs } from '../components/ui';
import { PostList } from './Feed';

// Catálogo com pedido pelo WhatsApp: o cliente escolhe os itens e o aplicativo monta a mensagem.
// O pagamento e a entrega são combinados direto com o comerciante.
function Catalog({ business, products }){
    const { meta } = useApp();
    const guard = useLoginGuard();
    const [cart, setCart] = useState({});
    const [ordering, setOrdering] = useState(false);

    function change(id, delta){
        setCart((current) => {
            const quantity = Math.max(0, Math.min(99, (current[id] || 0) + delta));
            const next = { ...current, [id]: quantity };
            if(quantity === 0){
                delete next[id];
            }
            return next;
        });
    }

    const sections = [];
    for(const product of products){
        const name = product.section || 'Itens';
        let section = sections.find((item) => item.name === name);
        if(!section){
            section = { name, products: [] };
            sections.push(section);
        }
        section.products.push(product);
    }
    const chosen = products.filter((product) => cart[product.id]);
    const count = chosen.reduce((sum, product) => sum + cart[product.id], 0);
    const total = chosen.reduce((sum, product) => sum + cart[product.id] * product.price_cents, 0);

    function orderLink(){
        const lines = [`Olá! Quero fazer um pedido (vi no ${meta.app.name}):`, ''];
        for(const product of chosen){
            lines.push(`${cart[product.id]}x ${product.name} - ${money(product.price_cents * cart[product.id])}`);
        }
        lines.push('', `Total: ${money(total)}`);
        return whatsappLink(business.whatsapp, lines.join('\n'));
    }

    function sent(){
        api(`/businesses/${business.id}/event`, { method: 'POST', body: { type: 'order' } }).catch(() => {});
    }

    return (
        <div className="stack">
            {sections.map((section) => (
                <section key={section.name} className="catalog card">
                    <h3>{section.name}</h3>
                    {section.products.map((product) => (
                        <div className="catalog__item" key={product.id}>
                            {product.image_url && <img src={product.image_url} alt="" loading="lazy" />}
                            <div className="catalog__info">
                                <strong>{product.name}</strong>
                                {product.description && <small className="muted">{product.description}</small>}
                                <span className="catalog__price">{money(product.price_cents)}</span>
                            </div>
                            {cart[product.id] ? (
                                <div className="stepper">
                                    <button className="icon-btn icon-btn--sm" onClick={() => change(product.id, -1)} aria-label={`Tirar um ${product.name}`}><Minus size={16} /></button>
                                    <span aria-live="polite">{cart[product.id]}</span>
                                    <button className="icon-btn icon-btn--sm" onClick={() => change(product.id, 1)} aria-label={`Mais um ${product.name}`}><Plus size={16} /></button>
                                </div>
                            ) : (
                                <button className="btn btn--soft btn--sm" onClick={() => change(product.id, 1)} aria-label={`Adicionar ${product.name} ao pedido`}>
                                    <Plus size={16} aria-hidden="true" /> Pedir
                                </button>
                            )}
                        </div>
                    ))}
                </section>
            ))}
            <p className="muted">
                Os preços são informados pelo comércio e o pagamento é feito direto com ele.
                {business.orders_enabled && business.whatsapp && count > 0 && (
                    <> Prefere combinar por mensagem? <a className="link" href={orderLink()} target="_blank" rel="noreferrer" onClick={sent}>Enviar pelo WhatsApp</a></>
                )}
            </p>

            {count > 0 && (
                <div className="orderbar" role="region" aria-label="Seu pedido">
                    <span>
                        <strong>{plural(count, 'item', 'itens')}</strong>
                        <small>{money(total)}</small>
                    </span>
                    {business.orders_enabled ? (
                        <button className="btn btn--sm" onClick={() => guard(() => setOrdering(true))}>Fazer pedido</button>
                    ) : business.whatsapp ? (
                        <a className="btn btn--sm" href={orderLink()} target="_blank" rel="noreferrer" onClick={sent}>
                            <WhatsappLogo size={18} aria-hidden="true" /> Pedir pelo WhatsApp
                        </a>
                    ) : (
                        <small>Este comércio ainda não cadastrou o WhatsApp.</small>
                    )}
                </div>
            )}
            {ordering && (
                <OrderModal
                    business={business}
                    lines={chosen.length ? chosen.map((product) => ({ id: product.id, name: product.name, price_cents: product.price_cents, quantity: cart[product.id] })) : []}
                    onClose={() => setOrdering(false)}
                    onSent={() => setCart({})}
                />
            )}
        </div>
    );
}

function Reviews({ business, onChanged }){
    const { user, toast } = useApp();
    const guard = useLoginGuard();
    const reviews = useLoad(() => api(`/businesses/${business.id}/reviews`), [business.id]);
    const [rating, setRating] = useState(business.my_review ? business.my_review.rating : 0);
    const [text, setText] = useState(business.my_review ? business.my_review.text : '');
    const [busy, setBusy] = useState(false);

    function submit(event){
        event.preventDefault();
        guard(async () => {
            if(!rating){
                toast('Escolha de 1 a 5 estrelas.', 'error');
                return;
            }
            setBusy(true);
            try{
                await api(`/businesses/${business.id}/reviews`, { method: 'POST', body: { rating, text } });
                toast('Avaliação enviada. Obrigado!');
                reviews.reload();
                onChanged();
            }catch(error){
                toast(error.message, 'error');
            }
            setBusy(false);
        });
    }

    return (
        <div className="stack">
            {!business.is_owner && (
                <form className="card review-form" onSubmit={submit}>
                    <strong>{business.my_review ? 'Sua avaliação' : 'Avalie este comércio'}</strong>
                    <Stars value={rating} onChange={setRating} size={30} />
                    <textarea className="input" rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} placeholder="Conte como foi (opcional)" aria-label="Comentário" />
                    <button className="btn btn--sm" disabled={busy}>{user ? 'Enviar avaliação' : 'Entrar para avaliar'}</button>
                </form>
            )}
            {reviews.loading && <Loading />}
            {reviews.data && reviews.data.reviews.length === 0 && <Empty icon={Star} title="Ainda sem avaliações">Seja a primeira pessoa a avaliar.</Empty>}
            {reviews.data && reviews.data.reviews.map((review, index) => (
                <article className="review card" key={index}>
                    <header>
                        <Logo src={review.user_avatar} name={review.user_name} size={34} round />
                        <span>
                            <strong>{review.user_name}</strong>
                            <small className="muted">{timeAgo(review.created_at)}</small>
                        </span>
                        <Stars value={review.rating} size={15} />
                    </header>
                    {review.text && <p>{review.text}</p>}
                </article>
            ))}
        </div>
    );
}

function ClaimModal({ business, onClose, onSent }){
    const { toast } = useApp();
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        try{
            await api(`/businesses/${business.id}/claim`, { method: 'POST', body: { message } });
            toast('Pedido enviado. A administração vai confirmar e avisar você.');
            onSent();
        }catch(error){
            toast(error.message, 'error');
            setBusy(false);
        }
    }

    return (
        <Modal title="Este comércio é meu" onClose={onClose}>
            <form className="stack" onSubmit={submit}>
                <p className="muted">A administração confere o pedido antes de entregar o perfil. Depois disso você pode editar as informações e assinar um plano para publicar.</p>
                <Field label="Como podemos confirmar? (opcional)">
                    <textarea className="input" rows={3} maxLength={300} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ex.: sou o dono, meu WhatsApp é o mesmo da fachada." />
                </Field>
                <button className="btn btn--block" disabled={busy}>Enviar pedido</button>
            </form>
        </Modal>
    );
}

const OPEN_SOURCES = ['overture', 'osm'];

// "https://www.facebook.com/123" vira "Página no Facebook"; os demais mostram só o endereço do site.
function siteLabel(url){
    const host = url.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0];
    return /(^|\.)facebook\.com$/i.test(host) ? 'Página no Facebook' : host;
}

function About({ business }){
    const { categoryName } = useApp();
    return (
        <div className="stack">
            {business.description && <p className="about-text">{business.description}</p>}
            <ul className="about-list card">
                <li><Storefront size={20} aria-hidden="true" /> {categoryName(business.category)}</li>
                <li><MapPin size={20} aria-hidden="true" /> {business.address ? `${business.address} · ` : ''}{business.bairro}</li>
                {business.phone && <li><Phone size={20} aria-hidden="true" /> <a href={`tel:+55${business.phone}`}>{phoneMask(business.phone)}</a></li>}
                {business.whatsapp && <li><WhatsappLogo size={20} aria-hidden="true" /> {phoneMask(business.whatsapp)}</li>}
                {business.instagram && (
                    <li><InstagramLogo size={20} aria-hidden="true" /> <a href={`https://instagram.com/${business.instagram}`} target="_blank" rel="noreferrer">@{business.instagram}</a></li>
                )}
                {business.website && (
                    <li><Globe size={20} aria-hidden="true" /> <a href={business.website} target="_blank" rel="noreferrer">{siteLabel(business.website)}</a></li>
                )}
                {business.delivery && <li><Motorcycle size={20} aria-hidden="true" /> Faz entrega</li>}
                {business.lat !== null && <li><MapTrifold size={20} aria-hidden="true" /> <Link to={`/mapa?comercio=${business.id}`}>Ver no mapa do bairro</Link></li>}
            </ul>
            {business.hours && (
                <section className="card hours">
                    <h3><Clock size={18} aria-hidden="true" /> Horário de funcionamento</h3>
                    <dl>
                        {WEEKDAYS.map((day, index) => (
                            <div key={day}>
                                <dt>{day}</dt>
                                <dd>{business.hours[index] ? `${business.hours[index].open} às ${business.hours[index].close}` : 'Fechado'}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            )}
            <p className="muted">No aplicativo desde {dateBR(business.created_at)}.</p>
        </div>
    );
}

export function Business(){
    const { slug } = useParams();
    const { meta, toast, categoryName } = useApp();
    const guard = useLoginGuard();
    const detail = useLoad(() => api(`/businesses/${slug}`), [slug]);
    const business = detail.data ? detail.data.business : null;
    const businessId = business ? business.id : null;
    const [params] = useSearchParams();
    const [tab, setTab] = useState(params.get('aba') === 'catalogo' ? 'catalog' : 'posts');
    const [claiming, setClaiming] = useState(false);
    const [reporting, setReporting] = useState(false);
    const offers = useLoad(() => (businessId ? api(`/offers?business_id=${businessId}`) : Promise.resolve({ offers: [] })), [businessId]);
    const coupons = useLoad(() => (businessId ? api(`/coupons?business_id=${businessId}`) : Promise.resolve({ coupons: [] })), [businessId]);
    const catalog = useLoad(() => (businessId ? api(`/products?business_id=${businessId}`) : Promise.resolve({ products: [] })), [businessId]);

    // Conta a visita ao perfil (as do próprio dono ficam de fora).
    useEffect(() => {
        if(business && !business.is_owner){
            api(`/businesses/${business.id}/event`, { method: 'POST', body: { type: 'view' } }).catch(() => {});
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [businessId]);

    if(detail.loading && !business){
        return <Loading />;
    }
    if(detail.error || !business){
        return <ErrorBox message={detail.error || 'Comércio não encontrado.'} onRetry={detail.reload} />;
    }

    function track(type){
        api(`/businesses/${business.id}/event`, { method: 'POST', body: { type } }).catch(() => {});
    }

    function toggleFollow(){
        guard(async () => {
            try{
                const data = await api(`/businesses/${business.id}/follow`, { method: business.following ? 'DELETE' : 'POST' });
                detail.setData({ business: { ...business, following: data.following, followers: business.followers + (data.following ? 1 : -1) } });
                toast(data.following ? `Você agora segue ${business.name}.` : 'Você deixou de seguir.');
            }catch(error){
                toast(error.message, 'error');
            }
        });
    }

    const status = openStatus(business.hours);
    const offerList = offers.data ? offers.data.offers : [];
    const couponList = coupons.data ? coupons.data.coupons : [];
    const productList = catalog.data ? catalog.data.products : [];
    const tabs = [
        { id: 'posts', name: 'Publicações' },
        ...(productList.length ? [{ id: 'catalog', name: `Catálogo (${productList.length})` }] : []),
        ...(offerList.length ? [{ id: 'offers', name: `Ofertas (${offerList.length})` }] : []),
        ...(couponList.length ? [{ id: 'coupons', name: `Cupons (${couponList.length})` }] : []),
        { id: 'reviews', name: 'Avaliações' },
        { id: 'about', name: 'Sobre' }
    ];

    return (
        <div className="stack stack--lg">
            <section className="profile card">
                <div className="profile__cover">
                    {business.cover_url && <img src={business.cover_url} alt="" />}
                </div>
                <div className="profile__body">
                    <Logo src={business.logo_url} name={business.name} size={84} />
                    <div className="profile__title">
                        <h1>
                            {business.name}
                            {business.verified && <SealCheck size={22} weight="fill" className="verified" aria-label="Comércio verificado" />}
                        </h1>
                        <p className="muted">{categoryName(business.category)} · {business.bairro}</p>
                    </div>
                    <ul className="profile__meta">
                        {business.rating && (
                            <li><Star size={16} weight="fill" className="gold" aria-hidden="true" /> {String(business.rating).replace('.', ',')} · {plural(business.reviews_count, 'avaliação', 'avaliações')}</li>
                        )}
                        <li>{plural(business.followers, 'seguidor', 'seguidores')}</li>
                        {status && <li className={status.open ? 'is-open' : 'is-closed'}>{status.label}</li>}
                        {business.subscriber && <li><span className="tag tag--accent">Assinante</span></li>}
                    </ul>

                    {business.status !== 'active' && (
                        <div className="notice notice--warn">
                            <strong>{business.status === 'pending' ? 'Aguardando aprovação' : 'Perfil suspenso'}</strong>
                            <span>Só você e a administração conseguem ver esta página por enquanto.</span>
                        </div>
                    )}

                    <div className="profile__actions">
                        <button className={`btn ${business.following ? 'btn--ghost' : ''}`} onClick={toggleFollow} aria-pressed={business.following}>
                            {business.following ? 'Seguindo' : 'Seguir'}
                        </button>
                        {business.whatsapp && (
                            <a className="btn btn--soft" href={whatsappLink(business.whatsapp, `Olá! Encontrei ${business.name} no ${meta.app.name}.`)} target="_blank" rel="noreferrer" onClick={() => track('whatsapp')}>
                                <WhatsappLogo size={18} aria-hidden="true" /> WhatsApp
                            </a>
                        )}
                        {business.lat !== null && (
                            <a className="btn btn--soft" href={routeLink(business.lat, business.lng)} target="_blank" rel="noreferrer" onClick={() => track('route')}>
                                <NavigationArrow size={18} aria-hidden="true" /> Como chegar
                            </a>
                        )}
                        {business.phone && (
                            <a className="btn btn--soft" href={`tel:+55${business.phone}`} onClick={() => track('phone')}>
                                <Phone size={18} aria-hidden="true" /> Ligar
                            </a>
                        )}
                    </div>
                </div>
            </section>

            {business.is_owner && (
                <Link to="/painel" className="cta card">
                    <ChartLineUp size={26} aria-hidden="true" />
                    <div>
                        <h2>Você administra este comércio</h2>
                        <p className="muted">Publique novidades, ofertas e cupons pelo painel.</p>
                    </div>
                    <span className="btn btn--sm">Abrir painel</span>
                </Link>
            )}

            {!business.claimed && !business.is_owner && (
                <section className="cta card">
                    <Storefront size={26} aria-hidden="true" />
                    <div>
                        <h2>Este comércio é seu?</h2>
                        <p className="muted">
                            {OPEN_SOURCES.includes(business.source)
                                ? 'Os dados vieram de uma base aberta de comércios e podem estar desatualizados. Assuma o perfil para corrigir e publicar.'
                                : 'O ponto foi indicado pela comunidade. Assuma o perfil para atualizar os dados e publicar.'}
                        </p>
                    </div>
                    {business.claim_pending ? (
                        <span className="tag">Pedido em análise</span>
                    ) : (
                        <button className="btn btn--sm" onClick={() => guard(() => setClaiming(true))}>É meu</button>
                    )}
                </section>
            )}

            <Tabs options={tabs} value={tab} onChange={setTab} label="Seções do perfil" />

            {tab === 'posts' && (
                <PostList
                    query={`business_id=${business.id}`}
                    empty={<Empty icon={Newspaper} title="Nenhuma publicação ainda">{business.subscriber ? 'Em breve tem novidade por aqui.' : 'Este comércio ainda não publica no feed.'}</Empty>}
                />
            )}
            {tab === 'catalog' && (
                productList.length ? <Catalog business={business} products={productList} /> : (catalog.loading ? <Loading /> : <Empty icon={Storefront} title="Catálogo vazio" />)
            )}
            {tab === 'offers' && (
                offerList.length ? (
                    <div className="offer-grid">
                        {offerList.map((offer) => <OfferCard key={offer.id} offer={offer} showStore={false} />)}
                    </div>
                ) : <Empty icon={Tag} title="Sem ofertas hoje" />
            )}
            {tab === 'coupons' && (
                couponList.length ? (
                    <div className="stack stack--sm">
                        {couponList.map((coupon) => <CouponCard key={coupon.id} coupon={coupon} showStore={false} />)}
                    </div>
                ) : <Empty icon={Ticket} title="Sem cupons no momento" />
            )}
            {tab === 'reviews' && <Reviews business={business} onChanged={detail.reload} />}
            {tab === 'about' && <About business={business} />}

            {!business.is_owner && (
                <button className="link link--muted" onClick={() => guard(() => setReporting(true))}>
                    <Flag size={16} aria-hidden="true" /> Denunciar este perfil
                </button>
            )}

            {claiming && <ClaimModal business={business} onClose={() => setClaiming(false)} onSent={() => { setClaiming(false); detail.reload(); }} />}
            {reporting && <ReportModal targetType="business" targetId={business.id} onClose={() => setReporting(false)} />}
        </div>
    );
}
