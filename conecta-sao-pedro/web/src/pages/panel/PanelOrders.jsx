import { useEffect, useRef, useState } from 'react';
import { MapPin, Receipt, Storefront, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { money, timeAgo, whatsappLink } from '../../lib/format';
import { ORDER_STATUS, PAYMENT_METHODS } from '../../lib/orders';
import { Empty, ErrorBox, Loading, Tabs } from '../../components/ui';

// O próximo passo de cada pedido, do ponto de vista da loja.
function nextStep(order){
    if(order.status === 'new'){
        return { status: 'accepted', label: 'Aceitar pedido' };
    }
    if(order.status === 'accepted'){
        return order.fulfillment === 'delivery'
            ? { status: 'delivering', label: 'Saiu para entrega' }
            : { status: 'ready', label: 'Pronto para retirada' };
    }
    if(order.status === 'ready' || order.status === 'delivering'){
        return { status: 'done', label: 'Concluir pedido' };
    }
    return null;
}

// Fila de pedidos da loja: aceitar, preparar, entregar e concluir. Atualiza sozinha a cada 20 segundos.
export function PanelOrders({ business, onChanged }){
    const { meta, toast } = useApp();
    const [group, setGroup] = useState('open');
    const list = useLoad(() => api(`/orders/store?business_id=${business.id}&group=${group}`), [business.id, group]);
    const [busy, setBusy] = useState(null);
    const lastNew = useRef(null);
    const counts = list.data ? list.data.counts : { new: 0, open: 0, done: 0, cancelled: 0 };

    useEffect(() => {
        const timer = setInterval(list.reload, 20000);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Chegou pedido novo desde a última olhada: avisa na tela e atualiza o contador do menu.
    useEffect(() => {
        if(!list.data){
            return;
        }
        if(lastNew.current !== null && counts.new > lastNew.current){
            toast('Chegou pedido novo!', 'info');
        }
        if(lastNew.current !== counts.new){
            lastNew.current = counts.new;
            onChanged();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [counts.new, list.data]);

    async function move(order, status, reason){
        setBusy(order.id);
        try{
            await api(`/orders/${order.id}`, { method: 'PATCH', body: { status, reason } });
            toast(status === 'cancelled' ? 'Pedido cancelado. O cliente foi avisado.' : 'Pedido atualizado. O cliente foi avisado.');
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(null);
        list.reload();
    }

    function cancel(order){
        const reason = window.prompt(order.status === 'new' ? 'Recusar este pedido? Diga o motivo para o cliente (opcional):' : 'Cancelar este pedido? Diga o motivo para o cliente (opcional):', '');
        if(reason === null){
            return;
        }
        move(order, 'cancelled', reason);
    }

    const orders = list.data ? list.data.orders : [];
    const tabs = [
        { id: 'open', name: `Em aberto (${counts.open})` },
        { id: 'done', name: `Concluídos (${counts.done})` },
        { id: 'cancelled', name: `Cancelados (${counts.cancelled})` }
    ];

    return (
        <div className="stack stack--lg">
            <Tabs options={tabs} value={group} onChange={setGroup} label="Pedidos por situação" />
            {list.loading && !list.data && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && orders.length === 0 && (
                <Empty icon={Receipt} title={group === 'open' ? 'Nenhum pedido em aberto' : 'Nada por aqui ainda'}>
                    {group === 'open' ? 'Quando um cliente pedir pelo catálogo, o pedido aparece aqui e você é avisado.' : null}
                </Empty>
            )}
            <div className="stack">
                {orders.map((order) => {
                    const status = ORDER_STATUS[order.status];
                    const step = nextStep(order);
                    const message = `Olá, ${order.customer_name.split(' ')[0]}! Aqui é de ${business.name}, sobre o pedido #${order.code} feito pelo ${meta.app.name}.`;
                    return (
                        <article className={`order card${order.status === 'new' ? ' is-new' : ''}`} key={order.id}>
                            <header>
                                <span className="order__store">
                                    <span>
                                        <strong>Pedido #{order.code}</strong>
                                        <small className="muted">{order.customer_name} · {timeAgo(order.created_at)}</small>
                                    </span>
                                </span>
                                <span className={`tag tag--${status.tone}`}>{status.store}</span>
                            </header>
                            <ul className="order-lines">
                                {order.items.map((item, index) => (
                                    <li key={index}><span>{item.quantity}x {item.name}</span><strong>{money(item.price_cents * item.quantity)}</strong></li>
                                ))}
                                {order.delivery_fee_cents > 0 && <li><span>Taxa de entrega</span><strong>{money(order.delivery_fee_cents)}</strong></li>}
                                <li className="order-lines__total"><span>Total · {PAYMENT_METHODS[order.payment_method]}</span><strong>{money(order.total_cents)}</strong></li>
                            </ul>
                            <p className="order__where">
                                {order.fulfillment === 'delivery'
                                    ? <><MapPin size={18} aria-hidden="true" /> Entregar em: {order.address}</>
                                    : <><Storefront size={18} aria-hidden="true" /> Cliente retira na loja</>}
                            </p>
                            {order.note && <p className="notice notice--warn"><span><strong>Observação:</strong> {order.note}</span></p>}
                            {order.status === 'cancelled' && order.cancel_reason && <p className="muted">Motivo: {order.cancel_reason}</p>}
                            <div className="row row--wrap">
                                {step && <button className="btn btn--sm row__grow" disabled={busy === order.id} onClick={() => move(order, step.status)}>{step.label}</button>}
                                {order.customer_phone && (
                                    <a className="btn btn--soft btn--sm" href={whatsappLink(order.customer_phone, message)} target="_blank" rel="noreferrer">
                                        <WhatsappLogo size={18} aria-hidden="true" /> Cliente
                                    </a>
                                )}
                                {step && <button className="btn btn--ghost btn--sm" disabled={busy === order.id} onClick={() => cancel(order)}>{order.status === 'new' ? 'Recusar' : 'Cancelar'}</button>}
                            </div>
                        </article>
                    );
                })}
            </div>
        </div>
    );
}
