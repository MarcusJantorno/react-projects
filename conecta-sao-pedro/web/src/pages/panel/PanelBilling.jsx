import { useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { dateBR, dateTimeBR, money } from '../../lib/format';
import { PaymentModal } from '../../components/PaymentModal';
import { ErrorBox, Loading } from '../../components/ui';

const STATUS = {
    pending: { label: 'Aguardando', tone: 'warn' },
    approved: { label: 'Pago', tone: 'ok' },
    rejected: { label: 'Recusado', tone: 'danger' },
    cancelled: { label: 'Cancelado', tone: 'muted' },
    expired: { label: 'Expirado', tone: 'muted' },
    refunded: { label: 'Devolvido', tone: 'muted' }
};
const METHODS = { pix: 'Pix', checkout: 'Cartão/boleto', manual: 'Administração' };

// Plano e pagamentos: assinar, renovar (soma 30 dias) ou trocar de plano.
export function PanelBilling({ business, onChanged }){
    const { meta, toast } = useApp();
    const summary = useLoad(() => api(`/billing/summary?business_id=${business.id}`), [business.id]);
    const [paying, setPaying] = useState(null);

    if(summary.loading && !summary.data){
        return <Loading />;
    }
    if(summary.error){
        return <ErrorBox message={summary.error} onRetry={summary.reload} />;
    }
    const { subscription, payments, provider } = summary.data;
    const active = subscription && subscription.active;

    function choose(plan){
        const switching = active && subscription.plan_id !== plan.id && !subscription.is_trial;
        if(switching && !window.confirm(`Trocar para o ${plan.name}? O novo período de ${plan.days} dias começa hoje e os dias restantes do plano atual não são somados.`)){
            return;
        }
        setPaying(plan);
    }

    async function recheck(payment){
        try{
            const data = await api(`/billing/payments/${payment.id}`);
            toast(data.payment.status === 'approved' ? 'Pagamento confirmado!' : 'Ainda não recebemos a confirmação deste pagamento.', data.payment.status === 'approved' ? 'ok' : 'info');
            summary.reload();
            onChanged();
        }catch(error){
            toast(error.message, 'error');
        }
    }

    return (
        <div className="stack stack--lg">
            {provider === 'simulado' && (
                <p className="notice notice--warn">
                    <span><strong>Pagamentos em modo de teste.</strong> Nenhum valor é cobrado; a tela de pagamento tem um botão para simular a aprovação.</span>
                </p>
            )}

            {provider === 'manual' && (
                <p className="notice notice--warn">
                    <span><strong>Pagamento pelo aplicativo ainda não está ativo.</strong> Combine o pagamento com a administração: o plano é liberado na hora e aparece aqui.</span>
                </p>
            )}

            <section className="plans">
                {meta.plans.map((plan) => {
                    const current = active && subscription.plan_id === plan.id;
                    return (
                        <article key={plan.id} className={`plan card${current ? ' plan--current' : ''}`}>
                            {current && <span className="plan__flag">Seu plano</span>}
                            <h2>{plan.name}</h2>
                            <p className="muted">{plan.description}</p>
                            <p className="plan__price"><strong>{money(plan.price_cents)}</strong> / mês</p>
                            <ul>
                                {plan.highlights.map((item) => (
                                    <li key={item}><Check size={18} weight="bold" aria-hidden="true" /> {item}</li>
                                ))}
                            </ul>
                            {current && <p className="muted">Ativo até {dateBR(subscription.current_period_end)} ({subscription.days_left} {subscription.days_left === 1 ? 'dia restante' : 'dias restantes'}).</p>}
                            <button className={`btn btn--block${current ? ' btn--soft' : ''}`} onClick={() => choose(plan)}>
                                {current ? `Renovar por mais ${plan.days} dias` : active ? 'Trocar para este plano' : 'Assinar agora'}
                            </button>
                        </article>
                    );
                })}
            </section>
            <p className="muted center">Sem fidelidade e sem cobrança automática: cada pagamento libera 30 dias.</p>

            <section className="stack">
                <h2 className="section-title">Histórico de pagamentos</h2>
                {payments.length === 0 && <p className="muted">Nenhum pagamento ainda.</p>}
                {payments.length > 0 && (
                    <ul className="table-list card">
                        {payments.map((payment) => {
                            const status = STATUS[payment.status] || STATUS.pending;
                            return (
                                <li key={payment.id}>
                                    <span>
                                        <strong>{payment.description}</strong>
                                        <small className="muted">{dateTimeBR(payment.paid_at || payment.created_at)} · {METHODS[payment.method] || payment.method}</small>
                                    </span>
                                    <span className="table-list__value">
                                        <strong>{money(payment.amount_cents)}</strong>
                                        <span className={`tag tag--${status.tone}`}>{status.label}</span>
                                    </span>
                                    {payment.status === 'pending' && (
                                        <button className="btn btn--ghost btn--sm" onClick={() => recheck(payment)}>Verificar</button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            {paying && (
                <PaymentModal
                    title={`${paying.name} · ${business.name}`}
                    amountCents={paying.price_cents}
                    charge={{ business_id: business.id, kind: 'plan', plan_id: paying.id }}
                    onClose={() => { setPaying(null); summary.reload(); }}
                    onPaid={() => { summary.reload(); onChanged(); }}
                />
            )}
        </div>
    );
}
