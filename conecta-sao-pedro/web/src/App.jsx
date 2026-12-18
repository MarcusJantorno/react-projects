import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Compass } from '@phosphor-icons/react';
import { AppProvider, useApp } from './lib/app';
import { Layout } from './components/Layout';
import { Empty, Loading } from './components/ui';
import { Account, Coupons, Notifications } from './pages/Account';
import { Auth } from './pages/Auth';
import { Business } from './pages/Business';
import { Feed, PostPage } from './pages/Feed';
import { Hub } from './pages/Hub';
import { Mural } from './pages/Mural';
import { Offers } from './pages/Offers';
import { MyOrders } from './pages/Orders';
import { Plans } from './pages/Plans';
import { Search } from './pages/Search';
import { Welcome } from './pages/Welcome';

// Telas mais pesadas (mapa, painel, administração) só são baixadas quando alguém abre.
const MapPage = lazy(() => import('./pages/MapPage'));
const BusinessNew = lazy(() => import('./pages/BusinessNew'));
const Panel = lazy(() => import('./pages/panel/Panel'));
const Admin = lazy(() => import('./pages/Admin'));

function later(element){
    return <Suspense fallback={<Loading />}>{element}</Suspense>;
}

// Telas que exigem conta: quem não entrou vai para o login e volta para cá depois.
function Private({ children, admin = false }){
    const { user } = useApp();
    const location = useLocation();
    if(!user){
        return <Navigate to={`/entrar?voltar=${encodeURIComponent(location.pathname + location.search)}`} replace />;
    }
    if(admin && user.role !== 'admin'){
        return <Navigate to="/" replace />;
    }
    return children;
}

function NotFound(){
    return (
        <Empty icon={Compass} title="Página não encontrada">
            <Link className="btn btn--sm" to="/">Voltar ao início</Link>
        </Empty>
    );
}

export function App(){
    return (
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <AppProvider>
                <Routes>
                    <Route path="/boas-vindas" element={<Welcome />} />
                    <Route path="/entrar" element={<Auth mode="login" />} />
                    <Route path="/cadastro" element={<Auth mode="register" />} />
                    <Route element={<Layout />}>
                        <Route index element={<Hub />} />
                        <Route path="feed" element={<Feed />} />
                        <Route path="p/:id" element={<PostPage />} />
                        <Route path="ofertas" element={<Offers />} />
                        <Route path="mapa" element={later(<MapPage />)} />
                        <Route path="mural" element={<Mural />} />
                        <Route path="c/:slug" element={<Business />} />
                        <Route path="cupons" element={<Coupons />} />
                        <Route path="planos" element={<Plans />} />
                        <Route path="buscar" element={<Search />} />
                        <Route path="notificacoes" element={<Private><Notifications /></Private>} />
                        <Route path="pedidos" element={<Private><MyOrders /></Private>} />
                        <Route path="conta" element={<Private><Account /></Private>} />
                        <Route path="comercio/novo" element={<Private>{later(<BusinessNew />)}</Private>} />
                        <Route path="painel/*" element={<Private>{later(<Panel />)}</Private>} />
                        <Route path="admin" element={<Private admin>{later(<Admin />)}</Private>} />
                        <Route path="*" element={<NotFound />} />
                    </Route>
                </Routes>
            </AppProvider>
        </BrowserRouter>
    );
}
