import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CaretLeft, CaretRight, Pause, Play, WhatsappLogo, X } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { timeAgo, whatsappLink } from '../lib/format';
import { Logo } from './ui';

const SEEN_KEY = 'csp_stories_vistos';

function readSeen(){
    try{
        return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
    }catch{
        return new Set();
    }
}

// Tela cheia dos stories: avança sozinha a cada 6 segundos, com pausa, setas e toque nas laterais.
function StoryViewer({ groups, start, onClose, onSeen }){
    const { meta } = useApp();
    const [groupIndex, setGroupIndex] = useState(start);
    const [storyIndex, setStoryIndex] = useState(0);
    const [paused, setPaused] = useState(false);
    const panel = useRef(null);
    const group = groups[groupIndex];
    const story = group.stories[storyIndex];

    const next = useCallback(() => {
        if(storyIndex < group.stories.length - 1){
            setStoryIndex(storyIndex + 1);
        }else if(groupIndex < groups.length - 1){
            setGroupIndex(groupIndex + 1);
            setStoryIndex(0);
        }else{
            onClose();
        }
    }, [storyIndex, groupIndex, group.stories.length, groups.length, onClose]);

    const previous = useCallback(() => {
        if(storyIndex > 0){
            setStoryIndex(storyIndex - 1);
        }else if(groupIndex > 0){
            setGroupIndex(groupIndex - 1);
            setStoryIndex(groups[groupIndex - 1].stories.length - 1);
        }
    }, [storyIndex, groupIndex, groups]);

    useEffect(() => {
        function onKey(event){
            if(event.key === 'Escape'){
                onClose();
            }else if(event.key === 'ArrowRight'){
                next();
            }else if(event.key === 'ArrowLeft'){
                previous();
            }
        }
        document.addEventListener('keydown', onKey);
        document.body.classList.add('no-scroll');
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.classList.remove('no-scroll');
        };
    }, [next, previous, onClose]);

    useEffect(() => {
        if(panel.current){
            panel.current.focus();
        }
    }, []);

    // Marca como visto e conta a visualização uma vez por sessão.
    useEffect(() => {
        onSeen(story.id);
        const key = `csp_story_${story.id}`;
        if(!sessionStorage.getItem(key)){
            sessionStorage.setItem(key, '1');
            api(`/stories/${story.id}/view`, { method: 'POST' }).catch(() => {});
        }
    }, [story.id, onSeen]);

    return (
        <div className="story" role="dialog" aria-modal="true" aria-label={`Stories de ${group.business.name}`} tabIndex={-1} ref={panel}>
            <div className="story__frame">
                <img className="story__image" src={story.image_url} alt={story.caption || `Story de ${group.business.name}`} />
                <div className="story__top">
                    <div className="story__bars" aria-hidden="true">
                        {group.stories.map((item, index) => (
                            <span key={item.id} className="story__bar">
                                <span
                                    key={`${item.id}-${index === storyIndex}`}
                                    className={`story__fill${index < storyIndex ? ' is-done' : ''}${index === storyIndex ? ' is-active' : ''}${paused ? ' is-paused' : ''}`}
                                    onAnimationEnd={index === storyIndex ? next : undefined}
                                />
                            </span>
                        ))}
                    </div>
                    <div className="story__head">
                        <Link to={`/c/${group.business.slug}`} className="story__author" onClick={onClose}>
                            <Logo src={group.business.logo_url} name={group.business.name} size={40} round />
                            <span>
                                <strong>{group.business.name}</strong>
                                <small>{timeAgo(story.created_at)}</small>
                            </span>
                        </Link>
                        <button className="story__btn" onClick={() => setPaused((value) => !value)} aria-label={paused ? 'Continuar' : 'Pausar'}>
                            {paused ? <Play size={22} weight="fill" /> : <Pause size={22} weight="fill" />}
                        </button>
                        <button className="story__btn" onClick={onClose} aria-label="Fechar stories">
                            <X size={24} />
                        </button>
                    </div>
                </div>
                <button className="story__zone story__zone--left" onClick={previous} aria-label="Story anterior">
                    <CaretLeft size={28} />
                </button>
                <button className="story__zone story__zone--right" onClick={next} aria-label="Próximo story">
                    <CaretRight size={28} />
                </button>
                <div className="story__bottom">
                    {story.caption && <p>{story.caption}</p>}
                    <div className="story__actions">
                        <Link className="btn btn--sm btn--light" to={`/c/${group.business.slug}`} onClick={onClose}>Ver o comércio</Link>
                        {group.business.whatsapp && (
                            <a className="btn btn--sm btn--light" href={whatsappLink(group.business.whatsapp, `Olá! Vi o story de ${group.business.name} no ${meta.app.name}.`)} target="_blank" rel="noreferrer">
                                <WhatsappLogo size={18} aria-hidden="true" /> WhatsApp
                            </a>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

// Faixa "De perto": primeiro quem tem story no ar (abre em tela cheia), depois quem publicou há pouco.
export function StoriesRow({ recent = [] }){
    const stories = useLoad(() => api('/stories'), []);
    const [open, setOpen] = useState(null);
    const [seen, setSeen] = useState(readSeen);
    const groups = stories.data ? stories.data.groups : [];
    const withStory = new Set(groups.map((group) => group.business.id));
    const others = recent.filter((business) => !withStory.has(business.id));

    const markSeen = useCallback((id) => {
        setSeen((current) => {
            if(current.has(id)){
                return current;
            }
            const next = new Set(current);
            next.add(id);
            localStorage.setItem(SEEN_KEY, JSON.stringify([...next].slice(-300)));
            return next;
        });
    }, []);

    if(groups.length === 0 && others.length === 0){
        return null;
    }
    return (
        <section className="highlights card" aria-label="Stories e destaques">
            <div className="highlights__head">
                <strong>De perto</strong>
                <span className="muted">{groups.length ? 'Stories de hoje' : 'Quem publicou nas últimas 48 h'}</span>
            </div>
            <div className="hscroll hscroll--tight">
                {groups.map((group, index) => {
                    const allSeen = group.stories.every((story) => seen.has(story.id));
                    return (
                        <button key={group.business.id} className={`highlight${allSeen ? ' is-seen' : ''}`} onClick={() => setOpen(index)} aria-label={`Ver stories de ${group.business.name}${allSeen ? ' (já vistos)' : ''}`}>
                            <span className="highlight__ring">
                                <Logo src={group.business.logo_url} name={group.business.name} size={58} round />
                            </span>
                            <small>{group.business.name}</small>
                        </button>
                    );
                })}
                {others.map((business) => (
                    <Link key={business.id} to={`/c/${business.slug}`} className="highlight highlight--plain">
                        <span className="highlight__ring">
                            <Logo src={business.logo_url} name={business.name} size={58} round />
                        </span>
                        <small>{business.name}</small>
                    </Link>
                ))}
            </div>
            {open !== null && <StoryViewer groups={groups} start={open} onClose={() => setOpen(null)} onSeen={markSeen} />}
        </section>
    );
}
