import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useApp } from '../lib/app';
import { BusinessForm } from '../components/BusinessForm';
import { PageHead, Tabs } from '../components/ui';

// Cadastro de comércio: o dono cadastra o próprio (entra no ar na hora) ou um morador indica um ponto do bairro.
export default function BusinessNew(){
    const { meta, refresh, toast } = useApp();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const suggestion = params.get('indicar') === '1';

    async function submit(body){
        const data = await api('/businesses', { method: 'POST', body: { ...body, mode: suggestion ? 'suggestion' : 'owner' } });
        if(suggestion){
            toast(data.business.status === 'active' ? 'Comércio adicionado ao mapa.' : 'Obrigado! A administração vai conferir e colocar no mapa.');
            navigate('/mapa');
            return;
        }
        localStorage.setItem('csp_business', String(data.business.id));
        await refresh();
        toast('Comércio cadastrado! Ele já aparece no mapa.');
        navigate('/painel/plano');
    }

    return (
        <div className="stack stack--lg">
            <PageHead
                eyebrow={suggestion ? 'Ajude a mapear o bairro' : 'Comece grátis'}
                title={suggestion ? 'Indicar um comércio.' : 'Cadastrar meu comércio.'}
                subtitle={suggestion
                    ? 'Conhece um ponto comercial que ainda não está no mapa? Indique: depois o dono pode assumir o perfil.'
                    : `Aparecer no mapa e na busca é grátis. Para publicar no feed, é só assinar um plano${meta.trial_days > 0 ? ` (os primeiros ${meta.trial_days} dias são por nossa conta)` : ''}.`}
            />
            <Tabs
                options={[{ id: 'owner', name: 'O comércio é meu' }, { id: 'suggestion', name: 'Quero indicar um' }]}
                value={suggestion ? 'suggestion' : 'owner'}
                onChange={(value) => setParams(value === 'suggestion' ? { indicar: '1' } : {}, { replace: true })}
                label="Tipo de cadastro"
            />
            <BusinessForm key={suggestion ? 's' : 'o'} suggestion={suggestion} submitLabel={suggestion ? 'Enviar indicação' : 'Cadastrar comércio'} onSubmit={submit} />
        </div>
    );
}
