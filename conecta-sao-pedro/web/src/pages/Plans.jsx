import { Link } from 'react-router-dom';
import { ArrowRight, Check, MapPin, Megaphone, QrCode, Storefront } from '@phosphor-icons/react';
import { useApp } from '../lib/app';
import { money } from '../lib/format';
import { PageHead } from '../components/ui';

// Página pública de preços: planos mensais para publicar e anúncios pagos por veiculação.
export function Plans(){
    const { meta, user, businesses } = useApp();

    let target = '/cadastro?voltar=%2Fcomercio%2Fnovo';
    let label = 'Criar conta e cadastrar meu comércio';
    if(user && businesses.length === 0){
        target = '/comercio/novo';
        label = 'Cadastrar meu comércio';
    }else if(user){
        target = '/painel/plano';
        label = 'Assinar pelo meu painel';
    }

    return (
        <div className="stack stack--lg">
            <PageHead eyebrow="Para o comércio" title="Seu negócio na palma da mão do bairro." subtitle={`Apareça para quem mora e compra na ${meta.app.region}.`} />

            <ol className="steps">
                <li className="card">
                    <MapPin size={24} aria-hidden="true" />
                    <strong>1. Cadastre o comércio</strong>
                    <span>É grátis e ele já aparece no mapa e na busca.</span>
                </li>
                <li className="card">
                    <QrCode size={24} aria-hidden="true" />
                    <strong>2. Assine pelo Pix</strong>
                    <span>Pagamento mensal, sem fidelidade. Liberação na hora.</span>
                </li>
                <li className="card">
                    <Megaphone size={24} aria-hidden="true" />
                    <strong>3. Publique à vontade</strong>
                    <span>Novidades, ofertas e cupons direto para os vizinhos.</span>
                </li>
            </ol>

            <section className="plans">
                {meta.plans.map((plan) => (
                    <article key={plan.id} className={`plan card${plan.features.offers ? ' plan--featured' : ''}`}>
                        {plan.features.offers && <span className="plan__flag">Para mercados</span>}
                        <h2>{plan.name}</h2>
                        <p className="muted">{plan.description}</p>
                        <p className="plan__price"><strong>{money(plan.price_cents)}</strong> / mês</p>
                        <ul>
                            {plan.highlights.map((item) => (
                                <li key={item}><Check size={18} weight="bold" aria-hidden="true" /> {item}</li>
                            ))}
                        </ul>
                    </article>
                ))}
            </section>

            <Link to={target} className="btn btn--big btn--block">{label} <ArrowRight size={20} aria-hidden="true" /></Link>
            {meta.trial_days > 0 && <p className="muted center">Comércio novo ganha {meta.trial_days} dias de teste grátis do Plano Comércio.</p>}

            <section className="card stack form-card">
                <p className="eyebrow">Anúncios</p>
                <h2>Quer aparecer ainda mais?</h2>
                <p className="muted">O anúncio patrocinado é pago por veiculação e não exige plano mensal. Ele aparece em destaque na tela inicial e no meio do feed, com botão direto para o seu WhatsApp ou perfil.</p>
                <ul className="price-list">
                    {meta.ad_packages.map((pack) => (
                        <li key={pack.id}>
                            <span>{pack.name} em destaque</span>
                            <strong>{money(pack.price_cents)}</strong>
                        </li>
                    ))}
                </ul>
            </section>

            <section className="card stack form-card">
                <h2>Perguntas frequentes</h2>
                <details>
                    <summary>Preciso pagar para aparecer no mapa?</summary>
                    <p>Não. O cadastro básico (nome, endereço, WhatsApp e local no mapa) é gratuito. O plano é para quem quer publicar no feed.</p>
                </details>
                <details>
                    <summary>Como funciona a mensalidade?</summary>
                    <p>Cada pagamento libera 30 dias. Não há cobrança automática: perto do vencimento o aplicativo avisa e você renova pelo Pix ou cartão. Se não renovar, o perfil continua no mapa, só as publicações novas ficam pausadas.</p>
                </details>
                <details>
                    <summary>Quais as formas de pagamento?</summary>
                    <p>Pix (com liberação na hora) ou cartão e boleto pela página segura do Mercado Pago.</p>
                </details>
                <details>
                    <summary>O que o Plano Supermercado tem a mais?</summary>
                    <p>As ofertas do dia: você envia a lista de promoções de uma vez, os produtos entram no comparador de preços e seus seguidores são avisados.</p>
                </details>
            </section>

            <p className="muted center"><Storefront size={16} aria-hidden="true" /> Já tem um comércio indicado no mapa? Abra o perfil dele e toque em "É meu".</p>
        </div>
    );
}
