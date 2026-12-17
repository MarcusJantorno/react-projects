import { useState } from 'react';
import { Newspaper } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp } from '../../lib/app';
import { ImagePicker } from '../../components/ImagePicker';
import { Empty, Field } from '../../components/ui';
import { PostList } from '../Feed';
import { Paywall } from './Paywall';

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
            ) : (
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
