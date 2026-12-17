import { useCallback, useEffect, useState } from 'react';
import { ArrowSquareOut, CheckCircle, Copy, CreditCard, QrCode, WarningCircle } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp } from '../lib/app';
import { money } from '../lib/format';
import { Modal } from './ui';

function Countdown({ until }){
    const [left, setLeft] = useState(() => Math.max(0, new Date(until).getTime() - Date.now()));
    useEffect(() => {
        const timer = setInterval(() => setLeft(Math.max(0, new Date(until).getTime() - Date.now())), 1000);
        return () => clearInterval(timer);
    }, [until]);
    const minutes = Math.floor(left / 60000);
    const seconds = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
    return <span>{minutes}:{seconds}</span>;
}

// Pagamento de um plano ou de um anúncio. O Pix é confirmado sozinho: a tela consulta o servidor a cada 4 segundos.
//   charge = { business_id, kind: 'plan' | 'ad', plan_id?, ad_id? }
export function PaymentModal({ title, amountCents, charge, onClose, onPaid }){
    const { toast } = useApp();
    const [payment, setPayment] = useState(null);
    const [provider, setProvider] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [copied, setCopied] = useState(false);

    async function start(method){
        setBusy(true);
        setError(null);
        try{
            const data = await api('/billing/checkout', { method: 'POST', body: { ...charge, method } });
            setPayment(data.payment);
            setProvider(data.provider);
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    const paymentId = payment ? payment.id : null;
    const pending = payment ? payment.status === 'pending' : false;

    const check = useCallback(async () => {
        try{
            const data = await api(`/billing/payments/${paymentId}`);
            setPayment(data.payment);
        }catch{
            // Falha passageira de rede: a próxima consulta tenta de novo.
        }
    }, [paymentId]);

    useEffect(() => {
        if(!paymentId || !pending){
            return undefined;
        }
        const timer = setInterval(check, 4000);
        return () => clearInterval(timer);
    }, [paymentId, pending, check]);

    useEffect(() => {
        if(payment && payment.status === 'approved'){
            onPaid(payment);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [payment && payment.status]);

    async function copy(){
        try{
            await navigator.clipboard.writeText(payment.pix_code);
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        }catch{
            toast('Não deu para copiar automaticamente. Selecione o código e copie.', 'error');
        }
    }

    async function simulate(){
        setBusy(true);
        try{
            const data = await api(`/billing/payments/${payment.id}/simulate`, { method: 'POST' });
            setPayment(data.payment);
        }catch(failure){
            toast(failure.message, 'error');
        }
        setBusy(false);
    }

    const simulated = provider === 'simulado';

    return (
        <Modal title="Pagamento" onClose={onClose}>
            <div className="pay">
                <div className="pay__summary">
                    <span>{title}</span>
                    <strong>{money(amountCents)}</strong>
                </div>

                {!payment && (
                    <>
                        <p className="muted">Como você quer pagar?</p>
                        <button className="pay__method" onClick={() => start('pix')} disabled={busy}>
                            <QrCode size={28} aria-hidden="true" />
                            <span>
                                <strong>Pix</strong>
                                <small>Liberação na hora, pelo QR Code ou copia e cola.</small>
                            </span>
                        </button>
                        <button className="pay__method" onClick={() => start('checkout')} disabled={busy}>
                            <CreditCard size={28} aria-hidden="true" />
                            <span>
                                <strong>Cartão ou boleto</strong>
                                <small>Pagamento na página segura do Mercado Pago.</small>
                            </span>
                        </button>
                        {busy && <p className="muted" role="status">Gerando a cobrança...</p>}
                        {error && <p className="form-error" role="alert">{error}</p>}
                    </>
                )}

                {payment && simulated && payment.status === 'pending' && (
                    <div className="notice notice--warn">
                        <strong>Modo de teste</strong>
                        <span>Nenhum valor é cobrado. Este QR Code não é um Pix de verdade.</span>
                    </div>
                )}

                {payment && payment.status === 'pending' && payment.method === 'pix' && (
                    <>
                        <img className="pay__qr" src={payment.pix_qr} alt="QR Code do Pix" />
                        <p className="muted center">Abra o aplicativo do seu banco, escolha pagar com Pix e aponte a câmera para o código.</p>
                        <div className="pay__code">
                            <code>{payment.pix_code}</code>
                            <button className="btn btn--soft btn--sm" onClick={copy}>
                                <Copy size={16} aria-hidden="true" /> {copied ? 'Copiado!' : 'Copiar código'}
                            </button>
                        </div>
                        <p className="pay__wait" role="status">
                            <span className="spinner spinner--sm" /> Aguardando o pagamento · expira em <Countdown until={payment.expires_at} />
                        </p>
                    </>
                )}

                {payment && payment.status === 'pending' && payment.method === 'checkout' && (
                    <>
                        {payment.checkout_url ? (
                            <a className="btn btn--block" href={payment.checkout_url} target="_blank" rel="noreferrer">
                                Abrir pagamento no Mercado Pago <ArrowSquareOut size={18} aria-hidden="true" />
                            </a>
                        ) : (
                            <p className="muted">No modo de teste não existe a página do Mercado Pago. Use o botão abaixo para simular a aprovação.</p>
                        )}
                        <p className="pay__wait" role="status">
                            <span className="spinner spinner--sm" /> Assim que o pagamento for aprovado, esta tela atualiza sozinha.
                        </p>
                    </>
                )}

                {payment && payment.status === 'pending' && simulated && (
                    <button className="btn btn--ghost btn--block" onClick={simulate} disabled={busy}>Simular pagamento aprovado</button>
                )}

                {payment && payment.status === 'approved' && (
                    <div className="pay__done" role="status">
                        <CheckCircle size={56} weight="fill" aria-hidden="true" />
                        <strong>Pagamento confirmado!</strong>
                        <p className="muted">{charge.kind === 'plan' ? 'Seu plano já está ativo. Bora publicar?' : 'Seu anúncio já está no ar.'}</p>
                        <button className="btn btn--block" onClick={onClose}>Continuar</button>
                    </div>
                )}

                {payment && ['expired', 'rejected', 'cancelled'].includes(payment.status) && (
                    <div className="pay__done" role="alert">
                        <WarningCircle size={48} aria-hidden="true" />
                        <strong>{payment.status === 'expired' ? 'Este Pix expirou' : 'O pagamento não foi aprovado'}</strong>
                        <p className="muted">Nada foi cobrado. Você pode gerar uma nova cobrança.</p>
                        <button className="btn btn--block" onClick={() => setPayment(null)}>Tentar de novo</button>
                    </div>
                )}
            </div>
        </Modal>
    );
}
