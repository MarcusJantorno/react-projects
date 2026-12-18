import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChartLineUp, Crown, PushPin, Receipt, ShieldCheck, Storefront, Ticket } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { timeAgo } from '../lib/format';
import { CouponCard } from '../components/cards';
import { ImagePicker } from '../components/ImagePicker';
import { Empty, ErrorBox, Field, Loading, PageHead, Tabs } from '../components/ui';

export function Account(){
    const { meta, user, businesses, refresh, toast } = useApp();
    const [form, setForm] = useState({ name: user.name, bairro: user.bairro || '', images: user.avatar_url ? [user.avatar_url] : [] });
    const [password, setPassword] = useState({ current: '', next: '' });
    const [busy, setBusy] = useState(false);

    async function saveProfile(event){
        event.preventDefault();
        setBusy(true);
        try{
            await api('/auth/me', { method: 'PUT', body: { name: form.name, bairro: form.bairro || null, avatar_url: form.images[0] || null } });
            await refresh();
            toast('Dados atualizados.');
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(false);
    }

    async function savePassword(event){
        event.preventDefault();
        setBusy(true);
        try{
            await api('/auth/password', { method: 'PUT', body: password });
            setPassword({ current: '', next: '' });
            toast('Senha alterada.');
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(false);
    }

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Sua conta" title={`Olá, ${user.name.split(' ')[0]}.`} subtitle={user.email} />

            <nav className="menu-list card" aria-label="Atalhos da conta">
                <Link to="/notificacoes"><Bell size={22} aria-hidden="true" /> Notificações</Link>
                <Link to="/pedidos"><Receipt size={22} aria-hidden="true" /> Meus pedidos</Link>
                <Link to="/cupons?aba=meus"><Ticket size={22} aria-hidden="true" /> Meus cupons</Link>
                {businesses.length > 0
                    ? <Link to="/painel"><ChartLineUp size={22} aria-hidden="true" /> Painel de controle da loja</Link>
                    : <Link to="/comercio/novo"><Storefront size={22} aria-hidden="true" /> Cadastrar meu comércio</Link>}
                <Link to="/comercio/novo?indicar=1"><PushPin size={22} aria-hidden="true" /> Indicar um comércio do bairro</Link>
                <Link to="/planos"><Crown size={22} aria-hidden="true" /> Planos e anúncios</Link>
                {user.role === 'admin' && <Link to="/admin"><ShieldCheck size={22} aria-hidden="true" /> Administração</Link>}
            </nav>

            <form className="card stack form-card" onSubmit={saveProfile}>
                <h2>Meus dados</h2>
                <ImagePicker value={form.images} onChange={(images) => setForm((current) => ({ ...current, images }))} label="Foto de perfil" />
                <Field label="Nome">
                    <input className="input" value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required minLength={2} maxLength={80} />
                </Field>
                <Field label="Bairro">
                    <select className="input" value={form.bairro} onChange={(event) => setForm((current) => ({ ...current, bairro: event.target.value }))}>
                        <option value="">Prefiro não informar</option>
                        {meta.bairros.map((bairro) => <option key={bairro.name} value={bairro.name}>{bairro.name}</option>)}
                    </select>
                </Field>
                <button className="btn" disabled={busy}>Salvar</button>
            </form>

            <form className="card stack form-card" onSubmit={savePassword}>
                <h2>Trocar senha</h2>
                <Field label="Senha atual">
                    <input className="input" type="password" value={password.current} onChange={(event) => setPassword((current) => ({ ...current, current: event.target.value }))} required autoComplete="current-password" />
                </Field>
                <Field label="Nova senha" hint="Pelo menos 8 caracteres.">
                    <input className="input" type="password" value={password.next} onChange={(event) => setPassword((current) => ({ ...current, next: event.target.value }))} required minLength={8} maxLength={72} autoComplete="new-password" />
                </Field>
                <button className="btn btn--soft" disabled={busy}>Alterar senha</button>
            </form>
        </div>
    );
}

export function Notifications(){
    const { refresh } = useApp();
    const list = useLoad(() => api('/notifications'), []);

    // Abrir a tela já marca tudo como lido (e zera o contador do sino).
    useEffect(() => {
        if(list.data && list.data.notifications.some((item) => !item.read)){
            api('/notifications/read', { method: 'POST' }).then(refresh).catch(() => {});
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [list.data]);

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Fique por dentro" title="Notificações." />
            {list.loading && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && list.data.notifications.length === 0 && (
                <Empty icon={Bell} title="Nada por aqui ainda">Siga os comércios que você gosta para ser avisado das novidades e das ofertas.</Empty>
            )}
            <div className="stack stack--sm">
                {list.data && list.data.notifications.map((item) => {
                    const content = (
                        <>
                            <strong>{item.title}</strong>
                            {item.body && <span>{item.body}</span>}
                            <small className="muted">{timeAgo(item.created_at)}</small>
                        </>
                    );
                    const className = `notification card${item.read ? '' : ' is-new'}`;
                    return item.link
                        ? <Link key={item.id} to={item.link} className={className}>{content}</Link>
                        : <div key={item.id} className={className}>{content}</div>;
                })}
            </div>
        </div>
    );
}

export function Coupons(){
    const { user } = useApp();
    const params = new URLSearchParams(window.location.search);
    const [tab, setTab] = useState(params.get('aba') === 'meus' && user ? 'mine' : 'all');
    const available = useLoad(() => api('/coupons'), [user && user.id]);
    const mine = useLoad(() => (user ? api('/coupons/mine') : Promise.resolve({ coupons: [] })), [user && user.id, tab]);
    const current = tab === 'all' ? available : mine;

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Economize no bairro" title="Cupons." subtitle="Pegue o cupom e mostre o código no balcão do comércio." />
            {user && (
                <Tabs options={[{ id: 'all', name: 'Disponíveis' }, { id: 'mine', name: 'Meus cupons' }]} value={tab} onChange={setTab} label="Cupons" />
            )}
            {current.loading && <Loading />}
            {current.error && <ErrorBox message={current.error} onRetry={current.reload} />}
            {current.data && current.data.coupons.length === 0 && (
                <Empty icon={Ticket} title={tab === 'all' ? 'Nenhum cupom disponível agora' : 'Você ainda não pegou nenhum cupom'}>
                    {tab === 'all' ? 'Os comércios assinantes criam cupons por aqui. Volte em breve.' : 'Veja os cupons disponíveis e garanta o seu.'}
                </Empty>
            )}
            <div className="stack stack--sm">
                {current.data && current.data.coupons.map((coupon) => <CouponCard key={`${tab}-${coupon.id}`} coupon={coupon} />)}
            </div>
        </div>
    );
}
