import { useState } from 'react';
import { PencilSimple, ShoppingBag, Trash } from '@phosphor-icons/react';
import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { money, parseMoney } from '../../lib/format';
import { ImagePicker } from '../../components/ImagePicker';
import { Empty, ErrorBox, Field, Loading } from '../../components/ui';
import { Paywall } from './Paywall';

const EMPTY = { id: null, name: '', section: '', price: '', description: '', images: [], available: true };

// Catálogo do comércio: produtos, pratos ou serviços com preço. O cliente monta o pedido e manda pelo WhatsApp.
export function PanelCatalog({ business }){
    const { toast } = useApp();
    const subscription = business.subscription;
    const canEdit = Boolean(subscription && subscription.active);
    const list = useLoad(() => api(`/products/mine?business_id=${business.id}`), [business.id]);
    const [form, setForm] = useState(EMPTY);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    function set(key, value){
        setForm((current) => ({ ...current, [key]: value }));
    }

    function edit(product){
        setForm({
            id: product.id,
            name: product.name,
            section: product.section,
            price: (product.price_cents / 100).toFixed(2).replace('.', ','),
            description: product.description,
            images: product.image_url ? [product.image_url] : [],
            available: product.available
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async function submit(event){
        event.preventDefault();
        const price = parseMoney(form.price);
        if(!price){
            setError('Informe o preço, por exemplo 24,90.');
            return;
        }
        setBusy(true);
        setError(null);
        const body = { business_id: business.id, name: form.name, section: form.section, price_cents: price, description: form.description, image_url: form.images[0] || null, available: form.available };
        try{
            if(form.id){
                await api(`/products/${form.id}`, { method: 'PUT', body });
                toast('Item atualizado.');
            }else{
                await api('/products', { method: 'POST', body });
                toast('Item adicionado ao catálogo.');
            }
            // Mantém a seção preenchida para cadastrar vários itens seguidos.
            setForm({ ...EMPTY, section: form.section });
            list.reload();
        }catch(failure){
            setError(failure.message);
        }
        setBusy(false);
    }

    async function remove(product){
        if(!window.confirm(`Apagar "${product.name}" do catálogo?`)){
            return;
        }
        try{
            await api(`/products/${product.id}`, { method: 'DELETE' });
            list.reload();
        }catch(failure){
            toast(failure.message, 'error');
        }
    }

    const products = list.data ? list.data.products : [];
    const sections = [...new Set(products.map((product) => product.section).filter(Boolean))];

    return (
        <div className="stack stack--lg">
            {canEdit ? (
                <form className="card stack form-card" onSubmit={submit}>
                    <h2>{form.id ? 'Editar item' : 'Novo item do catálogo'}</h2>
                    <p className="muted">Produtos, pratos ou serviços com preço. No seu perfil, o cliente escolhe os itens e envia o pedido pronto pelo WhatsApp.</p>
                    <Field label="Nome">
                        <input className="input" value={form.name} onChange={(event) => set('name', event.target.value)} required minLength={2} maxLength={80} placeholder="Ex.: Hambúrguer artesanal" />
                    </Field>
                    <div className="grid-2">
                        <Field label="Preço (R$)">
                            <input className="input" value={form.price} onChange={(event) => set('price', event.target.value)} inputMode="decimal" placeholder="24,90" required />
                        </Field>
                        <Field label="Seção (opcional)" hint="Agrupa os itens: Lanches, Bebidas, Serviços...">
                            <input className="input" value={form.section} onChange={(event) => set('section', event.target.value)} maxLength={40} list="secoes" placeholder="Lanches" />
                            <datalist id="secoes">
                                {sections.map((section) => <option key={section} value={section} />)}
                            </datalist>
                        </Field>
                    </div>
                    <Field label="Descrição (opcional)">
                        <input className="input" value={form.description} onChange={(event) => set('description', event.target.value)} maxLength={200} placeholder="Tamanho, ingredientes, o que acompanha" />
                    </Field>
                    <div>
                        <span className="field__label">Foto (opcional)</span>
                        <ImagePicker value={form.images} onChange={(images) => set('images', images)} label="Enviar foto" />
                    </div>
                    <label className="check">
                        <input type="checkbox" checked={form.available} onChange={(event) => set('available', event.target.checked)} />
                        <span>Disponível para pedido</span>
                    </label>
                    {error && <p className="form-error" role="alert">{error}</p>}
                    <div className="row">
                        {form.id && <button type="button" className="btn btn--ghost" onClick={() => setForm(EMPTY)}>Cancelar</button>}
                        <button className="btn row__grow" disabled={busy}>{busy ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Adicionar ao catálogo'}</button>
                    </div>
                </form>
            ) : (
                <Paywall title="O catálogo é para assinantes">Monte seu cardápio ou lista de produtos e receba pedidos prontos pelo WhatsApp.</Paywall>
            )}

            <section className="stack">
                <h2 className="section-title">Itens do catálogo ({products.length})</h2>
                {list.loading && <Loading />}
                {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
                {list.data && products.length === 0 && <Empty icon={ShoppingBag} title="Catálogo vazio">Cadastre o primeiro item para liberar o pedido pelo WhatsApp no seu perfil.</Empty>}
                {products.length > 0 && (
                    <ul className="table-list card">
                        {products.map((product) => (
                            <li key={product.id}>
                                <span>
                                    <strong>{product.name}</strong>
                                    <small className="muted">{product.section || 'Sem seção'}{product.available ? '' : ' · indisponível'}</small>
                                </span>
                                <span className="table-list__value"><span><strong>{money(product.price_cents)}</strong></span></span>
                                {canEdit && (
                                    <button className="icon-btn icon-btn--sm" aria-label={`Editar ${product.name}`} onClick={() => edit(product)}>
                                        <PencilSimple size={18} />
                                    </button>
                                )}
                                <button className="icon-btn icon-btn--sm" aria-label={`Apagar ${product.name}`} onClick={() => remove(product)}>
                                    <Trash size={18} />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
