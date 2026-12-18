import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DownloadSimple, SealCheck, WhatsappLogo } from '@phosphor-icons/react';
import { api, download } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { dateBR, dateTimeBR, money, parseMoney, plural, whatsappLink } from '../lib/format';
import { BarChart } from '../components/ViewsChart';
import { Empty, ErrorBox, Field, Loading, Modal, PageHead, Tabs } from '../components/ui';
import AdminImport from './AdminImport';

const TABS = [
    { id: 'overview', name: 'Resumo' },
    { id: 'businesses', name: 'Comércios' },
    { id: 'import', name: 'Importar' },
    { id: 'subscriptions', name: 'Assinaturas' },
    { id: 'users', name: 'Usuários' },
    { id: 'ads', name: 'Anúncios' },
    { id: 'broadcast', name: 'Comunicados' },
    { id: 'claims', name: 'Pedidos de posse' },
    { id: 'reports', name: 'Denúncias' },
    { id: 'payments', name: 'Pagamentos' },
    { id: 'settings', name: 'Preços' }
];
const SOURCES = { overture: 'base aberta', osm: 'base aberta', planilha: 'planilha' };
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const AD_STATES = {
    awaiting_payment: { label: 'Aguardando pagamento', tone: 'warn' },
    active: { label: 'No ar', tone: 'ok' },
    ended: { label: 'Encerrado', tone: 'muted' },
    suspended: { label: 'Suspenso', tone: 'danger' }
};

// Botão que baixa uma planilha (CSV) da administração.
function ExportButton({ kind, label }){
    const { toast } = useApp();
    const [busy, setBusy] = useState(false);
    async function run(){
        setBusy(true);
        try{
            await download(`/admin/export/${kind}`, `${kind}.csv`);
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(false);
    }
    return (
        <button className="btn btn--ghost btn--sm" onClick={run} disabled={busy}>
            <DownloadSimple size={18} aria-hidden="true" /> {label}
        </button>
    );
}

// Gráficos do resumo: receita por mês e cadastros novos por dia.
function Charts(){
    const charts = useLoad(() => api('/admin/charts'), []);
    if(!charts.data){
        return null;
    }
    const { revenue, signups } = charts.data;
    const monthLabel = (month) => `${MONTHS[Number(month.slice(5, 7)) - 1]}/${month.slice(2, 4)}`;
    const totalRevenue = revenue.reduce((sum, item) => sum + item.cents, 0);
    const totalSignups = signups.reduce((sum, item) => sum + item.users, 0);
    return (
        <>
            <BarChart
                title="Receita por mês"
                subtitle={`Últimos 6 meses · ${money(totalRevenue)} no total`}
                items={revenue.map((item) => ({
                    key: item.month,
                    label: monthLabel(item.month),
                    value: item.cents / 100,
                    tip: [money(item.cents), monthLabel(item.month)],
                    aria: `${monthLabel(item.month)}: ${money(item.cents)}`
                }))}
                formatTick={(value) => `R$ ${value.toLocaleString('pt-BR')}`}
                formatValue={(value) => money(Math.round(value * 100))}
                tableHead={['Mês', 'Receita']}
                tableRows={[...revenue].reverse().map((item) => [monthLabel(item.month), money(item.cents)])}
            />
            <BarChart
                title="Novos cadastros por dia"
                subtitle={`Últimos 14 dias · ${plural(totalSignups, 'conta nova', 'contas novas')}`}
                items={signups.map((item) => ({
                    key: item.day,
                    label: dateBR(item.day).slice(0, 5),
                    value: item.users,
                    tip: [plural(item.users, 'conta nova', 'contas novas'), dateBR(item.day), plural(item.businesses, 'comércio novo', 'comércios novos')],
                    aria: `${dateBR(item.day)}: ${plural(item.users, 'conta nova', 'contas novas')}`
                }))}
                tableHead={['Dia', 'Contas', 'Comércios']}
                tableRows={[...signups].reverse().map((item) => [dateBR(item.day), item.users, item.businesses])}
            />
        </>
    );
}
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
        <div className="stack stack--lg">
            <ul className="stat-grid">
                {cards.map(([label, value]) => (
                    <li className="stat card" key={label}>
                        <strong>{typeof value === 'number' ? value.toLocaleString('pt-BR') : value}</strong>
                        <span>{label}</span>
                    </li>
                ))}
            </ul>
            <Charts />
            <section className="card stack form-card">
                <h2>Planilhas</h2>
                <p className="muted">Arquivos que abrem no Excel e no Google Planilhas.</p>
                <div className="row row--wrap">
                    <ExportButton kind="businesses" label="Comércios" />
                    <ExportButton kind="payments" label="Pagamentos" />
                    <ExportButton kind="users" label="Usuários" />
                </div>
            </section>
        </div>
    );
}

// Assinaturas: quem está para vencer e quem venceu, com atalho para chamar no WhatsApp.
function Subscriptions(){
    const { meta } = useApp();
    const [state, setState] = useState('expiring');
    const list = useLoad(() => api(`/admin/subscriptions?state=${state}`), [state]);
    const labels = { expiring: 'Vencem em até 7 dias', expired: 'Vencidas', active: 'Em dia' };
    return (
        <div className="stack">
            <div className="chips" role="group" aria-label="Situação da assinatura">
                {Object.entries(labels).map(([id, label]) => (
                    <button key={id} className={`chip${state === id ? ' chip--on' : ''}`} aria-pressed={state === id} onClick={() => setState(id)}>{label}</button>
                ))}
            </div>
            {list.loading && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && list.data.subscriptions.length === 0 && <Empty title="Nenhuma assinatura nesta situação" />}
            {list.data && list.data.subscriptions.map((item) => {
                const message = item.state === 'expired'
                    ? `Olá! Aqui é do ${meta.app.name}. O plano de ${item.business_name} venceu. Quer renovar para voltar a publicar?`
                    : `Olá! Aqui é do ${meta.app.name}. O plano de ${item.business_name} vence em ${dateBR(item.current_period_end)}. Quer renovar?`;
                return (
                    <article className="ad-row card" key={item.business_id}>
                        <header>
                            <strong><Link to={`/c/${item.business_slug}`}>{item.business_name}</Link></strong>
                            <span className={`tag tag--${item.state === 'expired' ? 'danger' : item.state === 'expiring' ? 'warn' : 'ok'}`}>
                                {item.state === 'expired' ? 'Vencida' : `${item.days_left} ${item.days_left === 1 ? 'dia' : 'dias'}`}
                            </span>
                        </header>
                        <p className="muted">{item.plan_name}{item.is_trial ? ' (teste grátis)' : ''} · até {dateBR(item.current_period_end)}</p>
                        <p className="muted">{item.owner_name ? `${item.owner_name} (${item.owner_email})` : 'Sem responsável'}</p>
                        {item.whatsapp && item.state !== 'active' && (
                            <a className="btn btn--soft btn--sm" href={whatsappLink(item.whatsapp, message)} target="_blank" rel="noreferrer">
                                <WhatsappLogo size={18} aria-hidden="true" /> Chamar no WhatsApp
                            </a>
                        )}
                    </article>
                );
            })}
        </div>
    );
}

// Usuários: bloquear, tornar administrador e gerar senha provisória.
function Users(){
    const { toast, user: me } = useApp();
    const [text, setText] = useState('');
    const [search, setSearch] = useState('');
    const [temporary, setTemporary] = useState(null);
    const list = useLoad(() => api(`/admin/users?q=${encodeURIComponent(search)}`), [search]);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(text.trim()), 350);
        return () => clearTimeout(timer);
    }, [text]);

    async function patch(user, body, message){
        try{
            await api(`/admin/users/${user.id}`, { method: 'PATCH', body });
            toast(message);
            list.reload();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    async function reset(user){
        if(!window.confirm(`Gerar uma senha provisória para ${user.name}? A senha atual deixa de funcionar.`)){
            return;
        }
        try{
            const data = await api(`/admin/users/${user.id}/reset-password`, { method: 'POST' });
            setTemporary({ name: user.name, password: data.password });
        }catch(error){
            toast(error.message, 'error');
        }
    }

    return (
        <div className="stack">
            <input className="input" type="search" value={text} onChange={(event) => setText(event.target.value)} placeholder="Buscar por nome ou e-mail" aria-label="Buscar usuário" />
            {list.loading && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && list.data.users.length === 0 && <Empty title="Nenhum usuário encontrado" />}
            {list.data && list.data.users.map((user) => (
                <article className="ad-row card" key={user.id}>
                    <header>
                        <strong>{user.name}</strong>
                        <span className="row">
                            {user.role === 'admin' && <span className="tag tag--accent">Administrador</span>}
                            {user.blocked && <span className="tag tag--danger">Bloqueado</span>}
                        </span>
                    </header>
                    <p className="muted">{user.email} · {user.bairro || 'bairro não informado'} · desde {dateBR(user.created_at)}{user.businesses ? ` · ${plural(user.businesses, 'comércio', 'comércios')}` : ''}</p>
                    {user.id === me.id ? <p className="muted">Esta é a sua conta.</p> : (
                        <div className="row row--wrap">
                            <button className="btn btn--ghost btn--sm" onClick={() => reset(user)}>Gerar senha provisória</button>
                            <button className="btn btn--ghost btn--sm" onClick={() => patch(user, { blocked: !user.blocked }, user.blocked ? 'Conta desbloqueada.' : 'Conta bloqueada.')}>
                                {user.blocked ? 'Desbloquear' : 'Bloquear'}
                            </button>
                            <button className="btn btn--ghost btn--sm" onClick={() => window.confirm(user.role === 'admin' ? `Tirar o acesso de administrador de ${user.name}?` : `Dar acesso de administrador a ${user.name}?`) && patch(user, { role: user.role === 'admin' ? 'user' : 'admin' }, 'Perfil atualizado.')}>
                                {user.role === 'admin' ? 'Tirar administrador' : 'Tornar administrador'}
                            </button>
                        </div>
                    )}
                </article>
            ))}
            {temporary && (
                <Modal title="Senha provisória" onClose={() => setTemporary(null)}>
                    <div className="stack">
                        <p>Passe esta senha para <strong>{temporary.name}</strong>. Ela aparece só agora.</p>
                        <p className="input input--code">{temporary.password}</p>
                        <p className="muted">Peça para a pessoa trocar a senha em Minha conta depois de entrar.</p>
                        <button className="btn btn--block" onClick={() => setTemporary(null)}>Já anotei</button>
                    </div>
                </Modal>
            )}
        </div>
    );
}

// Anúncios de todos os comércios, com a opção de tirar do ar.
function Ads(){
    const { toast } = useApp();
    const list = useLoad(() => api('/admin/ads'), []);

    async function setStatus(ad, status){
        try{
            await api(`/admin/ads/${ad.id}`, { method: 'PATCH', body: { status } });
            toast(status === 'suspended' ? 'Anúncio suspenso.' : 'Anúncio reativado.');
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
    if(list.data.ads.length === 0){
        return <Empty title="Nenhum anúncio criado ainda" />;
    }
    return (
        <div className="stack">
            {list.data.ads.map((ad) => {
                const state = AD_STATES[ad.state] || AD_STATES.ended;
                return (
                    <article className="ad-row card" key={ad.id}>
                        <header>
                            <strong>{ad.title}</strong>
                            <span className={`tag tag--${state.tone}`}>{state.label}</span>
                        </header>
                        <p className="muted"><Link to={`/c/${ad.business_slug}`}>{ad.business_name}</Link> · {ad.days} dias{ad.ends_at ? ` · até ${dateBR(ad.ends_at)}` : ''}</p>
                        {ad.text && <p>{ad.text}</p>}
                        <p className="muted">{ad.impressions.toLocaleString('pt-BR')} visualizações · {ad.clicks.toLocaleString('pt-BR')} cliques</p>
                        {ad.state === 'active' && <button className="btn btn--ghost btn--sm" onClick={() => window.confirm('Tirar este anúncio do ar?') && setStatus(ad, 'suspended')}>Suspender</button>}
                        {ad.state === 'suspended' && <button className="btn btn--soft btn--sm" onClick={() => setStatus(ad, 'active')}>Reativar</button>}
                    </article>
                );
            })}
        </div>
    );
}

// Comunicados: uma notificação para todos, só comerciantes ou só assinantes.
function Broadcast(){
    const { toast } = useApp();
    const [form, setForm] = useState({ audience: 'all', title: '', body: '', link: '' });
    const [busy, setBusy] = useState(false);
    const audiences = { all: 'Todas as contas', merchants: 'Só comerciantes', subscribers: 'Só assinantes com plano em dia' };

    async function submit(event){
        event.preventDefault();
        if(!window.confirm(`Enviar este comunicado para: ${audiences[form.audience].toLowerCase()}?`)){
            return;
        }
        setBusy(true);
        try{
            const data = await api('/admin/broadcast', { method: 'POST', body: form });
            toast(`Comunicado enviado para ${plural(data.sent, 'conta', 'contas')}.`);
            setForm({ audience: form.audience, title: '', body: '', link: '' });
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(false);
    }

    return (
        <form className="card stack form-card" onSubmit={submit}>
            <h2>Novo comunicado</h2>
            <p className="muted">Chega como notificação dentro do aplicativo (o sino no topo). Para um aviso que fique à vista de todos, publique no mural e fixe como oficial.</p>
            <Field label="Quem recebe">
                <select className="input" value={form.audience} onChange={(event) => setForm((current) => ({ ...current, audience: event.target.value }))}>
                    {Object.entries(audiences).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
            </Field>
            <Field label="Título">
                <input className="input" value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} required minLength={3} maxLength={80} placeholder="Ex.: Novidade: stories de 24 horas" />
            </Field>
            <Field label="Mensagem (opcional)">
                <textarea className="input" rows={3} value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} maxLength={300} />
            </Field>
            <Field label="Abrir ao tocar (opcional)" hint="Uma tela do aplicativo, por exemplo /ofertas ou /planos.">
                <input className="input" value={form.link} onChange={(event) => setForm((current) => ({ ...current, link: event.target.value }))} maxLength={120} placeholder="/planos" />
            </Field>
            <button className="btn btn--block" disabled={busy}>{busy ? 'Enviando...' : 'Enviar comunicado'}</button>
        </form>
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
    const [owner, setOwner] = useState('');
    const [text, setText] = useState('');
    const [search, setSearch] = useState('');
    const [granting, setGranting] = useState(null);
    const list = useLoad(() => api(`/admin/businesses?status=${status}&owner=${owner}&q=${encodeURIComponent(search)}`), [status, owner, search]);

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
                <select className="input" value={owner} onChange={(event) => setOwner(event.target.value)} aria-label="Responsável">
                    <option value="">Com ou sem dono</option>
                    <option value="none">Só os sem dono</option>
                </select>
            </div>
            {list.loading && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && list.data.businesses.length === 0 && <Empty title="Nenhum comércio encontrado" />}
            {list.data && list.data.businesses.length > 0 && (
                <p className="muted">{plural(list.data.businesses.length, 'comércio', 'comércios')}{list.data.businesses.length === 500 ? ' (mostrando os 500 mais recentes)' : ''}</p>
            )}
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
                            {categoryName(business.category)} · {business.bairro} · {business.owner_name ? `${business.owner_name} (${business.owner_email})` : `sem responsável (${SOURCES[business.source] || 'indicado'})`}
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
            {tab === 'import' && <AdminImport />}
            {tab === 'subscriptions' && <Subscriptions />}
            {tab === 'users' && <Users />}
            {tab === 'ads' && <Ads />}
            {tab === 'broadcast' && <Broadcast />}
            {tab === 'claims' && <Claims />}
            {tab === 'reports' && <Reports />}
            {tab === 'payments' && <Payments />}
            {tab === 'settings' && <Settings />}
        </div>
    );
}
