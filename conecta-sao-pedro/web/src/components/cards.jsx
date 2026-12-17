// Cartões reutilizados em várias telas: anúncio patrocinado, oferta, comércio e cupom.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CaretRight, Check, Motorcycle, Plus, SealCheck, Star, Ticket, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoginGuard } from '../lib/app';
import { dateBR, discount, money, openStatus, whatsappLink } from '../lib/format';
import { Logo } from './ui';

// Anúncio pago. Conta uma impressão por sessão quando metade do cartão aparece na tela, e cada toque no botão.
// Com "preview" é só a amostra do painel do comerciante: não conta nada e o botão não leva a lugar nenhum.
export function AdCard({ ad, compact = false, preview = false }){
    const { meta } = useApp();
    const element = useRef(null);

    useEffect(() => {
        const key = `csp_ad_${ad.id}`;
        if(preview || sessionStorage.getItem(key) || !element.current){
            return undefined;
        }
        const observer = new IntersectionObserver((entries) => {
            if(entries[0].isIntersecting){
                sessionStorage.setItem(key, '1');
                api(`/ads/${ad.id}/impression`, { method: 'POST' }).catch(() => {});
                observer.disconnect();
            }
        }, { threshold: 0.5 });
        observer.observe(element.current);
        return () => observer.disconnect();
    }, [ad.id, preview]);

    function countClick(){
        api(`/ads/${ad.id}/click`, { method: 'POST' }).catch(() => {});
    }

    const toWhatsapp = ad.cta === 'whatsapp' && ad.business_whatsapp;
    const message = `Olá! Vi o anúncio "${ad.title}" no ${meta.app.name}.`;

    return (
        <article className={`ad card${compact ? ' ad--compact' : ''}`} ref={element}>
            {ad.image_url && <img className="ad__image" src={ad.image_url} alt="" loading="lazy" />}
            <div className="ad__body">
                <p className="ad__label">Patrocinado · {ad.business_name}</p>
                <h3>{ad.title}</h3>
                {ad.text && <p className="muted">{ad.text}</p>}
                {preview ? (
                    <span className="btn btn--sm">{ad.cta === 'whatsapp' ? 'Chamar no WhatsApp' : 'Ver o comércio'}</span>
                ) : toWhatsapp ? (
                    <a className="btn btn--sm" href={whatsappLink(ad.business_whatsapp, message)} target="_blank" rel="noreferrer" onClick={countClick}>
                        <WhatsappLogo size={18} aria-hidden="true" /> Chamar no WhatsApp
                    </a>
                ) : (
                    <Link className="btn btn--sm" to={`/c/${ad.business_slug}`} onClick={countClick}>Ver o comércio</Link>
                )}
            </div>
        </article>
    );
}

export function OfferCard({ offer, onAdd, added = false, showStore = true }){
    const off = discount(offer.price_cents, offer.old_price_cents);
    return (
        <article className="offer card">
            <div className="offer__flags">
                {off && <span className="offer__off">-{off}%</span>}
                {offer.best_price && <span className="offer__best">Menor preço</span>}
            </div>
            <h3>{offer.product}</h3>
            <p className="offer__price">
                <strong>{money(offer.price_cents)}</strong>
                <small>/{offer.unit}</small>
            </p>
            {offer.old_price_cents ? <s className="offer__old">{money(offer.old_price_cents)}</s> : <span className="offer__old">&nbsp;</span>}
            {showStore && (
                <Link to={`/c/${offer.business_slug}`} className="offer__store">
                    <Logo src={offer.business_logo} name={offer.business_name} size={22} />
                    <span>{offer.business_name}</span>
                </Link>
            )}
            {onAdd && (
                <button className={`btn btn--sm btn--block ${added ? 'btn--ghost' : 'btn--soft'}`} onClick={() => onAdd(offer)} aria-pressed={added}>
                    {added ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                    {added ? 'Na lista' : 'Pôr na lista'}
                </button>
            )}
        </article>
    );
}

export function BusinessRow({ business }){
    const { categoryName } = useApp();
    const status = openStatus(business.hours);
    return (
        <Link to={`/c/${business.slug}`} className="biz card">
            <Logo src={business.logo_url} name={business.name} size={52} />
            <span className="biz__info">
                <strong>
                    {business.name}
                    {business.verified && <SealCheck size={16} weight="fill" className="verified" aria-label="Comércio verificado" />}
                </strong>
                <small>{categoryName(business.category)} · {business.bairro}</small>
                <small className="biz__meta">
                    {business.rating && (
                        <span className="biz__rating"><Star size={13} weight="fill" aria-hidden="true" /> {String(business.rating).replace('.', ',')} ({business.reviews_count})</span>
                    )}
                    {status && <span className={status.open ? 'is-open' : 'is-closed'}>{status.open ? 'Aberto agora' : 'Fechado'}</span>}
                    {business.delivery && <span><Motorcycle size={14} aria-hidden="true" /> Entrega</span>}
                </small>
            </span>
            {business.subscriber && <span className="tag tag--accent">Assinante</span>}
            <CaretRight size={18} className="muted" aria-hidden="true" />
        </Link>
    );
}

// Cupom: o morador toca em "Pegar cupom" e recebe um código só dele para mostrar no balcão.
export function CouponCard({ coupon, showStore = true }){
    const { toast } = useApp();
    const guard = useLoginGuard();
    const [code, setCode] = useState(coupon.my_code || coupon.code || null);
    const [busy, setBusy] = useState(false);
    const used = Boolean(coupon.my_used_at || coupon.used_at);

    function claim(){
        guard(async () => {
            setBusy(true);
            try{
                const data = await api(`/coupons/${coupon.id}/claim`, { method: 'POST' });
                setCode(data.code);
                toast('Cupom garantido! Mostre o código no balcão.');
            }catch(error){
                toast(error.message, 'error');
            }
            setBusy(false);
        });
    }

    return (
        <article className={`coupon card${used ? ' is-used' : ''}`}>
            <div className="coupon__info">
                <Ticket size={22} aria-hidden="true" />
                <div>
                    <h3>{coupon.title}</h3>
                    {coupon.description && <p className="muted">{coupon.description}</p>}
                    <p className="coupon__meta">
                        {showStore && <Link to={`/c/${coupon.business_slug}`}>{coupon.business_name}</Link>}
                        <span>Válido até {dateBR(coupon.valid_until)}</span>
                    </p>
                </div>
            </div>
            <div className="coupon__action">
                {code ? (
                    <div className="coupon__code">
                        <small>{used ? 'Cupom usado' : 'Seu código'}</small>
                        <strong>{code}</strong>
                    </div>
                ) : coupon.sold_out ? (
                    <span className="tag">Esgotado</span>
                ) : (
                    <button className="btn btn--sm" onClick={claim} disabled={busy}>Pegar cupom</button>
                )}
            </div>
        </article>
    );
}
