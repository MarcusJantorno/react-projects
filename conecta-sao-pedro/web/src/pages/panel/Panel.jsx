import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { Crown, Storefront, Warning } from '@phosphor-icons/react';
import { useActiveBusiness, useApp } from '../../lib/app';
import { dateBR } from '../../lib/format';
import { Empty, Logo } from '../../components/ui';
import { PanelAds } from './PanelAds';
import { PanelBilling } from './PanelBilling';
import { PanelCatalog } from './PanelCatalog';
import { PanelCoupons } from './PanelCoupons';
import { PanelHome } from './PanelHome';
import { PanelOffers } from './PanelOffers';
import { PanelPosts } from './PanelPosts';
import { PanelProfile } from './PanelProfile';

const SECTIONS = [
    { to: '/painel', label: 'Resumo', end: true },
    { to: '/painel/publicar', label: 'Publicar' },
    { to: '/painel/catalogo', label: 'Catálogo' },
    { to: '/painel/ofertas', label: 'Ofertas do dia' },
    { to: '/painel/anuncios', label: 'Anúncios' },
    { to: '/painel/cupons', label: 'Cupons' },
    { to: '/painel/plano', label: 'Plano' },
    { to: '/painel/perfil', label: 'Perfil' }
];

// Faixa no topo do painel com a situação do plano.
function PlanBanner({ subscription }){
    if(!subscription){
        return (
            <Link to="/painel/plano" className="notice notice--warn notice--link">
                <Crown size={22} aria-hidden="true" />
                <span><strong>Sem plano ativo.</strong> Seu comércio já aparece no mapa. Assine para publicar no feed.</span>
            </Link>
        );
    }
    if(!subscription.active){
        return (
            <Link to="/painel/plano" className="notice notice--danger notice--link">
                <Warning size={22} aria-hidden="true" />
                <span><strong>Seu plano venceu em {dateBR(subscription.current_period_end)}.</strong> Renove para voltar a publicar.</span>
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
        <div className="stack stack--lg">
            <header className="panel-head">
                <Logo src={business.logo_url} name={business.name} size={56} />
                <div>
                    <p className="eyebrow">Painel do comércio</p>
                    <h1>{business.name}</h1>
                    <Link className="link" to={`/c/${business.slug}`}>Ver perfil público</Link>
                </div>
            </header>

            {businesses.length > 1 && (
                <label className="field">
                    <span className="field__label">Comércio que você está administrando</span>
                    <select className="input" value={business.id} onChange={(event) => choose(event.target.value)}>
                        {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                </label>
            )}

            {business.status !== 'active' && (
                <p className="notice notice--danger">
                    <Warning size={22} aria-hidden="true" />
                    <span><strong>{business.status === 'pending' ? 'Cadastro em análise.' : 'Comércio suspenso.'}</strong> Fale com a administração do aplicativo.</span>
                </p>
            )}
            <PlanBanner subscription={business.subscription} />

            <nav className="subnav" aria-label="Seções do painel">
                {SECTIONS.map((section) => (
                    <NavLink key={section.to} to={section.to} end={section.end} className={({ isActive }) => `chip${isActive ? ' chip--on' : ''}`}>
                        {section.label}
                    </NavLink>
                ))}
            </nav>

            {/* A chave troca tudo de uma vez quando o comerciante escolhe outro comércio. */}
            <div key={business.id}>
                <Routes>
                    <Route index element={<PanelHome business={business} />} />
                    <Route path="publicar" element={<PanelPosts business={business} />} />
                    <Route path="catalogo" element={<PanelCatalog business={business} />} />
                    <Route path="ofertas" element={<PanelOffers business={business} />} />
                    <Route path="anuncios" element={<PanelAds business={business} />} />
                    <Route path="cupons" element={<PanelCoupons business={business} />} />
                    <Route path="plano" element={<PanelBilling business={business} onChanged={refresh} />} />
                    <Route path="perfil" element={<PanelProfile business={business} onChanged={refresh} />} />
                </Routes>
            </div>
        </div>
    );
}
