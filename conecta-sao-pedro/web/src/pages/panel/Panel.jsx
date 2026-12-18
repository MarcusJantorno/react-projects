import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { ChartLineUp, Crown, Megaphone, Newspaper, Receipt, ShoppingBag, Storefront, Tag, Ticket, Warning } from '@phosphor-icons/react';
import { useActiveBusiness, useApp } from '../../lib/app';
import { dateBR } from '../../lib/format';
import { Empty, Logo } from '../../components/ui';
import { PanelAds } from './PanelAds';
import { PanelBilling } from './PanelBilling';
import { PanelCatalog } from './PanelCatalog';
import { PanelCoupons } from './PanelCoupons';
import { PanelHome } from './PanelHome';
import { PanelOffers } from './PanelOffers';
import { PanelOrders } from './PanelOrders';
import { PanelPosts } from './PanelPosts';
import { PanelProfile } from './PanelProfile';

// Menu do painel de controle da loja: no computador vira uma coluna lateral, no celular uma faixa que rola.
const GROUPS = [
    { title: 'Visão geral', items: [
        { to: '/painel', label: 'Resumo', icon: ChartLineUp, end: true }
    ] },
    { title: 'Vender', items: [
        { to: '/painel/pedidos', label: 'Pedidos', icon: Receipt, badge: true },
        { to: '/painel/catalogo', label: 'Catálogo', icon: ShoppingBag },
        { to: '/painel/ofertas', label: 'Ofertas do dia', icon: Tag },
        { to: '/painel/cupons', label: 'Cupons', icon: Ticket }
    ] },
    { title: 'Anunciar', items: [
        { to: '/painel/publicar', label: 'Publicar e stories', icon: Newspaper },
        { to: '/painel/anuncios', label: 'Anúncios', icon: Megaphone }
    ] },
    { title: 'Minha loja', items: [
        { to: '/painel/perfil', label: 'Perfil e vendas', icon: Storefront },
        { to: '/painel/plano', label: 'Plano', icon: Crown }
    ] }
];

// Faixa no topo do painel com a situação do plano.
function PlanBanner({ subscription }){
    if(!subscription){
        return (
            <Link to="/painel/plano" className="notice notice--warn notice--link">
                <Crown size={22} aria-hidden="true" />
                <span><strong>Sem plano ativo.</strong> Sua loja já aparece no mapa. Assine para publicar, anunciar no feed e vender pelo aplicativo.</span>
            </Link>
        );
    }
    if(!subscription.active){
        return (
            <Link to="/painel/plano" className="notice notice--danger notice--link">
                <Warning size={22} aria-hidden="true" />
                <span><strong>Seu plano venceu em {dateBR(subscription.current_period_end)}.</strong> Renove para voltar a publicar e a receber pedidos.</span>
            </Link>
        );
    }
    if(subscription.days_left <= 5){
        return (
            <Link to="/painel/plano" className="notice notice--warn notice--link">
                <Warning size={22} aria-hidden="true" />
                <span><strong>Seu plano vence em {subscription.days_left} {subscription.days_left === 1 ? 'dia' : 'dias'}.</strong> Renove pelo Pix e não fique fora do feed.</span>
            </Link>
        );
    }
    return (
        <p className="notice notice--ok">
            <Crown size={22} aria-hidden="true" />
            <span><strong>{subscription.plan_name}{subscription.is_trial ? ' (teste grátis)' : ''}</strong> ativo até {dateBR(subscription.current_period_end)}.</span>
        </p>
    );
}

export default function Panel(){
    const { refresh } = useApp();
    const { business, businesses, choose } = useActiveBusiness();

    if(!business){
        return (
            <Empty icon={Storefront} title="Você ainda não tem um comércio cadastrado">
                <Link className="btn btn--sm" to="/comercio/novo">Cadastrar meu comércio</Link>
            </Empty>
        );
    }

    return (
        <div className="cp">
            <aside className="cp__side">
                <header className="cp__store">
                    <Logo src={business.logo_url} name={business.name} size={52} />
                    <div>
                        <p className="eyebrow">Painel de controle</p>
                        <h1>{business.name}</h1>
                        <Link className="link" to={`/c/${business.slug}`}>Ver perfil público</Link>
                    </div>
                </header>

                {businesses.length > 1 && (
                    <label className="field">
                        <span className="field__label">Loja que você está administrando</span>
                        <select className="input" value={business.id} onChange={(event) => choose(event.target.value)}>
                            {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                    </label>
                )}

                <nav className="cp__nav" aria-label="Seções do painel">
                    {GROUPS.map((group) => (
                        <div className="cp__group" key={group.title}>
                            <p className="cp__group-title">{group.title}</p>
                            {group.items.map((item) => (
                                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `cp__link${isActive ? ' is-active' : ''}`}>
                                    <item.icon size={20} aria-hidden="true" />
                                    <span>{item.label}</span>
                                    {item.badge && business.new_orders > 0 && (
                                        <span className="cp__badge" aria-label={`${business.new_orders} ${business.new_orders === 1 ? 'pedido novo' : 'pedidos novos'}`}>{business.new_orders}</span>
                                    )}
                                </NavLink>
                            ))}
                        </div>
                    ))}
                </nav>
            </aside>

            <div className="cp__main stack stack--lg">
                {business.status !== 'active' && (
                    <p className="notice notice--danger">
                        <Warning size={22} aria-hidden="true" />
                        <span><strong>{business.status === 'pending' ? 'Cadastro em análise.' : 'Comércio suspenso.'}</strong> Fale com a administração do aplicativo.</span>
                    </p>
                )}
                <PlanBanner subscription={business.subscription} />

                {/* A chave troca tudo de uma vez quando o comerciante escolhe outra loja. */}
                <div key={business.id}>
                    <Routes>
                        <Route index element={<PanelHome business={business} />} />
                        <Route path="pedidos" element={<PanelOrders business={business} onChanged={refresh} />} />
                        <Route path="catalogo" element={<PanelCatalog business={business} />} />
                        <Route path="ofertas" element={<PanelOffers business={business} />} />
                        <Route path="cupons" element={<PanelCoupons business={business} />} />
                        <Route path="publicar" element={<PanelPosts business={business} />} />
                        <Route path="anuncios" element={<PanelAds business={business} />} />
                        <Route path="plano" element={<PanelBilling business={business} onChanged={refresh} />} />
                        <Route path="perfil" element={<PanelProfile business={business} onChanged={refresh} />} />
                    </Routes>
                </div>
            </div>
        </div>
    );
}
