// Peças pequenas usadas em todas as telas: logo, carregando, vazio, modal, filtros, estrelas...
import { useEffect, useRef } from 'react';
import {
    Armchair, Barbell, Bread, BeerBottle, Briefcase, DeviceMobile, FirstAid, Fish, ForkKnife, GraduationCap, Hammer, PawPrint, Pill,
    Scissors, ShoppingCart, Star, Storefront, TShirt, Wrench, X, WarningCircle
} from '@phosphor-icons/react';
import { initials } from '../lib/format';

const CATEGORY_ICONS = {
    supermercado: ShoppingCart,
    alimentacao: ForkKnife,
    padaria: Bread,
    peixaria: Fish,
    bar: BeerBottle,
    farmacia: Pill,
    saude: FirstAid,
    beleza: Scissors,
    moda: TShirt,
    construcao: Hammer,
    casa: Armchair,
    automotivo: Wrench,
    tecnologia: DeviceMobile,
    pet: PawPrint,
    educacao: GraduationCap,
    esporte: Barbell,
    servicos: Briefcase,
    outros: Storefront
};

export function CategoryIcon({ id, size = 20, weight = 'regular' }){
    const Icon = CATEGORY_ICONS[id] || Storefront;
    return <Icon size={size} weight={weight} aria-hidden="true" />;
}

// Logo do comércio ou foto do morador; sem imagem, mostra as iniciais.
export function Logo({ src, name, size = 44, round = false }){
    const style = { width: size, height: size, fontSize: Math.round(size * 0.36) };
    return (
        <span className={`logo${round ? ' logo--round' : ''}`} style={style} aria-hidden="true">
            {src ? <img src={src} alt="" loading="lazy" /> : initials(name)}
        </span>
    );
}

export function Loading({ label = 'Carregando' }){
    return (
        <div className="loading" role="status">
            <span className="spinner" />
            <span className="sr-only">{label}</span>
        </div>
    );
}

export function Empty({ icon: Icon, title, children }){
    return (
        <div className="empty">
            {Icon && <Icon size={34} aria-hidden="true" />}
            <strong>{title}</strong>
            {children && <p>{children}</p>}
        </div>
    );
}

export function ErrorBox({ message, onRetry }){
    return (
        <div className="empty empty--error" role="alert">
            <WarningCircle size={34} aria-hidden="true" />
            <strong>{message}</strong>
            {onRetry && <button className="btn btn--soft btn--sm" onClick={onRetry}>Tentar de novo</button>}
        </div>
    );
}

// Janela sobre a tela: sobe do rodapé no celular e fica centralizada em telas largas.
export function Modal({ title, onClose, children, wide = false }){
    const panel = useRef(null);
    useEffect(() => {
        function onKey(event){
            if(event.key === 'Escape'){
                onClose();
            }
        }
        document.addEventListener('keydown', onKey);
        document.body.classList.add('no-scroll');
        if(panel.current){
            panel.current.focus();
        }
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.classList.remove('no-scroll');
        };
    }, [onClose]);
    return (
        <div className="modal" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <div className={`modal__panel${wide ? ' modal__panel--wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
                <header className="modal__head">
                    <h2>{title}</h2>
                    <button className="icon-btn" onClick={onClose} aria-label="Fechar">
                        <X size={20} />
                    </button>
                </header>
                <div className="modal__body">{children}</div>
            </div>
        </div>
    );
}

// Filtros em "pílulas" com rolagem lateral.
export function Chips({ options, value, onChange, allLabel = 'Todos', label }){
    return (
        <div className="chips" role="group" aria-label={label}>
            {allLabel && (
                <button type="button" className={`chip${!value ? ' chip--on' : ''}`} aria-pressed={!value} onClick={() => onChange('')}>{allLabel}</button>
            )}
            {options.map((option) => (
                <button
                    key={option.id}
                    type="button"
                    className={`chip${value === option.id ? ' chip--on' : ''}`}
                    aria-pressed={value === option.id}
                    onClick={() => onChange(value === option.id && allLabel ? '' : option.id)}
                >
                    {option.name}
                </button>
            ))}
        </div>
    );
}

export function Tabs({ options, value, onChange, label }){
    const list = useRef(null);
    // Em telas estreitas as abas rolam para o lado: a aba ativa precisa ficar à vista.
    useEffect(() => {
        const strip = list.current;
        const active = strip && strip.querySelector('.tab--on');
        if(!active){
            return;
        }
        const start = active.offsetLeft;
        const end = start + active.offsetWidth;
        if(start < strip.scrollLeft){
            strip.scrollLeft = start;
        }else if(end > strip.scrollLeft + strip.clientWidth){
            strip.scrollLeft = end - strip.clientWidth;
        }
    }, [value]);
    return (
        <div className="tabs" role="tablist" aria-label={label} ref={list}>
            {options.map((option) => (
                <button
                    key={option.id}
                    type="button"
                    role="tab"
                    aria-selected={value === option.id}
                    className={`tab${value === option.id ? ' tab--on' : ''}`}
                    onClick={() => onChange(option.id)}
                >
                    {option.name}
                </button>
            ))}
        </div>
    );
}

export function Stars({ value, onChange, size = 18 }){
    const rounded = Math.round(value || 0);
    if(!onChange){
        return (
            <span className="stars" aria-label={`Nota ${value || 0} de 5`}>
                {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} size={size} weight={star <= rounded ? 'fill' : 'regular'} aria-hidden="true" />
                ))}
            </span>
        );
    }
    return (
        <span className="stars stars--input" role="radiogroup" aria-label="Sua nota">
            {[1, 2, 3, 4, 5].map((star) => (
                <button key={star} type="button" role="radio" aria-checked={star === rounded} aria-label={`${star} de 5`} onClick={() => onChange(star)}>
                    <Star size={size} weight={star <= rounded ? 'fill' : 'regular'} />
                </button>
            ))}
        </span>
    );
}

export function Field({ label, hint, children }){
    return (
        <label className="field">
            <span className="field__label">{label}</span>
            {children}
            {hint && <span className="field__hint">{hint}</span>}
        </label>
    );
}

export function PageHead({ eyebrow, title, subtitle, children }){
    return (
        <header className="page-head">
            <div>
                {eyebrow && <p className="eyebrow">{eyebrow}</p>}
                <h1>{title}</h1>
                {subtitle && <p className="page-head__sub">{subtitle}</p>}
            </div>
            {children}
        </header>
    );
}
