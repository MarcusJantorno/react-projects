import { Link } from 'react-router-dom';
import { Crown } from '@phosphor-icons/react';

// Cartão mostrado quando o recurso pede um plano que o comércio não tem.
export function Paywall({ title, children, upgrade = false }){
    return (
        <section className="paywall card">
            <Crown size={34} aria-hidden="true" />
            <h2>{title}</h2>
            <p className="muted">{children}</p>
            <Link className="btn" to="/painel/plano">{upgrade ? 'Mudar para o Plano Supermercado' : 'Ver planos e assinar'}</Link>
        </section>
    );
}
