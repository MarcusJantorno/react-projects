import { useState } from 'react';
import { Eye, Newspaper, Trash } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { timeAgo } from '../../lib/format';
import { ImagePicker } from '../../components/ImagePicker';
import { Empty, Field } from '../../components/ui';
import { PostList } from '../Feed';
import { Paywall } from './Paywall';

// Stories: uma foto com legenda curta que fica 24 horas no topo do feed.
function StoryForm({ business }){
    const { toast } = useApp();
    const stories = useLoad(() => api(`/stories/mine?business_id=${business.id}`), [business.id]);
    const [images, setImages] = useState([]);
    const [caption, setCaption] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        try{
            await api('/stories', { method: 'POST', body: { business_id: business.id, image_url: images[0], caption } });
            toast('Story no ar por 24 horas.');
            setImages([]);
            setCaption('');
            stories.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
        setBusy(false);
    }

    async function remove(story){
        try{
            await api(`/stories/${story.id}`, { method: 'DELETE' });
            stories.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
    }

    const active = stories.data ? stories.data.stories : [];

    return (
        <form className="card stack form-card" onSubmit={submit}>
            <h2>Story de 24 horas</h2>
            <p className="muted">Uma foto em pé com uma frase curta. Aparece na faixa "De perto", no topo do feed, e some sozinha depois de um dia.</p>
            <ImagePicker value={images} onChange={setImages} label="Escolher foto" />
            <Field label="Legenda (opcional)">
                <input className="input" value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={120} placeholder="Ex.: Fornada saindo agora!" />
            </Field>
            <button className="btn btn--block" disabled={busy || images.length === 0}>{busy ? 'Publicando...' : 'Publicar story'}</button>
            {active.length > 0 && (
                <ul className="story-list">
                    {active.map((story) => (
                        <li key={story.id}>
                            <img src={story.image_url} alt="" />
                            <span>
                                <strong>{story.caption || 'Sem legenda'}</strong>
                                <small className="muted">{timeAgo(story.created_at)} · <Eye size={14} aria-hidden="true" /> {story.views} {story.views === 1 ? 'visualização' : 'visualizações'}</small>
                            </span>
                            <button type="button" className="icon-btn icon-btn--sm" aria-label="Apagar story" onClick={() => remove(story)}><Trash size={18} /></button>
                        </li>
                    ))}
                </ul>
            )}
        </form>
    );
}

export function PanelPosts({ business }){
    const { meta, toast } = useApp();
    const subscription = business.subscription;
    const canPost = Boolean(subscription && subscription.active && subscription.features.posts);
    const [caption, setCaption] = useState('');
    const [images, setImages] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [version, setVersion] = useState(0);

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            await api('/posts', { method: 'POST', body: { business_id: business.id, caption, images } });
            toast('Publicado! Seus seguidores foram avisados.');
            setCaption('');
            setImages([]);
            setVersion((value) => value + 1);
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    return (
        <div className="stack stack--lg">
            {canPost ? (
                <form className="card stack form-card" onSubmit={submit}>
                    <h2>Nova publicação</h2>
                    <ImagePicker value={images} onChange={setImages} max={meta.limits.postImages} label="Adicionar fotos" />
                    <Field label="Texto" hint="Conte a novidade, o preço, o horário. Publicações ilimitadas no seu plano.">
                        <textarea className="input" rows={5} value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={2000} required={images.length === 0} placeholder="Ex.: Chegou mercadoria nova! Hoje com 10% de desconto no Pix." />
                    </Field>
                    {error && <p className="form-error" role="alert">{error}</p>}
                    <button className="btn btn--block" disabled={busy || (!caption.trim() && images.length === 0)}>{busy ? 'Publicando...' : 'Publicar no feed'}</button>
                </form>
            ) : null}
            {canPost ? <StoryForm business={business} /> : (
                <Paywall title="Publicar é para assinantes">
                    Com o plano mensal você publica quantas vezes quiser, cria cupons e acompanha as visitas. Seu comércio continua no mapa mesmo sem plano.
                </Paywall>
            )}

            <section className="stack">
                <h2 className="section-title">Suas publicações</h2>
                <PostList
                    key={version}
                    query={`business_id=${business.id}&v=${version}`}
                    empty={<Empty icon={Newspaper} title="Você ainda não publicou">Sua primeira publicação aparece aqui e no feed do bairro.</Empty>}
                />
            </section>
        </div>
    );
}
