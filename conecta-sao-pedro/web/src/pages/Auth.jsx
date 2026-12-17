import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp } from '../lib/app';
import { Brand } from '../components/Layout';
import { Field } from '../components/ui';

// Só aceita voltar para caminhos do próprio aplicativo (nunca para outro site).
function safeReturn(value){
    return value && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}

export function Auth({ mode }){
    const { meta, user, signIn, toast } = useApp();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const back = safeReturn(params.get('voltar'));
    const register = mode === 'register';
    const [form, setForm] = useState({ name: '', email: '', password: '', bairro: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    if(user){
        return <Navigate to={back} replace />;
    }

    function set(key, value){
        setForm((current) => ({ ...current, [key]: value }));
    }

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            const data = await api(register ? '/auth/register' : '/auth/login', {
                method: 'POST',
                body: register ? { ...form, bairro: form.bairro || null } : { email: form.email, password: form.password }
            });
            localStorage.setItem('csp_welcomed', '1');
            signIn(data);
            toast(register ? `Conta criada. Boas-vindas, ${data.user.name.split(' ')[0]}!` : `Que bom ver você, ${data.user.name.split(' ')[0]}!`);
            navigate(back, { replace: true });
        }catch(failure){
            setError(failure.message);
            setBusy(false);
        }
    }

    const query = params.get('voltar') ? `?voltar=${encodeURIComponent(back)}` : '';

    return (
        <div className="auth">
            <div className="auth__box">
                <button className="link link--muted" onClick={() => { localStorage.setItem('csp_welcomed', '1'); navigate('/'); }}>
                    <ArrowLeft size={16} aria-hidden="true" /> Continuar como visitante
                </button>
                <Brand />
                <p className="eyebrow">{register ? 'Crie sua conta grátis' : 'Bom te ver de novo'}</p>
                <h1>{register ? 'Faça parte do bairro.' : 'Entrar na conta.'}</h1>
                <p className="muted">
                    {register
                        ? 'Com a conta você curte, comenta, segue os comércios, pega cupons e publica no mural.'
                        : `Acesse sua conta do ${meta.app.name}.`}
                </p>

                <form className="stack" onSubmit={submit}>
                    {register && (
                        <Field label="Seu nome">
                            <input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required minLength={2} maxLength={80} autoComplete="name" />
                        </Field>
                    )}
                    <Field label="E-mail">
                        <input className="input" type="email" value={form.email} onChange={(event) => set('email', event.target.value)} required autoComplete="email" inputMode="email" />
                    </Field>
                    <Field label="Senha" hint={register ? 'Pelo menos 8 caracteres.' : null}>
                        <input className="input" type="password" value={form.password} onChange={(event) => set('password', event.target.value)} required minLength={register ? 8 : 1} maxLength={72} autoComplete={register ? 'new-password' : 'current-password'} />
                    </Field>
                    {register && (
                        <Field label="Seu bairro (opcional)">
                            <select className="input" value={form.bairro} onChange={(event) => set('bairro', event.target.value)}>
                                <option value="">Prefiro não informar</option>
                                {meta.bairros.map((bairro) => <option key={bairro.name} value={bairro.name}>{bairro.name}</option>)}
                            </select>
                        </Field>
                    )}
                    {error && <p className="form-error" role="alert">{error}</p>}
                    <button className="btn btn--big btn--block" disabled={busy}>
                        {busy ? 'Um instante...' : register ? 'Criar conta' : 'Entrar'}
                    </button>
                </form>

                <p className="auth__switch">
                    {register ? 'Já tem conta?' : 'Ainda não tem conta?'}{' '}
                    <Link className="link" to={`${register ? '/entrar' : '/cadastro'}${query}`}>{register ? 'Entrar' : 'Criar conta grátis'}</Link>
                </p>
            </div>
        </div>
    );
}
