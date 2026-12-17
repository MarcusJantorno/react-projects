import { Link } from 'react-router-dom';
import { ArrowRight, CaretRight, MapTrifold, Megaphone, Phone, Storefront, Tag, Ticket } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { plural, timeAgo } from '../lib/format';
import { AdCard, BusinessRow, OfferCard } from '../components/cards';
import { ErrorBox, Loading, PageHead } from '../components/ui';

// Números de emergência e serviços públicos de uso geral.
const PHONES = [
    { number: '190', name: 'Polícia Militar' },
    { number: '192', name: 'SAMU' },
    { number: '193', name: 'Bombeiros' },
    { number: '199', name: 'Defesa Civil' },
    { number: '180', name: 'Atendimento à Mulher' },
    { number: '181', name: 'Disque-Denúncia' },
    { number: '156', name: 'Prefeitura de Vitória' },
    { number: '188', name: 'CVV · Apoio emocional' }
];

function SectionHead({ eyebrow, title, to, linkLabel = 'Ver tudo' }){
    return (
        <div className="section-head">
            <div>
                {eyebrow && <p className="eyebrow">{eyebrow}</p>}
                <h2>{title}</h2>
            </div>
            {to && <Link to={to} className="link">{linkLabel} <CaretRight size={14} aria-hidden="true" /></Link>}
        </div>
    );
}

export function Hub(){
    const { meta, businesses } = useApp();
    const hub = useLoad(() => api('/hub'), []);
    const ads = useLoad(() => api('/ads/active'), []);

    if(hub.loading){
        return <Loading />;
    }
    if(hub.error){
        return <ErrorBox message={hub.error} onRetry={hub.reload} />;
    }
    const { counts, bairros, offers, notices, newest } = hub.data;
    const sponsored = ads.data ? ads.data.ads : [];
    const noticeNames = Object.fromEntries(meta.notice_categories.map((category) => [category.id, category.name]));

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Seu bairro, conectado" title="Seu ponto de encontro." subtitle={`Comércio, ofertas e avisos da ${meta.app.region}.`} />

            <ul className="stats" aria-label="Números de hoje">
                <li><strong>{counts.businesses}</strong> {counts.businesses === 1 ? 'comércio no mapa' : 'comércios no mapa'}</li>
                <li><strong>{counts.offers}</strong> {counts.offers === 1 ? 'oferta hoje' : 'ofertas hoje'}</li>
                <li><strong>{bairros.length}</strong> bairros</li>
            </ul>

            <nav className="shortcuts" aria-label="Atalhos">
                <Link to="/ofertas" className="shortcut card">
                    <Tag size={26} aria-hidden="true" />
                    <strong>Ofertas do dia</strong>
                    <span>Compare os preços</span>
                </Link>
                <Link to="/mapa" className="shortcut card">
                    <MapTrifold size={26} aria-hidden="true" />
                    <strong>Mapa do comércio</strong>
                    <span>Explore a região</span>
                </Link>
                <Link to="/mural" className="shortcut card">
                    <Megaphone size={26} aria-hidden="true" />
                    <strong>Mural</strong>
                    <span>{plural(counts.notices, 'aviso', 'avisos')}</span>
                </Link>
                <Link to="/cupons" className="shortcut card">
                    <Ticket size={26} aria-hidden="true" />
                    <strong>Cupons</strong>
                    <span>{plural(counts.coupons, 'disponível', 'disponíveis')}</span>
                </Link>
            </nav>

            {sponsored.length > 0 && (
                <section>
                    <SectionHead eyebrow="Em destaque" title="Aproveite hoje" />
                    <div className="hscroll">
                        {sponsored.map((ad) => <AdCard key={ad.id} ad={ad} compact />)}
                    </div>
                </section>
            )}

            {offers.length > 0 && (
                <section>
                    <SectionHead eyebrow="Supermercados" title="Ofertas de hoje" to="/ofertas" />
                    <div className="hscroll">
                        {offers.map((offer) => <OfferCard key={offer.id} offer={offer} />)}
                    </div>
                </section>
            )}

            <section>
                <SectionHead eyebrow="Diretório do bairro" title="De onde vamos partir?" to="/mapa" linkLabel="Abrir mapa" />
                <div className="bairros">
                    {bairros.map((bairro) => (
                        <Link key={bairro.name} to={`/mapa?bairro=${encodeURIComponent(bairro.name)}`} className="bairro card">
                            <strong>{bairro.name}</strong>
                            <small>{plural(bairro.total, 'comércio', 'comércios')}</small>
                        </Link>
                    ))}
                </div>
            </section>

            {newest.length > 0 && (
                <section>
                    <SectionHead eyebrow="Comércio local" title="Novos no mapa" to="/mapa" />
                    <div className="stack stack--sm">
                        {newest.slice(0, 4).map((business) => <BusinessRow key={business.id} business={business} />)}
                    </div>
                </section>
            )}

            {notices.length > 0 && (
                <section>
                    <SectionHead eyebrow="Comunidade" title="No mural" to="/mural" />
                    <div className="stack stack--sm">
                        {notices.map((notice) => (
                            <Link key={notice.id} to="/mural" className="mini-notice card">
                                <span className="tag">{noticeNames[notice.category]}</span>
                                <strong>{notice.title}</strong>
                                <small className="muted">{notice.bairro ? `${notice.bairro} · ` : ''}{timeAgo(notice.created_at)}</small>
                            </Link>
                        ))}
                    </div>
                </section>
            )}

            <section className="cta card">
                <Storefront size={30} aria-hidden="true" />
                <div>
                    <h2>Tem um comércio na região?</h2>
                    <p className="muted">Apareça no mapa de graça e assine um plano para publicar novidades, ofertas e cupons.</p>
                </div>
                {businesses.length > 0 ? (
                    <Link to="/painel" className="btn">Abrir meu painel <ArrowRight size={18} aria-hidden="true" /></Link>
                ) : (
                    <Link to="/planos" className="btn">Conhecer os planos <ArrowRight size={18} aria-hidden="true" /></Link>
                )}
            </section>

            <section>
                <SectionHead eyebrow="Utilidade pública" title="Telefones úteis" />
                <div className="phones">
                    {PHONES.map((phone) => (
                        <a key={phone.number} href={`tel:${phone.number}`} className="phone card">
                            <Phone size={18} aria-hidden="true" />
                            <strong>{phone.number}</strong>
                            <span>{phone.name}</span>
                        </a>
                    ))}
                </div>
            </section>
        </div>
    );
}
