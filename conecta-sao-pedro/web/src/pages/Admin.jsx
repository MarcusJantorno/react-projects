import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SealCheck } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { dateBR, dateTimeBR, money, parseMoney } from '../lib/format';
import { Empty, ErrorBox, Field, Loading, Modal, PageHead, Tabs } from '../components/ui';

const TABS = [
    { id: 'overview', name: 'Resumo' },
    { id: 'businesses', name: 'Comércios' },
    { id: 'claims', name: 'Pedidos de posse' },
    { id: 'reports', name: 'Denúncias' },
    { id: 'payments', name: 'Pagamentos' },
    { id: 'settings', name: 'Preços' }
];
const BUSINESS_STATUS = { active: { label: 'Ativo', tone: 'ok' }, pending: { label: 'Aguardando', tone: 'warn' }, suspended: { label: 'Suspenso', tone: 'danger' } };
const PAYMENT_STATUS = { pending: 'Aguardando', approved: 'Pago', rejected: 'Recusado', cancelled: 'Cancelado', expired: 'Expirado', refunded: 'Devolvido' };
const TARGET_NAMES = { post: 'Publicação', comment: 'Comentário', notice: 'Aviso do mural', business: 'Comércio' };

function Overview(){
    const data = useLoad(() => api('/admin/overview'), []);
    if(data.loading){
        return <Loading />;
    }
    if(data.error){
        return <ErrorBox message={data.error} onRetry={data.reload} />;
    }
    const overview = data.data.overview;
    const cards = [
        ['Receita do mês', money(overview.revenue_month_cents)],
        ['Mensalidades ativas (valor/mês)', money(overview.mrr_cents)],
        ['Receita total', money(overview.revenue_total_cents)],
        ['Assinantes ativos', overview.subscribers],
        ['Comércios no mapa', overview.businesses],
        ['Aguardando aprovação', overview.businesses_pending],
        ['Anúncios no ar', overview.ads_running],
        ['Moradores cadastrados', overview.users],
        ['Publicações', overview.posts],
        ['Denúncias abertas', overview.open_reports],
        ['Pedidos de posse', overview.pending_claims]
    ];
    return (
        <ul className="stat-grid">
            {cards.map(([label, value]) => (
                <li className="stat card" key={label}>
                    <strong>{typeof value === 'number' ? value.toLocaleString('pt-BR') : value}</strong>
                    <span>{label}</span>
                </li>
            ))}
        </ul>
    );
}

function GrantModal({ business, onClose, onDone }){
    const { meta, toast } = useApp();
    const [form, setForm] = useState({ plan_id: meta.plans[0].id, days: 30, amount: '' });
    const [busy, setBusy] = useState(false);

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        try{
            await api(`/admin/businesses/${business.id}/grant`, {
                method: 'POST',
                body: { plan_id: form.plan_id, days: Number(form.days), amount_cents: form.amount ? parseMoney(form.amount) : 0 }
            });
            toast(`Plano liberado para ${business.name}.`);
            onDone();
        }catch(error){
            toast(error.message, 'error');
            setBusy(false);
        }
    }

    return (
        <Modal title={`Liberar plano: ${business.name}`} onClose={onClose}>
            <form className="stack" onSubmit={submit}>
                <p className="muted">Use quando o comerciante pagou em dinheiro ou ganhou uma cortesia. Fica registrado no histórico de pagamentos.</p>
                <Field label="Plano">
                    <select className="input" value={form.plan_id} onChange={(event) => setForm((current) => ({ ...current, plan_id: event.target.value }))}>
                        {meta.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                    </select>
                </Field>
                <div className="grid-2">
                    <Field label="Dias">
                        <input className="input" type="number" min={1} max={366} value={form.days} onChange={(event) => setForm((current) => ({ ...current, days: event.target.value }))} required />
                    </Field>
                    <Field label="Valor recebido (R$)" hint="Deixe em branco para cortesia.">
                        <input className="input" inputMode="decimal" value={form.amount} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} placeholder="0,00" />
                    </Field>
                </div>
                <button className="btn btn--block" disabled={busy}>Liberar plano</button>
            </form>
        </Modal>
    );
}

function Businesses(){
    const { toast, categoryName } = useApp();
    const [status, setStatus] = useState('');
    const [text, setText] = useState('');
    const [search, setSearch] = useState('');
    const [granting, setGranting] = useState(null);
    const list = useLoad(() => api(`/admin/businesses?status=${status}&q=${encodeURIComponent(search)}`), [status, search]);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(text.trim()), 350);
        return () => clearTimeout(timer);
    }, [text]);

    async function patch(business, body, message){
        try{
            await api(`/admin/businesses/${business.id}`, { method: 'PATCH', body });
            toast(message);
            list.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    return (
        <div className="stack">
            <div className="filters">
                <input className="input" type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Buscar comércio" aria-label="Buscar comércio" />
                <select className="input" value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Situação">
                    <option value="">Todas as situações</option>
                    <option value="pending">Aguardando aprovação</option>
                    <option value="active">Ativos</option>
                    <option value="suspended">Suspensos</option>
                </select>
            </div>
            {list.loading && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && list.data.businesses.length === 0 && <Empty title="Nenhum comércio encontrado" />}
            {list.data && list.data.businesses.map((business) => {
                const state = BUSINESS_STATUS[business.status];
                const subscription = business.subscription;
                return (
                    <article className="ad-row card" key={business.id}>
                        <header>
                            <strong>
                                <Link to={`/c/${business.slug}`}>{business.name}</Link>
                                {business.verified && <SealCheck size={16} weight="fill" className="verified" aria-label="Verificado" />}
                            </strong>
                            <span className={`tag tag--${state.tone}`}>{state.label}</span>
                        </header>
                        <p className="muted">
                            {categoryName(business.category)} · {business.bairro} · {business.owner_name ? `${business.owner_name} (${business.owner_email})` : 'sem responsável (indicado)'}
                        </p>
                        <p className="muted">
                            {subscription && subscription.active ? `${subscription.plan_name} até ${dateBR(subscription.current_period_end)}` : subscription ? 'Plano vencido' : 'Sem plano'}
                        </p>
                        <div className="row row--wrap">
                            {business.status !== 'active' && <button className="btn btn--sm" onClick={() => patch(business, { status: 'active' }, 'Comércio aprovado.')}>Aprovar</button>}
                            {business.status === 'active' && <button className="btn btn--ghost btn--sm" onClick={() => window.confirm(`Suspender ${business.name}? Ele some do mapa e do feed.`) && patch(business, { status: 'suspended' }, 'Comércio suspenso.')}>Suspender</button>}
                            <button className="btn btn--ghost btn--sm" onClick={() => patch(business, { verified: !business.verified }, business.verified ? 'Selo removido.' : 'Selo de verificado concedido.')}>
                                {business.verified ? 'Tirar selo' : 'Dar selo de verificado'}
                            </button>
                            <button className="btn btn--soft btn--sm" onClick={() => setGranting(business)}>Liberar plano</button>
                        </div>
                    </article>
                );
            })}
            {granting && <GrantModal business={granting} onClose={() => setGranting(null)} onDone={() => { setGranting(null); list.reload(); }} />}
        </div>
    );
}

function Claims(){
    const { toast } = useApp();
    const list = useLoad(() => api('/admin/claims'), []);

    async function answer(claim, action){
        try{
            await api(`/admin/claims/${claim.id}`, { method: 'POST', body: { action } });
            toast(action === 'approve' ? 'Perfil entregue ao responsável.' : 'Pedido recusado.');
            list.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    if(list.loading){
        return <Loading />;
    }
    if(list.error){
        return <ErrorBox message={list.error} onRetry={list.reload} />;
    }
    if(list.data.claims.length === 0){
        return <Empty title="Nenhum pedido pendente">Quando alguém disser "este comércio é meu", o pedido aparece aqui.</Empty>;
    }
    return (
        <div className="stack">
            {list.data.claims.map((claim) => (
                <article className="ad-row card" key={claim.id}>
                    <header>
                        <strong><Link to={`/c/${claim.business_slug}`}>{claim.business_name}</Link></strong>
                        <small className="muted">{dateTimeBR(claim.created_at)}</small>
                    </header>
                    <p>{claim.user_name} ({claim.user_email}) pediu para assumir este comércio.</p>
                    {claim.message && <p className="muted">"{claim.message}"</p>}
                    <div className="row">
                        <button className="btn btn--sm" onClick={() => answer(claim, 'approve')}>Aprovar</button>
                        <button className="btn btn--ghost btn--sm" onClick={() => answer(claim, 'reject')}>Recusar</button>
                    </div>
                </article>
            ))}
        </div>
    );
}

function Reports(){
    const { toast } = useApp();
    const list = useLoad(() => api('/admin/reports'), []);

    async function answer(report, action){
        if(action === 'remove' && !window.confirm(report.target_type === 'business' ? 'Suspender este comércio?' : 'Apagar este conteúdo? Não dá para desfazer.')){
            return;
        }
        try{
            await api(`/admin/reports/${report.id}`, { method: 'POST', body: { action } });
            toast(action === 'remove' ? 'Conteúdo removido.' : 'Denúncia arquivada.');
            list.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    if(list.loading){
        return <Loading />;
    }
    if(list.error){
        return <ErrorBox message={list.error} onRetry={list.reload} />;
    }
    if(list.data.reports.length === 0){
        return <Empty title="Nenhuma denúncia aberta" />;
    }
    return (
        <div className="stack">
            {list.data.reports.map((report) => (
                <article className="ad-row card" key={report.id}>
                    <header>
                        <strong>{TARGET_NAMES[report.target_type]}</strong>
                        <small className="muted">{dateTimeBR(report.created_at)}</small>
                    </header>
                    <p><strong>Motivo:</strong> {report.reason} <span className="muted">(por {report.reporter || 'conta removida'})</span></p>
                    {report.target ? (
                        <blockquote className="quote">
                            <small className="muted">{report.target.author}</small>
                            <p>{report.target.text ? report.target.text.slice(0, 280) : '(sem texto)'}</p>
                            <Link className="link" to={report.target.link}>Abrir</Link>
                        </blockquote>
                    ) : <p className="muted">O conteúdo já foi apagado.</p>}
                    <div className="row">
                        {report.target && <button className="btn btn--danger btn--sm" onClick={() => answer(report, 'remove')}>{report.target_type === 'business' ? 'Suspender comércio' : 'Apagar conteúdo'}</button>}
                        <button className="btn btn--ghost btn--sm" onClick={() => answer(report, 'dismiss')}>Arquivar</button>
                    </div>
                </article>
            ))}
        </div>
    );
}

function Payments(){
    const list = useLoad(() => api('/admin/payments'), []);
    if(list.loading){
        return <Loading />;
    }
    if(list.error){
        return <ErrorBox message={list.error} onRetry={list.reload} />;
    }
    if(list.data.payments.length === 0){
        return <Empty title="Nenhum pagamento ainda" />;
    }
    return (
        <ul className="table-list card">
            {list.data.payments.map((payment) => (
                <li key={payment.id}>
                    <span>
                        <strong>{payment.description}</strong>
                        <small className="muted">{dateTimeBR(payment.paid_at || payment.created_at)} · {payment.method} · {payment.provider}</small>
                    </span>
                    <span className="table-list__value">
                        <strong>{money(payment.amount_cents)}</strong>
                        <span className={`tag tag--${payment.status === 'approved' ? 'ok' : payment.status === 'pending' ? 'warn' : 'muted'}`}>{PAYMENT_STATUS[payment.status] || payment.status}</span>
                    </span>
                </li>
            ))}
        </ul>
    );
}

function PriceRow({ label, cents, onSave }){
    const [value, setValue] = useState((cents / 100).toFixed(2).replace('.', ','));
    const [busy, setBusy] = useState(false);
    const changed = parseMoney(value) !== cents;

    async function submit(event){
        event.preventDefault();
        const next = parseMoney(value);
        if(!next){
            return;
        }
        setBusy(true);
        await onSave(next);
        setBusy(false);
    }

    return (
        <form className="price-row" onSubmit={submit}>
            <label>
                <span>{label}</span>
                <span className="price-row__input">R$ <input className="input" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} aria-label={`Preço: ${label}`} /></span>
            </label>
            <button className="btn btn--sm" disabled={busy || !changed || !parseMoney(value)}>Salvar</button>
        </form>
    );
}

function Settings(){
    const { toast, loadMeta } = useApp();
    const data = useLoad(() => api('/admin/settings'), []);
    const [trial, setTrial] = useState(null);

    async function save(path, body, message){
        try{
            await api(path, { method: 'PUT', body });
            toast(message);
            await loadMeta();
            data.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    if(data.loading && !data.data){
        return <Loading />;
    }
    if(data.error){
        return <ErrorBox message={data.error} onRetry={data.reload} />;
    }
    const { plans, ad_packages: packages, settings } = data.data;
    const trialValue = trial === null ? settings.trial_days : trial;

    return (
        <div className="stack stack--lg">
            <section className="card stack form-card">
                <h2>Planos mensais</h2>
                {plans.map((plan) => (
                    <PriceRow key={`${plan.id}-${plan.price_cents}`} label={plan.name} cents={plan.price_cents} onSave={(price) => save(`/admin/plans/${plan.id}`, { price_cents: price }, 'Preço do plano atualizado.')} />
                ))}
                <p className="muted">O novo preço vale para as próximas cobranças. Quem já pagou continua até o fim do período.</p>
            </section>
            <section className="card stack form-card">
                <h2>Anúncios (por veiculação)</h2>
                {packages.map((pack) => (
                    <PriceRow key={`${pack.id}-${pack.price_cents}`} label={`${pack.name} em destaque`} cents={pack.price_cents} onSave={(price) => save(`/admin/ad-packages/${pack.id}`, { price_cents: price }, 'Preço do anúncio atualizado.')} />
                ))}
            </section>
            <form className="card stack form-card" onSubmit={(event) => { event.preventDefault(); save('/admin/settings', { trial_days: Number(trialValue) }, 'Período de teste atualizado.'); }}>
                <h2>Teste grátis</h2>
                <Field label="Dias de teste para um comércio recém-cadastrado" hint="0 = desligado. Durante o teste o comércio usa o Plano Comércio sem pagar.">
                    <input className="input" type="number" min={0} max={90} value={trialValue} onChange={(event) => setTrial(event.target.value)} />
                </Field>
                <button className="btn btn--sm">Salvar</button>
            </form>
        </div>
    );
}

export default function Admin(){
    const [tab, setTab] = useState('overview');
    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Administração" title="Painel do aplicativo." subtitle="Aprovações, moderação, receita e preços." />
            <Tabs options={TABS} value={tab} onChange={setTab} label="Seções da administração" />
            {tab === 'overview' && <Overview />}
            {tab === 'businesses' && <Businesses />}
            {tab === 'claims' && <Claims />}
            {tab === 'reports' && <Reports />}
            {tab === 'payments' && <Payments />}
            {tab === 'settings' && <Settings />}
        </div>
    );
}
