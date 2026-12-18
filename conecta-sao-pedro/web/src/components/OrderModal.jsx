import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle, Copy, WhatsappLogo } from '@phosphor-icons/react';
import { api } from '../lib/api';
import { useApp } from '../lib/app';
import { money, whatsappLink } from '../lib/format';
import { FULFILLMENT, PAYMENT_METHODS } from '../lib/orders';
import { Field, Modal } from './ui';

const PHONE_KEY = 'csp_telefone';

// Fechamento do pedido: retirada ou entrega, forma de pagamento e contato.
// O pagamento é combinado com a loja; o aplicativo só registra e acompanha o pedido.
//   lines = [{ id, name, price_cents, quantity }]
export function OrderModal({ business, lines, onClose, onSent }){
    const { meta, toast } = useApp();
    const [form, setForm] = useState({
        fulfillment: 'pickup',
        address: '',
        payment_method: 'pix',
        phone: localStorage.getItem(PHONE_KEY) || '',
        note: ''
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [result, setResult] = useState(null);

    function set(key, value){
        setForm((current) => ({ ...current, [key]: value }));
    }

    const subtotal = lines.reduce((sum, line) => sum + line.price_cents * line.quantity, 0);
    const fee = form.fulfillment === 'delivery' ? business.delivery_fee_cents : 0;

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            const data = await api('/orders', {
                method: 'POST',
                body: {
                    business_id: business.id,
                    items: lines.map((line) => ({ product_id: line.id, quantity: line.quantity })),
                    fulfillment: form.fulfillment,
                    address: form.address,
                    payment_method: form.payment_method,
                    phone: form.phone,
                    note: form.note
                }
            });
            localStorage.setItem(PHONE_KEY, form.phone);
            setResult(data);
            onSent();
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    async function copyPix(){
        try{
            await navigator.clipboard.writeText(result.business.pix_key);
            toast('Chave Pix copiada.');
        }catch{
            toast('Não deu para copiar. Selecione a chave e copie.', 'error');
        }
    }

    if(result){
        const order = result.order;
        const message = `Olá! Fiz o pedido #${order.code} pelo ${meta.app.name}, no valor de ${money(order.total_cents)}.`;
        return (
            <Modal title="Pedido enviado" onClose={onClose}>
                <div className="pay__done" role="status">
                    <CheckCircle size={56} weight="fill" aria-hidden="true" />
                    <strong>Pedido #{order.code} enviado!</strong>
                    <p className="muted">A loja vai confirmar em instantes. Você recebe um aviso a cada etapa e acompanha tudo em Meus pedidos.</p>
                    {order.payment_method === 'pix' && (
                        result.business.pix_key ? (
                            <div className="notice notice--ok pix-key">
                                <span>
                                    <strong>Pague {money(order.total_cents)} pelo Pix da loja</strong>
                                    <code>{result.business.pix_key}</code>
                                </span>
                                <button className="btn btn--soft btn--sm" onClick={copyPix}><Copy size={16} aria-hidden="true" /> Copiar</button>
                            </div>
                        ) : <p className="muted">A loja informa a chave Pix quando confirmar o pedido.</p>
                    )}
                    <Link className="btn btn--block" to="/pedidos" onClick={onClose}>Acompanhar pedido</Link>
                    {result.business.whatsapp && (
                        <a className="btn btn--ghost btn--block" href={whatsappLink(result.business.whatsapp, message)} target="_blank" rel="noreferrer">
                            <WhatsappLogo size={18} aria-hidden="true" /> Avisar a loja pelo WhatsApp
                        </a>
                    )}
                </div>
            </Modal>
        );
    }

    return (
        <Modal title={`Pedido em ${business.name}`} onClose={onClose}>
            <form className="stack" onSubmit={submit}>
                <ul className="order-lines">
                    {lines.map((line) => (
                        <li key={line.id}>
                            <span>{line.quantity}x {line.name}</span>
                            <strong>{money(line.price_cents * line.quantity)}</strong>
                        </li>
                    ))}
                    {fee > 0 && <li><span>Taxa de entrega</span><strong>{money(fee)}</strong></li>}
                    <li className="order-lines__total"><span>Total</span><strong>{money(subtotal + fee)}</strong></li>
                </ul>

                <fieldset className="options options--two">
                    <legend className="field__label">Como você quer receber?</legend>
                    <label className={`option${form.fulfillment === 'pickup' ? ' is-on' : ''}`}>
                        <input type="radio" name="fulfillment" checked={form.fulfillment === 'pickup'} onChange={() => set('fulfillment', 'pickup')} />
                        <span>{FULFILLMENT.pickup}</span>
                        <small className="muted">Sem taxa</small>
                    </label>
                    {business.delivery && (
                        <label className={`option${form.fulfillment === 'delivery' ? ' is-on' : ''}`}>
                            <input type="radio" name="fulfillment" checked={form.fulfillment === 'delivery'} onChange={() => set('fulfillment', 'delivery')} />
                            <span>{FULFILLMENT.delivery}</span>
                            <small className="muted">{business.delivery_fee_cents ? `Taxa de ${money(business.delivery_fee_cents)}` : 'Sem taxa'}</small>
                        </label>
                    )}
                </fieldset>

                {form.fulfillment === 'delivery' && (
                    <Field label="Endereço de entrega">
                        <input className="input" value={form.address} onChange={(event) => set('address', event.target.value)} required minLength={5} maxLength={200} placeholder="Rua, número, bairro e ponto de referência" autoComplete="street-address" />
                    </Field>
                )}

                <Field label="Como você vai pagar?" hint="O pagamento é feito direto com a loja.">
                    <select className="input" value={form.payment_method} onChange={(event) => set('payment_method', event.target.value)}>
                        {Object.entries(PAYMENT_METHODS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                </Field>
                <Field label="Seu WhatsApp" hint="Para a loja falar com você sobre o pedido.">
                    <input className="input" type="tel" inputMode="tel" value={form.phone} onChange={(event) => set('phone', event.target.value)} required placeholder="27 99999-0000" maxLength={20} autoComplete="tel" />
                </Field>
                <Field label="Observação (opcional)">
                    <input className="input" value={form.note} onChange={(event) => set('note', event.target.value)} maxLength={300} placeholder="Ex.: sem cebola, troco para R$ 50" />
                </Field>
                {error && <p className="form-error" role="alert">{error}</p>}
                <button className="btn btn--big btn--block" disabled={busy}>{busy ? 'Enviando...' : `Enviar pedido · ${money(subtotal + fee)}`}</button>
            </form>
        </Modal>
    );
}
