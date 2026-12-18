import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Receipt, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { dateTimeBR, money, whatsappLink } from '../lib/format';
import { FULFILLMENT, ORDER_STATUS, PAYMENT_METHODS } from '../lib/orders';
import { Empty, ErrorBox, Loading, Logo, PageHead } from '../components/ui';

const ACTIVE = ['new', 'accepted', 'ready', 'delivering'];

// "Meus pedidos": o que o morador pediu nas lojas, com a situação de cada pedido.
export function MyOrders(){
    const { meta, toast } = useApp();
    const list = useLoad(() => api('/orders/mine'), []);
    const orders = list.data ? list.data.orders : [];
    const hasActive = orders.some((order) => ACTIVE.includes(order.status));

    // Enquanto há pedido em andamento, a tela se atualiza sozinha.
    useEffect(() => {
        if(!hasActive){
            return undefined;
        }
        const timer = setInterval(list.reload, 30000);
        return () => clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hasActive]);

    async function cancel(order){
        if(!window.confirm(`Cancelar o pedido #${order.code}?`)){
            return;
        }
        try{
            await api(`/orders/${order.id}/cancel`, { method: 'POST' });
            toast('Pedido cancelado.');
            list.reload();
        }catch(error){
            toast(error.message, 'error');
            list.reload();
        }
    }

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Suas compras no bairro" title="Meus pedidos." subtitle="Acompanhe cada etapa. O pagamento é feito direto com a loja." />
            {list.loading && !list.data && <Loading />}
            {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
            {list.data && orders.length === 0 && (
                <Empty icon={Receipt} title="Você ainda não fez pedidos">
                    <Link className="btn btn--sm" to="/mapa">Encontrar uma loja</Link>
                </Empty>
            )}
            {orders.map((order) => {
                const status = ORDER_STATUS[order.status];
                return (
                    <article className="order card" key={order.id}>
                        <header>
                            <Link to={`/c/${order.business_slug}`} className="order__store">
                                <Logo src={order.business_logo} name={order.business_name} size={40} />
                                <span>
                                    <strong>{order.business_name}</strong>
                                    <small className="muted">Pedido #{order.code} · {dateTimeBR(order.created_at)}</small>
                                </span>
                            </Link>
                            <span className={`tag tag--${status.tone}`}>{status.label}</span>
                        </header>
                        <ul className="order-lines">
                            {order.items.map((item, index) => (
                                <li key={index}><span>{item.quantity}x {item.name}</span><strong>{money(item.price_cents * item.quantity)}</strong></li>
                            ))}
                            {order.delivery_fee_cents > 0 && <li><span>Taxa de entrega</span><strong>{money(order.delivery_fee_cents)}</strong></li>}
                            <li className="order-lines__total"><span>Total</span><strong>{money(order.total_cents)}</strong></li>
                        </ul>
                        <p className="muted">
                            {FULFILLMENT[order.fulfillment]}{order.address ? `: ${order.address}` : ''} · {PAYMENT_METHODS[order.payment_method]}
                        </p>
                        {order.status === 'cancelled' && order.cancel_reason && <p className="form-error">{order.cancel_reason}</p>}
                        {order.payment_method === 'pix' && order.business_pix_key && ACTIVE.includes(order.status) && (
                            <p className="notice notice--ok"><span><strong>Pix da loja:</strong> {order.business_pix_key}</span></p>
                        )}
                        <div className="row row--wrap">
                            {order.business_whatsapp && (
                                <a className="btn btn--soft btn--sm" href={whatsappLink(order.business_whatsapp, `Olá! É sobre o pedido #${order.code} feito pelo ${meta.app.name}.`)} target="_blank" rel="noreferrer">
                                    <WhatsappLogo size={18} aria-hidden="true" /> Falar com a loja
                                </a>
                            )}
                            {order.status === 'new' && <button className="btn btn--ghost btn--sm" onClick={() => cancel(order)}>Cancelar pedido</button>}
                        </div>
                    </article>
                );
            })}
        </div>
    );
}
