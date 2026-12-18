import { useState } from 'react';
import { useApp } from '../lib/app';
import { WEEKDAYS, parseMoney } from '../lib/format';
import { ImagePicker } from './ImagePicker';
import { MapPicker } from './MapView';
import { Field } from './ui';

const DEFAULT_HOURS = {
    0: null,
    1: { open: '08:00', close: '18:00' },
    2: { open: '08:00', close: '18:00' },
    3: { open: '08:00', close: '18:00' },
    4: { open: '08:00', close: '18:00' },
    5: { open: '08:00', close: '18:00' },
    6: { open: '08:00', close: '12:00' }
};

function toForm(initial){
    const source = initial || {};
    return {
        name: source.name || '',
        category: source.category || '',
        bairro: source.bairro || '',
        description: source.description || '',
        whatsapp: source.whatsapp || '',
        phone: source.phone || '',
        instagram: source.instagram || '',
        website: source.website || '',
        address: source.address || '',
        document: source.document || '',
        delivery: Boolean(source.delivery),
        orders_enabled: source.orders_enabled === undefined ? true : Boolean(source.orders_enabled),
        delivery_fee: source.delivery_fee_cents ? (source.delivery_fee_cents / 100).toFixed(2).replace('.', ',') : '',
        pix_key: source.pix_key || '',
        lat: source.lat === undefined ? null : source.lat,
        lng: source.lng === undefined ? null : source.lng,
        logo: source.logo_url ? [source.logo_url] : [],
        cover: source.cover_url ? [source.cover_url] : [],
        hours: source.hours || DEFAULT_HOURS
    };
}

// Formulário do comércio. "suggestion" é a versão curta, para o morador indicar um ponto do bairro.
export function BusinessForm({ initial, suggestion = false, submitLabel, onSubmit }){
    const { meta } = useApp();
    const [form, setForm] = useState(() => toForm(initial));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    function set(key, value){
        setForm((current) => ({ ...current, [key]: value }));
    }

    function setHours(day, patch){
        setForm((current) => ({ ...current, hours: { ...current.hours, [day]: patch === null ? null : { ...(current.hours[day] || { open: '08:00', close: '18:00' }), ...patch } } }));
    }

    async function submit(event){
        event.preventDefault();
        setBusy(true);
        setError(null);
        try{
            await onSubmit({
                name: form.name,
                category: form.category,
                bairro: form.bairro,
                description: form.description,
                whatsapp: form.whatsapp,
                phone: form.phone,
                instagram: form.instagram,
                website: form.website,
                address: form.address,
                document: form.document,
                delivery: form.delivery,
                orders_enabled: form.orders_enabled,
                delivery_fee_cents: form.delivery_fee ? (parseMoney(form.delivery_fee) || 0) : 0,
                pix_key: form.pix_key,
                lat: form.lat,
                lng: form.lng,
                logo_url: form.logo[0] || null,
                cover_url: form.cover[0] || null,
                hours: suggestion ? null : form.hours
            });
        }catch(failure){
            setError(failure.message);
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
        }
        setBusy(false);
    }

    const center = meta.bairros.find((bairro) => bairro.name === form.bairro) || null;

    return (
        <form className="stack stack--lg" onSubmit={submit}>
            <section className="card stack form-card">
                <h2>Sobre o comércio</h2>
                <Field label="Nome do comércio">
                    <input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required minLength={2} maxLength={80} placeholder="Ex.: Padaria Pão da Ilha" />
                </Field>
                <div className="grid-2">
                    <Field label="Categoria">
                        <select className="input" value={form.category} onChange={(event) => set('category', event.target.value)} required>
                            <option value="" disabled>Escolha...</option>
                            {meta.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                        </select>
                    </Field>
                    <Field label="Bairro">
                        <select className="input" value={form.bairro} onChange={(event) => set('bairro', event.target.value)} required>
                            <option value="" disabled>Escolha...</option>
                            {meta.bairros.map((bairro) => <option key={bairro.name} value={bairro.name}>{bairro.name}</option>)}
                        </select>
                    </Field>
                </div>
                <Field label={suggestion ? 'O que tem lá? (opcional)' : 'Descrição'} hint={suggestion ? null : 'Conte o que você vende ou faz. Aparece no perfil e ajuda na busca.'}>
                    <textarea className="input" rows={3} value={form.description} onChange={(event) => set('description', event.target.value)} maxLength={600} />
                </Field>
                {!suggestion && (
                    <div className="grid-2">
                        <div>
                            <span className="field__label">Logo</span>
                            <ImagePicker value={form.logo} onChange={(value) => set('logo', value)} label="Enviar logo" />
                        </div>
                        <div>
                            <span className="field__label">Foto de capa</span>
                            <ImagePicker value={form.cover} onChange={(value) => set('cover', value)} label="Enviar capa" shape="wide" />
                        </div>
                    </div>
                )}
            </section>

            <section className="card stack form-card">
                <h2>Contato</h2>
                <div className="grid-2">
                    <Field label={`WhatsApp${suggestion ? ' (opcional)' : ''}`} hint="Com DDD. É por aqui que os clientes chamam.">
                        <input className="input" type="tel" inputMode="tel" value={form.whatsapp} onChange={(event) => set('whatsapp', event.target.value)} placeholder="27 99999-0000" maxLength={20} />
                    </Field>
                    <Field label="Telefone fixo (opcional)">
                        <input className="input" type="tel" inputMode="tel" value={form.phone} onChange={(event) => set('phone', event.target.value)} placeholder="27 3333-0000" maxLength={20} />
                    </Field>
                </div>
                {!suggestion && (
                    <div className="grid-2">
                        <Field label="Instagram (opcional)">
                            <input className="input" value={form.instagram} onChange={(event) => set('instagram', event.target.value)} placeholder="@seucomercio" maxLength={40} />
                        </Field>
                        <Field label="CPF ou CNPJ (opcional)" hint="Usado só na cobrança do Pix. Nunca aparece no perfil.">
                            <input className="input" inputMode="numeric" value={form.document} onChange={(event) => set('document', event.target.value)} maxLength={18} />
                        </Field>
                    </div>
                )}
                {!suggestion && (
                    <Field label="Site ou página (opcional)" hint="Site, cardápio on-line ou página do Facebook.">
                        <input className="input" inputMode="url" autoCapitalize="none" value={form.website} onChange={(event) => set('website', event.target.value)} placeholder="www.seucomercio.com.br" maxLength={200} />
                    </Field>
                )}
            </section>

            {!suggestion && (
                <section className="card stack form-card">
                    <h2>Vendas pelo aplicativo</h2>
                    <p className="muted">Com o catálogo cadastrado, o cliente faz o pedido pelo aplicativo e você conduz tudo em Pedidos. O pagamento é feito direto com você.</p>
                    <label className="check">
                        <input type="checkbox" checked={form.orders_enabled} onChange={(event) => set('orders_enabled', event.target.checked)} />
                        <span>Receber pedidos pelo aplicativo</span>
                    </label>
                    <label className="check">
                        <input type="checkbox" checked={form.delivery} onChange={(event) => set('delivery', event.target.checked)} />
                        <span>Faz entrega</span>
                    </label>
                    <div className="grid-2">
                        <Field label="Taxa de entrega (R$)" hint="Em branco = entrega grátis.">
                            <input className="input" inputMode="decimal" value={form.delivery_fee} onChange={(event) => set('delivery_fee', event.target.value)} placeholder="5,00" disabled={!form.delivery} />
                        </Field>
                        <Field label="Chave Pix (opcional)" hint="Aparece para o cliente depois que ele faz o pedido.">
                            <input className="input" value={form.pix_key} onChange={(event) => set('pix_key', event.target.value)} maxLength={80} placeholder="CNPJ, telefone, e-mail ou chave aleatória" />
                        </Field>
                    </div>
                </section>
            )}

            <section className="card stack form-card">
                <h2>Onde fica</h2>
                <Field label="Endereço (opcional)">
                    <input className="input" value={form.address} onChange={(event) => set('address', event.target.value)} maxLength={160} placeholder="Rua, número, ponto de referência" />
                </Field>
                <div>
                    <span className="field__label">Local no mapa</span>
                    <p className="field__hint">Toque no mapa para marcar a porta do comércio. Dá para arrastar o pino.</p>
                    <MapPicker value={{ lat: form.lat, lng: form.lng }} center={center} onChange={({ lat, lng }) => setForm((current) => ({ ...current, lat, lng }))} />
                    <p className="field__hint" role="status">
                        {form.lat !== null ? 'Local marcado. ' : 'Ainda sem local: o comércio aparece na lista, mas não no mapa.'}
                        {form.lat !== null && <button type="button" className="link" onClick={() => setForm((current) => ({ ...current, lat: null, lng: null }))}>Remover marcação</button>}
                    </p>
                </div>
            </section>

            {!suggestion && (
                <section className="card stack form-card">
                    <h2>Horário de funcionamento</h2>
                    <div className="hours-editor">
                        {WEEKDAYS.map((day, index) => {
                            const slot = form.hours[index];
                            return (
                                <div className="hours-editor__row" key={day}>
                                    <label className="check">
                                        <input type="checkbox" checked={Boolean(slot)} onChange={(event) => setHours(index, event.target.checked ? {} : null)} />
                                        <span>{day}</span>
                                    </label>
                                    {slot ? (
                                        <span className="hours-editor__times">
                                            <input className="input" type="time" value={slot.open} onChange={(event) => setHours(index, { open: event.target.value })} aria-label={`${day}: abre às`} required />
                                            <span>às</span>
                                            <input className="input" type="time" value={slot.close} onChange={(event) => setHours(index, { close: event.target.value })} aria-label={`${day}: fecha às`} required />
                                        </span>
                                    ) : <span className="muted">Fechado</span>}
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn--big btn--block" disabled={busy}>{busy ? 'Salvando...' : submitLabel}</button>
        </form>
    );
}
