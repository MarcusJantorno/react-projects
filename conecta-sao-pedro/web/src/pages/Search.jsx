import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { money, timeAgo } from '../lib/format';
import { BusinessRow } from '../components/cards';
import { Empty, ErrorBox, Loading, Logo, PageHead } from '../components/ui';

// Busca geral: uma caixa só para achar comércio, produto, oferta, publicação ou aviso.
export function Search(){
    const { meta } = useApp();
    const [params, setParams] = useSearchParams();
    const [text, setText] = useState(params.get('q') || '');
    const query = (params.get('q') || '').trim();
    const results = useLoad(() => (query.length >= 2 ? api(`/search?q=${encodeURIComponent(query)}`) : Promise.resolve(null)), [query]);
    const noticeNames = Object.fromEntries(meta.notice_categories.map((category) => [category.id, category.name]));

    // Espera a pessoa parar de digitar e guarda a busca no endereço (dá para voltar e compartilhar).
    useEffect(() => {
        const timer = setTimeout(() => {
            const clean = text.trim();
            if(clean !== query){
                setParams(clean ? { q: clean } : {}, { replace: true });
            }
        }, 350);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text]);

    const data = results.data;
    const total = data ? data.businesses.length + data.products.length + data.offers.length + data.posts.length + data.notices.length : 0;

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Explore o bairro" title="Buscar." subtitle="Comércios, produtos, ofertas de hoje, publicações e avisos." />

            <label className="search">
                <MagnifyingGlass size={20} aria-hidden="true" />
                <input type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="O que você procura?" aria-label="Buscar no aplicativo" autoFocus />
            </label>

            {query.length < 2 && <Empty icon={MagnifyingGlass} title="Digite pelo menos 2 letras">Experimente "pão", "farmácia", "moqueca" ou o nome de uma loja.</Empty>}
            {results.loading && query.length >= 2 && <Loading />}
            {results.error && <ErrorBox message={results.error} onRetry={results.reload} />}
            {data && total === 0 && <Empty icon={MagnifyingGlass} title={`Nada encontrado para "${query}"`}>Confira a escrita ou tente uma palavra mais simples.</Empty>}

            {data && data.businesses.length > 0 && (
                <section className="stack stack--sm">
                    <h2 className="section-title">Comércios</h2>
                    {data.businesses.map((business) => <BusinessRow key={business.id} business={business} />)}
                </section>
            )}

            {data && data.products.length > 0 && (
                <section className="stack stack--sm">
                    <h2 className="section-title">No catálogo das lojas</h2>
                    {data.products.map((product) => (
                        <Link key={product.id} to={`/c/${product.business_slug}?aba=catalogo`} className="result card">
                            <span className="result__main">
                                <strong>{product.name}</strong>
                                <small className="muted">{product.business_name}</small>
                            </span>
                            <strong className="result__price">{money(product.price_cents)}</strong>
                        </Link>
                    ))}
                </section>
            )}

            {data && data.offers.length > 0 && (
                <section className="stack stack--sm">
                    <h2 className="section-title">Ofertas de hoje</h2>
                    {data.offers.map((offer) => (
                        <Link key={offer.id} to={`/ofertas?mercado=${offer.business_id}`} className="result card">
                            <Logo src={offer.business_logo} name={offer.business_name} size={40} />
                            <span className="result__main">
                                <strong>{offer.product}</strong>
                                <small className="muted">{offer.business_name}</small>
                            </span>
                            <strong className="result__price">{money(offer.price_cents)}<small>/{offer.unit}</small></strong>
                        </Link>
                    ))}
                </section>
            )}

            {data && data.posts.length > 0 && (
                <section className="stack stack--sm">
                    <h2 className="section-title">Publicações</h2>
                    {data.posts.map((post) => (
                        <Link key={post.id} to={`/p/${post.id}`} className="result card">
                            <Logo src={post.image || post.business_logo} name={post.business_name} size={56} />
                            <span className="result__main">
                                <strong>{post.business_name}</strong>
                                <small className="muted">{post.caption}</small>
                                <small className="muted">{timeAgo(post.created_at)}</small>
                            </span>
                        </Link>
                    ))}
                </section>
            )}

            {data && data.notices.length > 0 && (
                <section className="stack stack--sm">
                    <h2 className="section-title">No mural</h2>
                    {data.notices.map((notice) => (
                        <Link key={notice.id} to={`/mural?categoria=${notice.category}`} className="result card">
                            <span className="result__main">
                                <strong>{notice.title}</strong>
                                <small className="muted">{noticeNames[notice.category]} · {notice.bairro ? `${notice.bairro} · ` : ''}{timeAgo(notice.created_at)}</small>
                            </span>
                        </Link>
                    ))}
                </section>
            )}
        </div>
    );
}
