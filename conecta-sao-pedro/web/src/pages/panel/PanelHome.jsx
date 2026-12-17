import { Link } from 'react-router-dom';
import { ChatCircle, Eye, Heart, Megaphone, NavigationArrow, Newspaper, Tag, Ticket, Users, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useLoad } from '../../lib/app';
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
                </ul>
            </section>

            <ViewsChart series={series} />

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
