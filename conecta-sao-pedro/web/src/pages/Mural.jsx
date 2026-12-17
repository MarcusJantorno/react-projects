import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Flag, Megaphone, Plus, PushPin, Trash } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad, useLoginGuard } from '../lib/app';
import { timeAgo } from '../lib/format';
import { ImagePicker } from '../components/ImagePicker';
import { ReportModal } from '../components/PostCard';
import { Chips, Empty, ErrorBox, Field, Loading, Logo, Modal, PageHead } from '../components/ui';

function NoticeForm({ onClose, onCreated }){
    const { meta, user, toast } = useApp();
    const [form, setForm] = useState({ category: 'aviso', title: '', text: '', contact: '', bairro: user.bairro || '', images: [] });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    function set(key, value){
        setForm((current) => ({ ...current, [key]: value }));
    }

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            await api('/notices', {
                method: 'POST',
                body: { category: form.category, title: form.title, text: form.text, contact: form.contact, bairro: form.bairro || null, image_url: form.images[0] || null }
            });
            toast('Aviso publicado no mural.');
            onCreated();
        }catch(failure){
            setError(failure.message);
            setBusy(false);
        }
    }

    return (
        <Modal title="Publicar no mural" onClose={onClose}>
            <form className="stack" onSubmit={submit}>
                <Field label="Tipo de aviso">
                    <select className="input" value={form.category} onChange={(event) => set('category', event.target.value)}>
                        {meta.notice_categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                </Field>
                <Field label="Título">
                    <input className="input" value={form.title} onChange={(event) => set('title', event.target.value)} required minLength={3} maxLength={100} placeholder="Ex.: Encontrei um molho de chaves" />
                </Field>
                <Field label="Detalhes">
                    <textarea className="input" rows={5} value={form.text} onChange={(event) => set('text', event.target.value)} required maxLength={1500} placeholder="Conte o que os vizinhos precisam saber." />
                </Field>
                <div className="grid-2">
                    <Field label="Bairro (opcional)">
                        <select className="input" value={form.bairro} onChange={(event) => set('bairro', event.target.value)}>
                            <option value="">Toda a região</option>
                            {meta.bairros.map((bairro) => <option key={bairro.name} value={bairro.name}>{bairro.name}</option>)}
                        </select>
                    </Field>
                    <Field label="Contato (opcional)" hint="Fica visível para todos.">
                        <input className="input" value={form.contact} onChange={(event) => set('contact', event.target.value)} maxLength={80} placeholder="Como falar com você" />
                    </Field>
                </div>
                <ImagePicker value={form.images} onChange={(images) => set('images', images)} label="Foto (opcional)" shape="wide" />
                {error && <p className="form-error" role="alert">{error}</p>}
                <button className="btn btn--block" disabled={busy}>{busy ? 'Publicando...' : 'Publicar aviso'}</button>
                <p className="muted center">Grátis para moradores. Limite de {meta.limits.noticesPerDay} avisos por dia; cada aviso fica {meta.limits.noticeDays} dias no ar.</p>
            </form>
        </Modal>
    );
}

export function Mural(){
    const { meta, user, toast } = useApp();
    const guard = useLoginGuard();
    const [params] = useSearchParams();
    const [category, setCategory] = useState(meta.notice_categories.some((item) => item.id === params.get('categoria')) ? params.get('categoria') : '');
    const [creating, setCreating] = useState(false);
    const [reporting, setReporting] = useState(null);
    const notices = useLoad(() => api(`/notices${category ? `?category=${category}` : ''}`), [category]);
    const names = Object.fromEntries(meta.notice_categories.map((item) => [item.id, item.name]));

    async function remove(notice){
        if(!window.confirm('Apagar este aviso?')){
            return;
        }
        try{
            await api(`/notices/${notice.id}`, { method: 'DELETE' });
            toast('Aviso apagado.');
            notices.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    // Só a administração fixa (ou solta) um aviso oficial no topo do mural.
    async function togglePin(notice){
        try{
            await api(`/admin/notices/${notice.id}`, { method: 'PATCH', body: { pinned: !notice.pinned } });
            toast(notice.pinned ? 'Aviso desafixado.' : 'Aviso fixado no topo como oficial.');
            notices.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Comunidade" title="Mural do bairro." subtitle="Avisos, eventos, vagas, achados e perdidos. De morador para morador.">
                <button className="btn btn--sm" onClick={() => guard(() => setCreating(true))}>
                    <Plus size={18} aria-hidden="true" /> Publicar
                </button>
            </PageHead>

            <Chips options={meta.notice_categories} value={category} onChange={setCategory} label="Filtrar avisos" />

            {notices.loading && <Loading />}
            {notices.error && <ErrorBox message={notices.error} onRetry={notices.reload} />}
            {notices.data && notices.data.notices.length === 0 && (
                <Empty icon={Megaphone} title="Nenhum aviso por aqui">Seja a primeira pessoa a publicar para os vizinhos.</Empty>
            )}
            {notices.data && notices.data.notices.map((notice) => (
                <article className={`notice-card card${notice.pinned ? ' is-pinned' : ''}`} key={notice.id}>
                    <header>
                        <span className="row">
                            {notice.pinned && <span className="tag tag--warn"><PushPin size={13} weight="fill" aria-hidden="true" /> Oficial</span>}
                            <span className="tag tag--accent">{names[notice.category]}</span>
                        </span>
                        <small className="muted">{notice.bairro ? `${notice.bairro} · ` : ''}{timeAgo(notice.created_at)}</small>
                    </header>
                    <h2>{notice.title}</h2>
                    {notice.image_url && <img src={notice.image_url} alt="" loading="lazy" />}
                    <p className="notice-card__text">{notice.text}</p>
                    {notice.contact && <p className="notice-card__contact"><strong>Contato:</strong> {notice.contact}</p>}
                    <footer>
                        <span className="notice-card__author">
                            <Logo src={notice.user_avatar} name={notice.user_name} size={28} round />
                            {notice.user_name}
                        </span>
                        {user && user.role === 'admin' && (
                            <button className="icon-btn icon-btn--sm" onClick={() => togglePin(notice)} aria-label={notice.pinned ? 'Desafixar aviso' : 'Fixar aviso como oficial'} aria-pressed={notice.pinned}>
                                <PushPin size={18} weight={notice.pinned ? 'fill' : 'regular'} />
                            </button>
                        )}
                        {notice.can_delete ? (
                            <button className="icon-btn icon-btn--sm" onClick={() => remove(notice)} aria-label="Apagar aviso"><Trash size={18} /></button>
                        ) : (
                            <button className="icon-btn icon-btn--sm" onClick={() => guard(() => setReporting(notice.id))} aria-label="Denunciar aviso"><Flag size={18} /></button>
                        )}
                    </footer>
                </article>
            ))}

            {creating && <NoticeForm onClose={() => setCreating(false)} onCreated={() => { setCreating(false); notices.reload(); }} />}
            {reporting && <ReportModal targetType="notice" targetId={reporting} onClose={() => setReporting(null)} />}
        </div>
    );
}
