import { useState } from 'react';
import { CheckCircle, Ticket } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { dateBR } from '../../lib/format';
import { Empty, ErrorBox, Field, Loading } from '../../components/ui';
import { Paywall } from './Paywall';

function inDays(days){
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + days * 86400000));
}

export function PanelCoupons({ business }){
    const { toast } = useApp();
    const subscription = business.subscription;
    const canCreate = Boolean(subscription && subscription.active && subscription.features.coupons);
    const coupons = useLoad(() => api(`/coupons/manage?business_id=${business.id}`), [business.id]);
    const [code, setCode] = useState('');
    const [redeemed, setRedeemed] = useState(null);
    const [form, setForm] = useState({ title: '', description: '', valid_until: inDays(15), max_claims: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    async function redeem(event){
        event.preventDefault();
        setBusy(true);
        setRedeemed(null);
        try{
            const data = await api('/coupons/redeem', { method: 'POST', body: { business_id: business.id, code } });
            setRedeemed(data);
            setCode('');
            coupons.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
        setBusy(false);
    }

    async function create(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            await api('/coupons', {
                method: 'POST',
                body: { business_id: business.id, title: form.title, description: form.description, valid_until: form.valid_until, max_claims: form.max_claims ? Number(form.max_claims) : null }
            });
            toast('Cupom criado. Ele já aparece no seu perfil e na aba Cupons.');
            setForm({ title: '', description: '', valid_until: inDays(15), max_claims: '' });
            coupons.reload();
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    async function close(coupon){
        if(!window.confirm('Encerrar este cupom? Quem já pegou continua com o código.')){
            return;
        }
        try{
            await api(`/coupons/${coupon.id}`, { method: 'DELETE' });
            coupons.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
    }

    return (
        <div className="stack stack--lg">
            <form className="card stack form-card" onSubmit={redeem}>
                <h2>Dar baixa no balcão</h2>
                <p className="muted">O cliente mostra o código de 6 letras e números. Digite aqui para validar.</p>
                <div className="row">
                    <input className="input input--code row__grow" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={8} placeholder="CÓDIGO" required aria-label="Código do cupom" autoCapitalize="characters" autoComplete="off" />
                    <button className="btn" disabled={busy || !code.trim()}>Validar</button>
                </div>
                {redeemed && (
                    <p className="notice notice--ok" role="status">
                        <CheckCircle size={22} weight="fill" aria-hidden="true" />
                        <span><strong>Cupom válido!</strong> {redeemed.title}, cliente {redeemed.user_name}.</span>
                    </p>
                )}
            </form>

            {canCreate ? (
                <form className="card stack form-card" onSubmit={create}>
                    <h2>Novo cupom</h2>
                    <Field label="Oferta do cupom">
                        <input className="input" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} required minLength={3} maxLength={80} placeholder="Ex.: 10% de desconto na primeira compra" />
                    </Field>
                    <Field label="Regras (opcional)">
                        <input className="input" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} maxLength={300} placeholder="Ex.: válido de segunda a quinta, um por cliente" />
                    </Field>
                    <div className="grid-2">
                        <Field label="Válido até">
                            <input className="input" type="date" value={form.valid_until} min={inDays(0)} max={inDays(120)} onChange={(event) => setForm((current) => ({ ...current, valid_until: event.target.value }))} required />
                        </Field>
                        <Field label="Quantidade (opcional)" hint="Em branco = sem limite.">
                            <input className="input" type="number" min={1} max={100000} inputMode="numeric" value={form.max_claims} onChange={(event) => setForm((current) => ({ ...current, max_claims: event.target.value }))} />
                        </Field>
                    </div>
                    {error && <p className="form-error" role="alert">{error}</p>}
                    <button className="btn btn--block" disabled={busy}>Criar cupom</button>
                </form>
            ) : (
                <Paywall title="Criar cupons é para assinantes">Atraia clientes novos com cupons de desconto e dê baixa aqui mesmo no painel.</Paywall>
            )}

            <section className="stack">
                <h2 className="section-title">Seus cupons</h2>
                {coupons.loading && <Loading />}
                {coupons.error && <ErrorBox message={coupons.error} onRetry={coupons.reload} />}
                {coupons.data && coupons.data.coupons.length === 0 && <Empty icon={Ticket} title="Nenhum cupom criado" />}
                {coupons.data && coupons.data.coupons.map((coupon) => {
                    const running = coupon.active && coupon.valid_until >= coupons.data.today;
                    return (
                        <article className="ad-row card" key={coupon.id}>
                            <header>
                                <strong>{coupon.title}</strong>
                                <span className={`tag tag--${running ? 'ok' : 'muted'}`}>{running ? 'Ativo' : 'Encerrado'}</span>
                            </header>
                            <p className="muted">
                                Válido até {dateBR(coupon.valid_until)} · {coupon.claimed} {coupon.claimed === 1 ? 'retirado' : 'retirados'}
                                {coupon.max_claims ? ` de ${coupon.max_claims}` : ''} · {coupon.used} {coupon.used === 1 ? 'usado' : 'usados'}
                            </p>
                            {running && <button className="btn btn--ghost btn--sm" onClick={() => close(coupon)}>Encerrar cupom</button>}
                        </article>
                    );
                })}
            </section>
        </div>
    );
}
