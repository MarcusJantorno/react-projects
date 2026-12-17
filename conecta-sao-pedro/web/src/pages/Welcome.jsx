import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, DeviceMobile, MapTrifold, Megaphone, Tag } from '@phosphor-icons/react';
import { useApp } from '../lib/app';
import { useInstall } from '../lib/install';

// Ilustração própria (sem foto): a baía, os morros e as casas da região ao entardecer.
export function Scenery(){
    return (
        <svg className="scenery" viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
                <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#0d3b44" />
                    <stop offset="0.55" stopColor="#1f6f6a" />
                    <stop offset="1" stopColor="#f0b37a" />
                </linearGradient>
                <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#2a8c86" />
                    <stop offset="1" stopColor="#07262c" />
                </linearGradient>
            </defs>
            <rect width="800" height="1000" fill="url(#sky)" />
            <circle cx="590" cy="470" r="70" fill="#ffe2b0" opacity="0.9" />
            <path d="M0 520 Q 120 430 250 500 T 520 470 T 800 500 V 640 H 0 Z" fill="#0f4a4c" />
            <path d="M0 560 Q 180 480 340 550 T 800 540 V 660 H 0 Z" fill="#0b3639" />
            <g fill="#ffd9a3" opacity="0.85">
                <rect x="70" y="548" width="16" height="14" /><rect x="96" y="540" width="14" height="22" /><rect x="122" y="552" width="18" height="12" />
                <rect x="190" y="530" width="16" height="16" /><rect x="214" y="538" width="12" height="12" /><rect x="250" y="542" width="18" height="14" />
                <rect x="560" y="536" width="14" height="14" /><rect x="584" y="528" width="16" height="22" /><rect x="640" y="540" width="18" height="12" />
                <rect x="700" y="532" width="14" height="16" />
            </g>
            <rect y="620" width="800" height="380" fill="url(#sea)" />
            <g stroke="#9ee6d0" strokeWidth="3" strokeLinecap="round" opacity="0.35" fill="none">
                <path d="M60 700 q 30 -14 60 0 t 60 0" /><path d="M420 760 q 30 -14 60 0 t 60 0" /><path d="M180 860 q 30 -14 60 0 t 60 0" /><path d="M560 900 q 30 -14 60 0 t 60 0" />
            </g>
            <g transform="translate(300 668)">
                <path d="M0 22 H 120 L 100 46 H 20 Z" fill="#06231f" />
                <path d="M58 22 V -40 L 104 14 Z" fill="#f1f7f7" opacity="0.9" />
                <path d="M54 22 V -26 L 18 14 Z" fill="#9ee6d0" opacity="0.9" />
            </g>
        </svg>
    );
}

export function Welcome(){
    const { meta, user } = useApp();
    const { canPrompt, standalone, ios, install } = useInstall();
    const navigate = useNavigate();

    if(user){
        return <Navigate to="/" replace />;
    }

    const [first, ...rest] = meta.app.name.split(' ');

    function enter(path){
        localStorage.setItem('csp_welcomed', '1');
        navigate(path);
    }

    return (
        <div className="welcome">
            <section className="welcome__art">
                <Scenery />
                <div className="welcome__art-text">
                    <p className="eyebrow">Conectados pelo que move o bairro</p>
                    <h2>Todo dia,<br />uma novidade<br />perto de você.</h2>
                    <p>{meta.app.region} · {meta.app.city}</p>
                </div>
            </section>

            <section className="welcome__panel">
                <div className="brand brand--big">
                    <img src="/favicon.svg" alt="" width="56" height="56" />
                    <span>{first} <b>{rest.join(' ')}</b></span>
                </div>
                <p className="eyebrow">Informação que aproxima</p>
                <h1>Seu bairro. <em>Aqui.</em></h1>
                <p className="welcome__lead">
                    Novidades do comércio, ofertas do dia, mapa das lojas e o mural da comunidade da {meta.app.region}, em um só lugar.
                </p>

                <button className="btn btn--big btn--block" onClick={() => enter('/')}>
                    Entrar como visitante <ArrowRight size={20} aria-hidden="true" />
                </button>
                <p className="welcome__hint">Acesso livre. Não é preciso criar uma conta para ver.</p>

                <div className="welcome__links">
                    <Link className="btn btn--ghost" to="/entrar">Já tenho conta</Link>
                    <Link className="btn btn--ghost" to="/cadastro">Criar conta grátis</Link>
                </div>

                <ul className="welcome__chips" aria-label="O que você encontra">
                    <li><Tag size={18} aria-hidden="true" /> Ofertas</li>
                    <li><MapTrifold size={18} aria-hidden="true" /> Mapa</li>
                    <li><Megaphone size={18} aria-hidden="true" /> Mural</li>
                </ul>

                {!standalone && (
                    <div className="welcome__install card">
                        <DeviceMobile size={26} aria-hidden="true" />
                        <div>
                            <strong>Um toque e você está por dentro.</strong>
                            <p className="muted">
                                {canPrompt
                                    ? 'Adicione o aplicativo à tela inicial do celular.'
                                    : ios
                                        ? 'No iPhone: toque em Compartilhar e em "Adicionar à Tela de Início".'
                                        : 'No menu do navegador, escolha "Adicionar à tela inicial".'}
                            </p>
                            {canPrompt && <button className="btn btn--soft btn--sm" onClick={install}>Instalar aplicativo</button>}
                        </div>
                    </div>
                )}

                <p className="welcome__foot">Tem um comércio na região? <button className="link" onClick={() => enter('/planos')}>Conheça os planos</button></p>
            </section>
        </div>
    );
}
