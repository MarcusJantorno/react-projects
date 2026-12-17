import { api } from '../../lib/api';
import { useApp, useLoad } from '../../lib/app';
import { BusinessForm } from '../../components/BusinessForm';
import { ErrorBox, Loading } from '../../components/ui';

export function PanelProfile({ business, onChanged }){
    const { toast } = useApp();
    const detail = useLoad(() => api(`/businesses/${business.id}/manage`), [business.id]);

    if(detail.loading){
        return <Loading />;
    }
    if(detail.error){
        return <ErrorBox message={detail.error} onRetry={detail.reload} />;
    }

    async function submit(body){
        await api(`/businesses/${business.id}`, { method: 'PUT', body });
        toast('Perfil atualizado.');
        onChanged();
    }

    return <BusinessForm initial={detail.data.business} submitLabel="Salvar alterações" onSubmit={submit} />;
}
