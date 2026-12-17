import { useState } from 'react';
import { CursorClick, Eye, Megaphone, Trash } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { dateBR, money } from '../../lib/format';
import { AdCard } from '../../components/cards';
import { ImagePicker } from '../../components/ImagePicker';
import { PaymentModal } from '../../components/PaymentModal';
import { Empty, ErrorBox, Field, Loading } from '../../components/ui';

const STATES = {
    awaiting_payment: { label: 'Aguardando pagamento', tone: 'warn' },
    active: { label: 'No ar', tone: 'ok' },
    ended: { label: 'Encerrado', tone: 'muted' },
    suspended: { label: 'Suspenso', tone: 'danger' }
};

// Anúncios pagos por veiculação: cria, paga pelo Pix e acompanha impressões e cliques.
export function PanelAds({ business }){
    const { meta, toast } = useApp();
    const ads = useLoad(() => api(`/ads/mine?business_id=${business.id}`), [business.id]);
    const [form, setForm] = useState({ title: '', text: '', images: [], package_id: meta.ad_packages[1] ? meta.ad_packages[1].id : meta.ad_packages[0].id, cta: 'whatsapp' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [paying, setPaying] = useState(null);

    function set(key, value){
        setForm((current) => ({ ...current, [key]: value }));
    }

    function pay(ad){
        const pack = meta.ad_packages.find((item) => item.id === ad.package_id);
        if(!pack){
            toast('O período deste anúncio não está mais disponível. Crie o anúncio de novo.', 'error');
            return;
        }
        setPaying({ ad, pack });
    }

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            const data = await api('/ads', {
                method: 'POST',
                body: { business_id: business.id, title: form.title, text: form.text, image_url: form.images[0] || null, package_id: form.package_id, cta: form.cta }
            });
            setForm((current) => ({ ...current, title: '', text: '', images: [] }));
            ads.reload();
            pay(data.ad);
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    async function remove(ad){
        try{
            await api(`/ads/${ad.id}`, { method: 'DELETE' });
            ads.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
    }

    const preview = {
        id: 0,
        title: form.title || 'Título do seu anúncio',
        text: form.text,
        image_url: form.images[0] || null,
        cta: form.cta,
        business_name: business.name,
        business_slug: business.slug,
        business_whatsapp: null
    };

    return (
        <div className="stack stack--lg">
            <form className="card stack form-card" onSubmit={submit}>
                <h2>Novo anúncio</h2>
                <p className="muted">O anúncio aparece em destaque na tela inicial e no meio do feed. Você paga só pelo período escolhido, sem precisar de plano mensal.</p>
                <Field label="Título">
                    <input className="input" value={form.title} onChange={(event) => set('title', event.target.value)} required minLength={3} maxLength={60} placeholder="Ex.: Semana do cliente com 20% de desconto" />
                </Field>
                <Field label="Texto (opcional)">
                    <input className="input" value={form.text} onChange={(event) => set('text', event.target.value)} maxLength={160} placeholder="Uma frase curta sobre a promoção" />
                </Field>
                <div>
                    <span className="field__label">Imagem (opcional)</span>
                    <ImagePicker value={form.images} onChange={(images) => set('images', images)} label="Enviar imagem" shape="wide" />
                </div>
                <fieldset className="options">
                    <legend className="field__label">Por quanto tempo?</legend>
                    {meta.ad_packages.map((pack) => (
                        <label key={pack.id} className={`option${form.package_id === pack.id ? ' is-on' : ''}`}>
                            <input type="radio" name="package" value={pack.id} checked={form.package_id === pack.id} onChange={() => set('package_id', pack.id)} />
                            <span>{pack.name}</span>
                            <strong>{money(pack.price_cents)}</strong>
                        </label>
                    ))}
                </fieldset>
                <fieldset className="options options--two">
                    <legend className="field__label">Botão do anúncio</legend>
                    <label className={`option${form.cta === 'whatsapp' ? ' is-on' : ''}`}>
                        <input type="radio" name="cta" checked={form.cta === 'whatsapp'} onChange={() => set('cta', 'whatsapp')} />
                        <span>Chamar no WhatsApp</span>
                    </label>
                    <label className={`option${form.cta === 'profile' ? ' is-on' : ''}`}>
                        <input type="radio" name="cta" checked={form.cta === 'profile'} onChange={() => set('cta', 'profile')} />
                        <span>Abrir meu perfil</span>
                    </label>
                </fieldset>
                <div>
                    <span className="field__label">Como vai aparecer</span>
                    <div className="preview">
                        <AdCard ad={preview} preview />
                    </div>
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
                <button className="btn btn--block" disabled={busy}>{busy ? 'Criando...' : 'Criar anúncio e pagar'}</button>
            </form>

            <section className="stack">
                <h2 className="section-title">Seus anúncios</h2>
                {ads.loading && <Loading />}
                {ads.error && <ErrorBox message={ads.error} onRetry={ads.reload} />}
                {ads.data && ads.data.ads.length === 0 && <Empty icon={Megaphone} title="Nenhum anúncio ainda">Crie o primeiro para aparecer em destaque no bairro.</Empty>}
                {ads.data && ads.data.ads.map((ad) => {
                    const state = STATES[ad.state] || STATES.ended;
                    const rate = ad.impressions ? `${((ad.clicks / ad.impressions) * 100).toFixed(1).replace('.', ',')}%` : '-';
                    return (
                        <article className="ad-row card" key={ad.id}>
                            <header>
                                <strong>{ad.title}</strong>
                                <span className={`tag tag--${state.tone}`}>{state.label}</span>
                            </header>
                            <p className="muted">
                                {ad.days} dias em destaque
                                {ad.ends_at ? ` · ${ad.state === 'active' ? 'até' : 'terminou em'} ${dateBR(ad.ends_at)}` : ''}
                            </p>
                            {ad.state !== 'awaiting_payment' && (
                                <ul className="ad-row__numbers">
                                    <li><Eye size={16} aria-hidden="true" /> {ad.impressions.toLocaleString('pt-BR')} visualizações</li>
                                    <li><CursorClick size={16} aria-hidden="true" /> {ad.clicks.toLocaleString('pt-BR')} cliques</li>
                                    <li>Taxa de clique: {rate}</li>
                                </ul>
                            )}
                            {ad.state === 'awaiting_payment' && (
                                <div className="row">
                                    <button className="btn btn--sm row__grow" onClick={() => pay(ad)}>Pagar e colocar no ar</button>
                                    <button className="icon-btn" onClick={() => remove(ad)} aria-label="Apagar anúncio"><Trash size={18} /></button>
                                </div>
                            )}
                        </article>
                    );
                })}
            </section>

            {paying && (
                <PaymentModal
                    title={`Anúncio ${paying.pack.name}: ${paying.ad.title}`}
                    amountCents={paying.pack.price_cents}
                    charge={{ business_id: business.id, kind: 'ad', ad_id: paying.ad.id }}
                    onClose={() => { setPaying(null); ads.reload(); }}
                    onPaid={() => ads.reload()}
                />
            )}
        </div>
    );
}
