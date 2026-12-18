import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
    Bell, BookmarkSimple, ChartLineUp, Crown, DeviceMobile, House, List, MagnifyingGlass, MapTrifold, Megaphone, Newspaper, PushPin, Receipt,
    ShieldCheck, SignOut, Storefront, Tag, Ticket, UserCircle, X
} from '@phosphor-icons/react';
import { useApp } from '../lib/app';
import { useInstall } from '../lib/install';
import { Logo } from './ui';

const TABS = [
    { to: '/', label: 'Início', icon: House, end: true },
    { to: '/feed', label: 'Feed', icon: Newspaper },
    { to: '/ofertas', label: 'Ofertas', icon: Tag },
    { to: '/mapa', label: 'Mapa', icon: MapTrifold },
    { to: '/mural', label: 'Mural', icon: Megaphone }
];

export function Brand(){
    const { meta } = useApp();
    const [first, ...rest] = meta.app.name.split(' ');
    return (
        <Link to="/" className="brand" aria-label={`${meta.app.name}: início`}>
            <img src="/favicon.svg" alt="" width="38" height="38" />
            <span>{first} <b>{rest.join(' ')}</b></span>
        </Link>
    );
}

function Drawer({ onClose }){
    const { user, businesses, signOut, toast } = useApp();
    const { canPrompt, standalone, ios, install } = useInstall();
    const navigate = useNavigate();

    useEffect(() => {
        function onKey(event){
            if(event.key === 'Escape'){
                onClose();
            }
        }
        document.addEventListener('keydown', onKey);
        document.body.classList.add('no-scroll');
        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.classList.remove('no-scroll');
        };
    }, [onClose]);

    function leave(){
        signOut();
        onClose();
        toast('Você saiu da sua conta.');
        navigate('/');
    }

    async function onInstall(){
        if(canPrompt){
            await install();
        }else if(ios){
            toast('No iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início".', 'info');
        }else{
            toast('Abra o menu do navegador e escolha "Instalar aplicativo" ou "Adicionar à tela inicial".', 'info');
        }
    }

    return (
        <div className="drawer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <aside className="drawer__panel" role="dialog" aria-modal="true" aria-label="Menu">
                <header className="drawer__head">
                    {user ? (
                        <div className="drawer__user">
                            <Logo src={user.avatar_url} name={user.name} size={48} round />
                            <span>
                                <strong>{user.name}</strong>
                                <small>{user.email}</small>
                            </span>
                        </div>
                    ) : (
                        <div className="drawer__user">
                            <span>
                                <strong>Você está como visitante</strong>
                                <small>Entre para curtir, comentar e pegar cupons.</small>
                            </span>
                        </div>
                    )}
                    <button className="icon-btn" onClick={onClose} aria-label="Fechar menu">
                        <X size={22} />
                    </button>
                </header>

                {!user && (
                    <div className="drawer__auth">
                        <Link className="btn btn--block" to="/entrar">Entrar</Link>
                        <Link className="btn btn--ghost btn--block" to="/cadastro">Criar conta grátis</Link>
                    </div>
                )}

                <nav className="drawer__nav" aria-label="Menu">
                    {user && <Link to="/conta"><UserCircle size={22} /> Minha conta</Link>}
                    {user && <Link to="/notificacoes"><Bell size={22} /> Notificações</Link>}
                    {user && <Link to="/pedidos"><Receipt size={22} /> Meus pedidos</Link>}
                    <Link to="/cupons"><Ticket size={22} /> Cupons de desconto</Link>
                    {user && <Link to="/feed?aba=salvos"><BookmarkSimple size={22} /> Publicações salvas</Link>}
                    <hr />
                    {businesses.length > 0 ? (
                        <Link to="/painel"><ChartLineUp size={22} /> Painel de controle da loja</Link>
                    ) : (
                        <Link to="/comercio/novo"><Storefront size={22} /> Cadastrar meu comércio</Link>
                    )}
                    <Link to="/comercio/novo?indicar=1"><PushPin size={22} /> Indicar um comércio do bairro</Link>
                    <Link to="/planos"><Crown size={22} /> Planos e anúncios</Link>
                    {user && user.role === 'admin' && <Link to="/admin"><ShieldCheck size={22} /> Administração</Link>}
                    <hr />
                    {!standalone && (
                        <button onClick={onInstall}><DeviceMobile size={22} /> Instalar aplicativo</button>
                    )}
                    {user && <button onClick={leave}><SignOut size={22} /> Sair</button>}
                </nav>
            </aside>
        </div>
    );
}

export function Layout(){
    const { user, unread } = useApp();
    const location = useLocation();
    const [drawer, setDrawer] = useState(false);

    // A cada troca de tela: fecha o menu e volta ao topo.
    useEffect(() => {
        setDrawer(false);
        window.scrollTo(0, 0);
    }, [location.pathname]);

    // Primeira visita sem conta: mostra a tela de boas-vindas.
    if(!user && !localStorage.getItem('csp_welcomed')){
        return <Navigate to="/boas-vindas" replace />;
    }

    // O painel da loja e a administração usam a largura toda no computador.
    const wide = location.pathname.startsWith('/painel') || location.pathname.startsWith('/admin');

    return (
        <div className={`shell${wide ? ' shell--wide' : ''}`}>
            <a className="skip" href="#conteudo">Pular para o conteúdo</a>
            <header className="topbar">
                <Brand />
                <div className="topbar__actions">
                    <Link to="/buscar" className="icon-btn" aria-label="Buscar">
                        <MagnifyingGlass size={22} />
                    </Link>
                    {user && (
                        <Link to="/notificacoes" className="icon-btn" aria-label={unread ? `Notificações: ${unread} novas` : 'Notificações'}>
                            <Bell size={22} />
                            {unread > 0 && <span className="dot">{unread > 9 ? '9+' : unread}</span>}
                        </Link>
                    )}
                    <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="Abrir menu">
                        <List size={22} />
                    </button>
                </div>
            </header>

            <main id="conteudo" className="content">
                <Outlet />
            </main>

            <nav className="bottomnav" aria-label="Navegação principal">
                {TABS.map((tab) => (
                    <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => `bottomnav__item${isActive ? ' is-active' : ''}`}>
                        {({ isActive }) => (
                            <>
                                <tab.icon size={24} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" />
                                <span>{tab.label}</span>
                            </>
                        )}
                    </NavLink>
                ))}
            </nav>

            {drawer && <Drawer onClose={() => setDrawer(false)} />}
        </div>
    );
}
