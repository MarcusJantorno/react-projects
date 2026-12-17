import { Link } from 'react-router-dom';
import { ChatCircle, DownloadSimple, Eye, Heart, Megaphone, NavigationArrow, Newspaper, QrCode, ShoppingBag, Tag, Ticket, Users, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { ErrorBox, Loading } from '../../components/ui';
import { ViewsChart } from '../../components/ViewsChart';

function Stat({ icon: Icon, value, label }){
    return (
        <li className="stat card">
            <Icon size={20} aria-hidden="true" />
            <strong>{value.toLocaleString('pt-BR')}</strong>
            <span>{label}</span>
        </li>
    );
}

// QR Code do perfil, para imprimir e colar no balcão ou na vitrine.
function ShareCard({ business }){
    const { toast } = useApp();
    const share = useLoad(() => api(`/businesses/${business.id}/qrcode`), [business.id]);
    if(!share.data){
        return null;
    }

    async function copy(){
        try{
            await navigator.clipboard.writeText(share.data.url);
            toast('Link do perfil copiado.');
        }catch{
            toast('Não deu para copiar. Selecione o link e copie.', 'error');
        }
    }

    return (
        <section className="share card">
            <img src={share.data.qr} alt={`QR Code que abre o perfil de ${business.name}`} />
            <div>
                <h2><QrCode size={22} aria-hidden="true" /> Divulgue seu perfil</h2>
                <p className="muted">Imprima o QR Code e coloque no balcão ou na vitrine: o cliente aponta a câmera e cai direto no seu perfil.</p>
                <p className="share__url">{share.data.url}</p>
                <div className="row row--wrap">
                    <a className="btn btn--sm" href={share.data.qr} download={`qrcode-${business.slug}.png`}><DownloadSimple size={18} aria-hidden="true" /> Baixar QR Code</a>
                    <button className="btn btn--ghost btn--sm" onClick={copy}>Copiar link</button>
                </div>
            </div>
        </section>
    );
}

export function PanelHome({ business }){
    const stats = useLoad(() => api(`/businesses/${business.id}/stats`), [business.id]);

    if(stats.loading){
        return <Loading />;
    }
    if(stats.error){
        return <ErrorBox message={stats.error} onRetry={stats.reload} />;
    }
    const { totals, counts, series } = stats.data;

    return (
        <div className="stack stack--lg">
            <section>
                <h2 className="section-title">Últimos 30 dias</h2>
                <ul className="stat-grid">
                    <Stat icon={Eye} value={totals.view} label="Visitas ao perfil" />
                    <Stat icon={WhatsappLogo} value={totals.whatsapp} label="Cliques no WhatsApp" />
                    <Stat icon={NavigationArrow} value={totals.route} label="Pedidos de rota" />
                    <Stat icon={ShoppingBag} value={totals.order} label="Pedidos pelo WhatsApp" />
                </ul>
            </section>

            <ViewsChart series={series} />

            <ShareCard business={business} />

            <section>
                <h2 className="section-title">Desde o começo</h2>
                <ul className="stat-grid">
                    <Stat icon={Users} value={counts.followers} label="Seguidores" />
                    <Stat icon={Newspaper} value={counts.posts} label="Publicações" />
                    <Stat icon={Heart} value={counts.likes} label="Curtidas" />
                    <Stat icon={ChatCircle} value={counts.comments} label="Comentários" />
                    <Stat icon={Ticket} value={counts.coupons_claimed} label="Cupons retirados" />
                </ul>
            </section>

            <section>
                <h2 className="section-title">O que você quer fazer?</h2>
                <nav className="shortcuts" aria-label="Ações do painel">
                    <Link to="/painel/publicar" className="shortcut card">
                        <Newspaper size={26} aria-hidden="true" />
                        <strong>Publicar no feed</strong>
                        <span>Foto e texto para os vizinhos</span>
                    </Link>
                    <Link to="/painel/catalogo" className="shortcut card">
                        <ShoppingBag size={26} aria-hidden="true" />
                        <strong>Catálogo</strong>
                        <span>Pedidos pelo WhatsApp</span>
                    </Link>
                    <Link to="/painel/ofertas" className="shortcut card">
                        <Tag size={26} aria-hidden="true" />
                        <strong>Ofertas do dia</strong>
                        <span>Envie as promoções em lote</span>
                    </Link>
                    <Link to="/painel/anuncios" className="shortcut card">
                        <Megaphone size={26} aria-hidden="true" />
                        <strong>Anunciar</strong>
                        <span>Destaque pago por veiculação</span>
                    </Link>
                    <Link to="/painel/cupons" className="shortcut card">
                        <Ticket size={26} aria-hidden="true" />
                        <strong>Cupons</strong>
                        <span>Crie e dê baixa no balcão</span>
                    </Link>
                </nav>
            </section>
        </div>
    );
}
