import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowsClockwise, BookmarkSimple, Newspaper, Tag, Users } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { AdCard } from '../components/cards';
import { PostCard } from '../components/PostCard';
import { Chips, Empty, ErrorBox, Loading, Logo, PageHead, Tabs } from '../components/ui';

const TABS = [
    { id: 'recentes', name: 'Recentes' },
    { id: 'alta', name: 'Em alta' },
    { id: 'seguindo', name: 'Seguindo' },
    { id: 'salvos', name: 'Salvos' }
];

// Lista de publicações com paginação ("Carregar mais"). Usada no feed e no perfil do comércio.
export function PostList({ query, ads = [], empty }){
    const [posts, setPosts] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [state, setState] = useState({ loading: true, more: false, error: null });

    const load = useCallback(async (from) => {
        setState((current) => ({ ...current, loading: !from, more: Boolean(from), error: null }));
        try{
            const data = await api(`/feed?${query}${from ? `&cursor=${from}` : ''}`);
            setPosts((list) => (from ? [...list, ...data.posts] : data.posts));
            setCursor(data.next_cursor);
            setState({ loading: false, more: false, error: null });
        }catch(error){
            setState({ loading: false, more: false, error: error.message });
        }
    }, [query]);

    useEffect(() => {
        load(null);
    }, [load]);

    if(state.loading){
        return <Loading />;
    }
    if(state.error && posts.length === 0){
        return <ErrorBox message={state.error} onRetry={() => load(null)} />;
    }
    if(posts.length === 0){
        return empty;
    }
    return (
        <div className="stack">
            {posts.map((post, index) => (
                <Fragment key={post.id}>
                    <PostCard
                        post={post}
                        onChange={(next) => setPosts((list) => list.map((item) => (item.id === next.id ? next : item)))}
                        onRemove={(id) => setPosts((list) => list.filter((item) => item.id !== id))}
                    />
                    {/* Um anúncio patrocinado a cada 3 publicações, revezando entre os anunciantes. */}
                    {ads.length > 0 && index % 3 === 2 && <AdCard ad={ads[Math.floor(index / 3) % ads.length]} />}
                </Fragment>
            ))}
            {state.error && <p className="form-error" role="alert">{state.error}</p>}
            {cursor && (
                <button className="btn btn--ghost btn--block" onClick={() => load(cursor)} disabled={state.more}>
                    {state.more ? 'Carregando...' : 'Carregar mais'}
                </button>
            )}
        </div>
    );
}

export function Feed(){
    const { meta, user } = useApp();
    const [params, setParams] = useSearchParams();
    const tab = TABS.some((item) => item.id === params.get('aba')) ? params.get('aba') : 'recentes';
    const category = params.get('categoria') || '';
    const [version, setVersion] = useState(0);

    const extras = useLoad(() => Promise.all([api('/feed?highlights=1&cursor=1'), api('/ads/active')]), [version]);
    const highlights = extras.data ? extras.data[0].highlights : [];
    const ads = extras.data ? extras.data[1].ads : [];

    function update(key, value){
        const next = new URLSearchParams(params);
        if(value){
            next.set(key, value);
        }else{
            next.delete(key);
        }
        setParams(next, { replace: true });
    }

    const query = new URLSearchParams();
    if(tab === 'alta'){
        query.set('sort', 'top');
    }
    if(tab === 'seguindo'){
        query.set('following', '1');
    }
    if(tab === 'salvos'){
        query.set('saved', '1');
    }
    if(category){
        query.set('category', category);
    }
    query.set('v', String(version));

    const needsLogin = (tab === 'seguindo' || tab === 'salvos') && !user;
    const empties = {
        recentes: <Empty icon={Newspaper} title="Nenhuma publicação por aqui ainda">Os comércios assinantes publicam as novidades neste espaço.</Empty>,
        alta: <Empty icon={Newspaper} title="Nada em alta no momento">Curta e comente as publicações para elas aparecerem aqui.</Empty>,
        seguindo: <Empty icon={Users} title="Você ainda não segue nenhum comércio">Abra o perfil de um comércio e toque em Seguir para montar o seu feed.</Empty>,
        salvos: <Empty icon={BookmarkSimple} title="Nenhuma publicação salva">Toque no marcador de uma publicação para guardar e ver depois.</Empty>
    };

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Comércio. Pessoas. Novidades." title="Seu feed." subtitle="O que o comércio da região está publicando." />

            {highlights.length > 0 && (
                <section className="highlights card" aria-label="Destaques">
                    <div className="highlights__head">
                        <strong>De perto</strong>
                        <span className="muted">Quem publicou nas últimas 48 h</span>
                    </div>
                    <div className="hscroll hscroll--tight">
                        {highlights.map((business) => (
                            <Link key={business.id} to={`/c/${business.slug}`} className="highlight">
                                <span className="highlight__ring">
                                    <Logo src={business.logo_url} name={business.name} size={58} round />
                                    {business.has_offers && <span className="highlight__badge" aria-label="Com ofertas hoje"><Tag size={12} weight="fill" /></span>}
                                </span>
                                <small>{business.name}</small>
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            <div className="feed-bar">
                <Tabs options={TABS} value={tab} onChange={(value) => update('aba', value === 'recentes' ? '' : value)} label="Ordem do feed" />
                <button className="icon-btn" onClick={() => setVersion((value) => value + 1)} aria-label="Atualizar feed">
                    <ArrowsClockwise size={20} />
                </button>
            </div>

            <Chips options={meta.categories} value={category} onChange={(value) => update('categoria', value)} label="Filtrar por categoria" />

            {needsLogin ? (
                <Empty icon={tab === 'salvos' ? BookmarkSimple : Users} title="Entre para ver esta aba">
                    <Link className="btn btn--sm" to={`/entrar?voltar=${encodeURIComponent(`/feed?aba=${tab}`)}`}>Entrar na minha conta</Link>
                </Empty>
            ) : (
                <PostList key={query.toString()} query={query.toString()} ads={tab === 'recentes' || tab === 'alta' ? ads : []} empty={empties[tab]} />
            )}
        </div>
    );
}

// Página de uma publicação só (é para onde vão os links compartilhados e as notificações).
export function PostPage(){
    const { id } = useParams();
    const post = useLoad(() => api(`/posts/${id}`), [id]);

    if(post.loading){
        return <Loading />;
    }
    if(post.error){
        return (
            <Empty icon={Newspaper} title="Publicação não encontrada">
                <Link className="btn btn--sm" to="/feed">Ir para o feed</Link>
            </Empty>
        );
    }
    return (
        <div className="stack">
            <PostCard
                post={post.data.post}
                startOpen
                onChange={(next) => post.setData({ post: next })}
                onRemove={() => window.history.back()}
            />
            <Link className="btn btn--ghost btn--block" to="/feed">Ver mais publicações</Link>
        </div>
    );
}
