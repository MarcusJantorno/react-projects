// Estado global do aplicativo: dados fixos (bairros, categorias, planos), sessão do usuário e avisos na tela.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, getToken, setToken } from './api';

const AppContext = createContext(null);

export function AppProvider({ children }){
    const [meta, setMeta] = useState(null);
    const [session, setSession] = useState(null);
    const [bootError, setBootError] = useState(null);
    const [toasts, setToasts] = useState([]);
    const nextToast = useRef(1);

    const toast = useCallback((message, kind = 'ok') => {
        const id = nextToast.current++;
        setToasts((list) => [...list.slice(-2), { id, message, kind }]);
        setTimeout(() => {
            setToasts((list) => list.filter((item) => item.id !== id));
        }, 4500);
    }, []);

    const refresh = useCallback(async () => {
        if(!getToken()){
            setSession(null);
            return null;
        }
        try{
            const data = await api('/auth/me');
            setSession(data);
            return data;
        }catch{
            setSession(null);
            return null;
        }
    }, []);

    const loadMeta = useCallback(async () => {
        const data = await api('/meta');
        setMeta(data);
        return data;
    }, []);

    const boot = useCallback(() => {
        setBootError(null);
        Promise.all([loadMeta(), refresh()]).catch((error) => {
            setBootError(error.message);
        });
    }, [loadMeta, refresh]);

    useEffect(() => {
        boot();
    }, [boot]);

    useEffect(() => {
        function onLogout(){
            setSession(null);
        }
        window.addEventListener('csp:logout', onLogout);
        return () => window.removeEventListener('csp:logout', onLogout);
    }, []);

    const signIn = useCallback((data) => {
        setToken(data.token);
        setSession({ user: data.user, businesses: data.businesses, unread: data.unread });
    }, []);

    const signOut = useCallback(() => {
        setToken(null);
        setSession(null);
    }, []);

    const value = useMemo(() => ({
        meta,
        user: session ? session.user : null,
        businesses: session ? session.businesses : [],
        unread: session ? session.unread : 0,
        toast,
        refresh,
        loadMeta,
        signIn,
        signOut,
        categoryName(id){
            const category = meta && meta.categories.find((item) => item.id === id);
            return category ? category.name : 'Comércio';
        }
    }), [meta, session, toast, refresh, loadMeta, signIn, signOut]);

    if(bootError){
        return (
            <div className="boot">
                <h1>Não foi possível abrir o aplicativo</h1>
                <p>{bootError}</p>
                <button className="btn" onClick={boot}>Tentar de novo</button>
            </div>
        );
    }
    if(!meta){
        return (
            <div className="boot" aria-busy="true">
                <span className="spinner" />
            </div>
        );
    }
    return (
        <AppContext.Provider value={value}>
            {children}
            <div className="toasts" role="status" aria-live="polite">
                {toasts.map((item) => (
                    <div key={item.id} className={`toast toast--${item.kind}`}>{item.message}</div>
                ))}
            </div>
        </AppContext.Provider>
    );
}

export function useApp(){
    return useContext(AppContext);
}

// Carrega dados da API e controla os três estados da tela: carregando, erro e pronto.
export function useLoad(loader, deps = []){
    const [state, setState] = useState({ data: null, error: null, loading: true });
    const [tick, setTick] = useState(0);
    useEffect(() => {
        let alive = true;
        setState((current) => ({ ...current, loading: true, error: null }));
        loader().then((data) => {
            if(alive){
                setState({ data, error: null, loading: false });
            }
        }).catch((error) => {
            if(alive){
                setState({ data: null, error: error.message, loading: false });
            }
        });
        return () => {
            alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...deps, tick]);
    const reload = useCallback(() => setTick((value) => value + 1), []);
    return { ...state, reload, setData: (data) => setState({ data, error: null, loading: false }) };
}

// Para ações que exigem conta (curtir, comentar, pegar cupom...): manda para o login e volta depois.
export function useLoginGuard(){
    const { user, toast } = useApp();
    const navigate = useNavigate();
    const location = useLocation();
    return useCallback((action) => {
        if(user){
            return action();
        }
        toast('Entre na sua conta para continuar.', 'info');
        navigate(`/entrar?voltar=${encodeURIComponent(location.pathname + location.search)}`);
        return undefined;
    }, [user, toast, navigate, location]);
}

// Qual comércio o painel está administrando (para quem tem mais de um).
export function useActiveBusiness(){
    const { businesses } = useApp();
    const [selected, setSelected] = useState(() => Number(localStorage.getItem('csp_business')) || 0);
    const business = businesses.find((item) => item.id === selected) || businesses[0] || null;
    const choose = useCallback((id) => {
        localStorage.setItem('csp_business', String(id));
        setSelected(Number(id));
    }, []);
    return { business, businesses, choose };
}
