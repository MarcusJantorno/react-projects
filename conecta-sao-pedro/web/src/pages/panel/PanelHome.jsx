import { Link } from 'react-router-dom';
import { ChatCircle, DownloadSimple, Eye, Heart, Megaphone, NavigationArrow, Newspaper, QrCode, Receipt, ShoppingBag, Tag, Ticket, Users, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { dateBR, money, plural } from '../../lib/format';
import { ErrorBox, Loading } from '../../components/ui';
import { BarChart, ViewsChart } from '../../components/ViewsChart';

function Stat({ icon: Icon, value, label }){
    return (
        <li className="stat card">
            <Icon size={20} aria-hidden="true" />
            <strong>{value.toLocaleString('pt-BR')}</strong>
            <span>{label}</span>
        </li>
    );
}

// Vendas pelo aplicativo: pedidos esperando resposta, faturamento e o que mais sai.
function Sales({ business }){
    const sales = useLoad(() => api(`/orders/sales?business_id=${business.id}`), [business.id]);
    if(!sales.data){
        return null;
    }
    const { new_orders: waiting, totals, average_ticket_cents: ticket, series, top } = sales.data;

    if(totals.month.orders === 0 && waiting === 0){
        return (
            <Link to="/painel/catalogo" className="cta card">
                <ShoppingBag size={28} aria-hidden="true" />
                <div>
                    <h2>Venda pelo aplicativo</h2>
                    <p className="muted">Cadastre seus produtos no catálogo: os clientes fazem o pedido pelo aplicativo e você acompanha tudo aqui.</p>
                </div>
                <span className="btn btn--sm">Montar catálogo</span>
            </Link>
        );
    }

    return (
        <section className="stack">
            <h2 className="section-title">Vendas pelo aplicativo</h2>
            {waiting > 0 && (
                <Link to="/painel/pedidos" className="notice notice--warn notice--link">
                    <Receipt size={22} aria-hidden="true" />
                    <span><strong>{plural(waiting, 'pedido novo', 'pedidos novos')}</strong> esperando a sua resposta.</span>
                    <span className="btn btn--sm">Ver pedidos</span>
                </Link>
            )}
            <ul className="stat-grid">
                <li className="stat card"><strong>{money(totals.today.cents)}</strong><span>Hoje · {plural(totals.today.orders, 'pedido', 'pedidos')}</span></li>
                <li className="stat card"><strong>{money(totals.week.cents)}</strong><span>7 dias · {plural(totals.week.orders, 'pedido', 'pedidos')}</span></li>
                <li className="stat card"><strong>{money(totals.month.cents)}</strong><span>30 dias · {plural(totals.month.orders, 'pedido', 'pedidos')}</span></li>
                <li className="stat card"><strong>{money(ticket)}</strong><span>Valor médio por pedido</span></li>
            </ul>
            <BarChart
                title="Vendas por dia"
                subtitle="Últimos 14 dias · pedidos aceitos pela loja"
                items={series.map((item) => ({
                    key: item.day,
                    label: dateBR(item.day).slice(0, 5),
                    value: item.cents / 100,
                    tip: [money(item.cents), dateBR(item.day), plural(item.orders, 'pedido', 'pedidos')],
                    aria: `${dateBR(item.day)}: ${money(item.cents)} em ${plural(item.orders, 'pedido', 'pedidos')}`
                }))}
                formatTick={(value) => `R$ ${value.toLocaleString('pt-BR')}`}
                formatValue={(value) => money(Math.round(value * 100))}
                tableHead={['Dia', 'Pedidos', 'Vendas']}
                tableRows={[...series].reverse().map((item) => [dateBR(item.day), item.orders, money(item.cents)])}
            />
            {top.length > 0 && (
                <div className="card top-list">
                    <h3>Mais vendidos em 30 dias</h3>
                    <ol>
                        {top.map((item) => (
                            <li key={item.name}>
                                <span>{item.name}</span>
                                <small className="muted">{plural(item.quantity, 'unidade', 'unidades')}</small>
                                <strong>{money(item.cents)}</strong>
                            </li>
                        ))}
                    </ol>
                </div>
            )}
        </section>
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
            <Sales business={business} />

            <section>
                <h2 className="section-title">Visitas nos últimos 30 dias</h2>
                <ul className="stat-grid">
                    <Stat icon={Eye} value={totals.view} label="Visitas ao perfil" />
                    <Stat icon={WhatsappLogo} value={totals.whatsapp} label="Cliques no WhatsApp" />
                    <Stat icon={NavigationArrow} value={totals.route} label="Pedidos de rota" />
                    <Stat icon={ShoppingBag} value={totals.order} label="Pedidos (app e WhatsApp)" />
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
                    <Link to="/painel/pedidos" className="shortcut card">
                        <Receipt size={26} aria-hidden="true" />
                        <strong>Pedidos</strong>
                        <span>Aceitar, preparar e concluir</span>
                    </Link>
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
