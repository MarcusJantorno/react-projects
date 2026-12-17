import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookmarkSimple, ChatCircle, DotsThree, Flag, Heart, PaperPlaneTilt, SealCheck, Trash } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoginGuard } from '../lib/app';
import { plural, timeAgo } from '../lib/format';
import { Logo, Modal } from './ui';

// Formulário de denúncia, usado em publicações, comentários, avisos e comércios.
export function ReportModal({ targetType, targetId, onClose }){
    const { toast } = useApp();
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        try{
            await api('/reports', { method: 'POST', body: { target_type: targetType, target_id: targetId, reason } });
            toast('Denúncia enviada. A administração vai analisar.');
            onClose();
        }catch(error){
            toast(error.message, 'error');
            setBusy(false);
        }
    }

    return (
        <Modal title="Denunciar conteúdo" onClose={onClose}>
            <form className="stack" onSubmit={submit}>
                <p className="muted">Conte em poucas palavras o que há de errado. Sua identidade não é mostrada a quem publicou.</p>
                <textarea className="input" rows={4} maxLength={300} required minLength={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ex.: propaganda enganosa, conteúdo ofensivo..." />
                <button className="btn btn--block" disabled={busy}>Enviar denúncia</button>
            </form>
        </Modal>
    );
}

function Comments({ post, onCount }){
    const { toast } = useApp();
    const guard = useLoginGuard();
    const [comments, setComments] = useState(null);
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let alive = true;
        api(`/posts/${post.id}/comments`).then((data) => {
            if(alive){
                setComments(data.comments);
            }
        }).catch(() => {
            if(alive){
                setComments([]);
            }
        });
        return () => {
            alive = false;
        };
    }, [post.id]);

    function submit(event){
        event.preventDefault();
        guard(async () => {
            setBusy(true);
            try{
                const data = await api(`/posts/${post.id}/comments`, { method: 'POST', body: { text } });
                setComments((list) => [...(list || []), data.comment]);
                onCount(1);
                setText('');
            }catch(error){
                toast(error.message, 'error');
            }
            setBusy(false);
        });
    }

    async function remove(comment){
        try{
            await api(`/comments/${comment.id}`, { method: 'DELETE' });
            setComments((list) => list.filter((item) => item.id !== comment.id));
            onCount(-1);
        }catch(error){
            toast(error.message, 'error');
        }
    }

    return (
        <section className="comments" aria-label="Comentários">
            {comments === null && <p className="muted">Carregando comentários...</p>}
            {comments && comments.length === 0 && <p className="muted">Seja a primeira pessoa a comentar.</p>}
            {comments && comments.map((comment) => (
                <div className="comment" key={comment.id}>
                    <Logo src={comment.user_avatar} name={comment.user_name} size={32} round />
                    <div className="comment__body">
                        <p><strong>{comment.user_name}</strong> <span className="muted">· {timeAgo(comment.created_at)}</span></p>
                        <p>{comment.text}</p>
                    </div>
                    {comment.can_delete && (
                        <button className="icon-btn icon-btn--sm" aria-label="Apagar comentário" onClick={() => remove(comment)}>
                            <Trash size={16} />
                        </button>
                    )}
                </div>
            ))}
            <form className="comment-form" onSubmit={submit}>
                <input className="input" value={text} onChange={(event) => setText(event.target.value)} placeholder="Escreva um comentário..." maxLength={500} required aria-label="Seu comentário" />
                <button className="btn btn--sm" disabled={busy || !text.trim()}>Enviar</button>
            </form>
        </section>
    );
}

export function PostCard({ post, onChange, onRemove, startOpen = false }){
    const { toast, categoryName } = useApp();
    const guard = useLoginGuard();
    const [open, setOpen] = useState(startOpen);
    const [expanded, setExpanded] = useState(startOpen);
    const [menu, setMenu] = useState(false);
    const [reporting, setReporting] = useState(false);
    const [slide, setSlide] = useState(0);

    const long = post.caption.length > 220;
    const caption = long && !expanded ? `${post.caption.slice(0, 200).trimEnd()}…` : post.caption;
    const profile = `/c/${post.business_slug}`;

    function toggleLike(){
        guard(async () => {
            const liked = !post.liked;
            // Atualiza na hora e desfaz se o servidor recusar.
            onChange({ ...post, liked, likes: post.likes + (liked ? 1 : -1) });
            try{
                const data = await api(`/posts/${post.id}/like`, { method: liked ? 'POST' : 'DELETE' });
                onChange({ ...post, ...data });
            }catch(error){
                onChange(post);
                toast(error.message, 'error');
            }
        });
    }

    function toggleSave(){
        guard(async () => {
            const saved = !post.saved;
            onChange({ ...post, saved });
            try{
                await api(`/posts/${post.id}/save`, { method: saved ? 'POST' : 'DELETE' });
                toast(saved ? 'Publicação salva.' : 'Removida dos salvos.');
            }catch(error){
                onChange(post);
                toast(error.message, 'error');
            }
        });
    }

    async function share(){
        const url = `${window.location.origin}/p/${post.id}`;
        const data = { title: post.business_name, text: post.caption.slice(0, 120), url };
        try{
            if(navigator.share){
                await navigator.share(data);
            }else{
                await navigator.clipboard.writeText(url);
                toast('Link copiado. Cole no WhatsApp para compartilhar.');
            }
        }catch{
            // A pessoa fechou a janela de compartilhar: nada a fazer.
        }
    }

    async function remove(){
        setMenu(false);
        if(!window.confirm('Apagar esta publicação? Não dá para desfazer.')){
            return;
        }
        try{
            await api(`/posts/${post.id}`, { method: 'DELETE' });
            toast('Publicação apagada.');
            onRemove(post.id);
        }catch(error){
            toast(error.message, 'error');
        }
    }

    function onScroll(event){
        const { scrollLeft, clientWidth } = event.currentTarget;
        setSlide(Math.round(scrollLeft / clientWidth));
    }

    return (
        <article className="post card">
            {post.images.length > 0 && (
                <div className="post__media-wrap">
                    <div className="post__media" onScroll={onScroll}>
                        {post.images.map((image, index) => (
                            <img key={image} src={image} alt={`Foto ${index + 1} da publicação de ${post.business_name}`} loading="lazy" />
                        ))}
                    </div>
                    {post.images.length > 1 && (
                        <div className="post__dots" aria-hidden="true">
                            {post.images.map((image, index) => <span key={image} className={index === slide ? 'is-on' : ''} />)}
                        </div>
                    )}
                </div>
            )}

            <header className="post__head">
                <Link to={profile} className="post__author">
                    <Logo src={post.business_logo} name={post.business_name} size={44} />
                    <span>
                        <strong>
                            {post.business_name}
                            {post.business_verified && <SealCheck size={16} weight="fill" className="verified" aria-label="Comércio verificado" />}
                        </strong>
                        <small>{post.business_bairro} · {timeAgo(post.created_at)}</small>
                    </span>
                </Link>
                <span className="tag">{categoryName(post.business_category)}</span>
            </header>

            <div className="post__actions">
                <button className={`icon-btn${post.liked ? ' is-liked' : ''}`} onClick={toggleLike} aria-label={post.liked ? 'Descurtir publicação' : 'Curtir publicação'} aria-pressed={post.liked}>
                    <Heart size={26} weight={post.liked ? 'fill' : 'regular'} />
                </button>
                <button className="icon-btn" onClick={() => setOpen((value) => !value)} aria-label="Ver comentários" aria-expanded={open}>
                    <ChatCircle size={26} />
                </button>
                <button className="icon-btn" onClick={share} aria-label="Compartilhar publicação">
                    <PaperPlaneTilt size={26} />
                </button>
                <span className="post__spacer" />
                <button className={`icon-btn${post.saved ? ' is-saved' : ''}`} onClick={toggleSave} aria-label={post.saved ? 'Remover dos salvos' : 'Salvar publicação'} aria-pressed={post.saved}>
                    <BookmarkSimple size={26} weight={post.saved ? 'fill' : 'regular'} />
                </button>
                <div className="menu-wrap">
                    <button className="icon-btn" onClick={() => setMenu((value) => !value)} aria-label="Mais opções" aria-expanded={menu}>
                        <DotsThree size={26} weight="bold" />
                    </button>
                    {menu && (
                        <div className="menu" role="menu">
                            <button role="menuitem" onClick={() => { setMenu(false); guard(() => setReporting(true)); }}>
                                <Flag size={18} /> Denunciar
                            </button>
                            {post.can_delete && (
                                <button role="menuitem" className="is-danger" onClick={remove}>
                                    <Trash size={18} /> Apagar
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <p className="post__counts">
                <span>{plural(post.likes, 'curtida', 'curtidas')}</span>
                <button onClick={() => setOpen(true)}>{plural(post.comments, 'comentário', 'comentários')}</button>
            </p>

            {caption && (
                <p className="post__caption">
                    {caption}
                    {long && !expanded && <button className="link" onClick={() => setExpanded(true)}>Ler mais</button>}
                </p>
            )}

            {open && <Comments post={post} onCount={(delta) => onChange({ ...post, comments: post.comments + delta })} />}
            {reporting && <ReportModal targetType="post" targetId={post.id} onClose={() => setReporting(false)} />}
        </article>
    );
}
