// Importação de comércios pela administração: a base aberta da região e a planilha própria.
import { useRef, useState } from 'react';
import { CheckCircle, DownloadSimple, FileCsv, MapTrifold, UploadSimple, WarningCircle } from '@phosphor-icons/react';
import { api, download } from '../lib/api';
import { useApp, useLoad } from '../lib/app';
import { dateBR, plural } from '../lib/format';
import { ErrorBox, Loading } from '../components/ui';

const MAX_FILE_BYTES = 280 * 1024;
const LIST_LIMIT = 40;

// O Excel em português costuma salvar CSV em Windows-1252; planilhas on-line salvam em UTF-8.
async function readSheet(file){
    const bytes = await file.arrayBuffer();
    try{
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }catch{
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

// Resultado de uma conferência ou de uma importação: quantos entram, quantos já existem e o que corrigir.
function Report({ report, saved }){
    const problems = report.invalid;
    const repeated = report.duplicates;
    return (
        <div className="import-report" role="status">
            <p className={`notice ${report.created > 0 || problems.length === 0 ? 'notice--ok' : 'notice--warn'}`}>
                {report.created > 0 || problems.length === 0 ? <CheckCircle size={22} aria-hidden="true" /> : <WarningCircle size={22} aria-hidden="true" />}
                <span>
                    <strong>
                        {report.created === 0
                            ? 'Nenhum comércio novo.'
                            : saved
                                ? `${plural(report.created, 'comércio novo cadastrado', 'comércios novos cadastrados')}.`
                                : `${plural(report.created, 'comércio pronto para entrar', 'comércios prontos para entrar')}.`}
                    </strong>
                    {report.existing > 0 && ` ${plural(report.existing, 'já estava no aplicativo', 'já estavam no aplicativo')}.`}
                    {repeated.length > 0 && ` ${plural(repeated.length, 'repetido ficou de fora', 'repetidos ficaram de fora')}.`}
                    {problems.length > 0 && ` ${plural(problems.length, 'linha com problema', 'linhas com problema')}.`}
                </span>
            </p>
            {problems.length > 0 && (
                <div>
                    <h3>Para corrigir na planilha</h3>
                    <ul>
                        {problems.slice(0, LIST_LIMIT).map((item, index) => (
                            <li key={index}>
                                {item.line ? <strong>Linha {item.line}</strong> : null}
                                {item.name ? ` ${item.name}: ` : ' '}
                                {item.error}
                            </li>
                        ))}
                    </ul>
                    {problems.length > LIST_LIMIT && <p className="muted">E mais {problems.length - LIST_LIMIT}.</p>}
                </div>
            )}
            {repeated.length > 0 && (
                <div>
                    <h3>Já cadastrados com outro registro</h3>
                    <ul>
                        {repeated.slice(0, LIST_LIMIT).map((item, index) => (
                            <li key={index}>{item.name} (igual a {item.same_as})</li>
                        ))}
                    </ul>
                    {repeated.length > LIST_LIMIT && <p className="muted">E mais {repeated.length - LIST_LIMIT}.</p>}
                </div>
            )}
        </div>
    );
}

function BaseCard({ status, onDone }){
    const { toast } = useApp();
    const [busy, setBusy] = useState(false);
    const [report, setReport] = useState(null);
    const { base, totals } = status;
    const missing = Math.max(0, base.total - totals.from_base);
    const bairros = Object.entries(base.by_bairro).sort((a, b) => b[1] - a[1]);

    async function run(){
        setBusy(true);
        try{
            const result = await api('/admin/import/base', { method: 'POST' });
            setReport(result.report);
            onDone(result);
            toast(result.report.created > 0 ? 'Comércios importados.' : 'Nenhum comércio novo para importar.');
        }catch(error){
            toast(error.message, 'error');
        }
        setBusy(false);
    }

    return (
        <section className="card import-card">
            <header>
                <MapTrifold size={28} aria-hidden="true" />
                <div>
                    <h2>Comércios reais da região</h2>
                    <p className="muted">
                        Pontos de comércio dos 10 bairros da Grande São Pedro, tirados de bases abertas, já sem igrejas,
                        escolas e repartições e sem repetição. Base de {dateBR(base.generated_at)}.
                    </p>
                </div>
            </header>
            <div className="stat-grid">
                <div className="stat card"><strong>{base.total}</strong><span>na base aberta</span></div>
                <div className="stat card"><strong>{totals.from_base}</strong><span>já no aplicativo</span></div>
                <div className="stat card"><strong>{totals.unclaimed}</strong><span>perfis ainda sem dono</span></div>
            </div>
            <ul className="import-bairros" aria-label="Comércios da base por bairro">
                {bairros.map(([bairro, total]) => (
                    <li className="tag tag--muted" key={bairro}>{bairro} <strong>{total}</strong></li>
                ))}
            </ul>
            <div className="row row--wrap">
                <button className="btn" onClick={run} disabled={busy}>
                    <UploadSimple size={18} aria-hidden="true" /> {busy ? 'Importando…' : missing > 0 ? `Importar ${missing} para o aplicativo` : 'Conferir de novo'}
                </button>
            </div>
            {report && <Report report={report} saved />}
            <p className="import-note">
                Os comércios entram no mapa e na busca com nome, categoria, endereço e telefone, sem dono. O responsável
                assume o perfil pelo botão “Este comércio é seu?” e você aprova em “Pedidos de posse”. Pode importar de novo
                quando quiser: quem já entrou não duplica. Fontes: Overture Maps Foundation (CDLA Permissive 2.0)
                e © colaboradores do OpenStreetMap (ODbL).
            </p>
        </section>
    );
}

function SheetCard({ onDone }){
    const { toast } = useApp();
    const input = useRef(null);
    const [sheet, setSheet] = useState(null);
    const [report, setReport] = useState(null);
    const [saved, setSaved] = useState(false);
    const [busy, setBusy] = useState(false);

    async function template(){
        try{
            await download('/admin/import/template', 'modelo-comercios.csv');
        }catch(error){
            toast(error.message, 'error');
        }
    }

    async function send(csv, confirm){
        setBusy(true);
        try{
            const result = await api('/admin/import/csv', { method: 'POST', body: { csv, confirm } });
            setReport(result.report);
            setSaved(result.saved);
            if(result.saved){
                onDone();
                toast(`${plural(result.report.created, 'comércio cadastrado', 'comércios cadastrados')}.`);
            }
        }catch(error){
            setReport(null);
            toast(error.message, 'error');
        }
        setBusy(false);
    }

    async function choose(event){
        const file = event.target.files[0];
        event.target.value = '';
        if(!file){
            return;
        }
        if(file.size > MAX_FILE_BYTES){
            toast('Planilha grande demais. Divida em arquivos de até 2.000 linhas.', 'error');
            return;
        }
        const csv = await readSheet(file);
        setSheet({ name: file.name, csv });
        setSaved(false);
        send(csv, false);
    }

    return (
        <section className="card import-card">
            <header>
                <FileCsv size={28} aria-hidden="true" />
                <div>
                    <h2>Planilha de comércios</h2>
                    <p className="muted">
                        Para cadastrar de uma vez os comércios que não estão na base aberta: a lista da associação,
                        um levantamento feito na rua. Uma linha por comércio.
                    </p>
                </div>
            </header>
            <ol className="import-steps">
                <li>Baixe o modelo e preencha no Excel ou no Google Planilhas. Só o nome e o bairro são obrigatórios.</li>
                <li>Salve como CSV e envie aqui. O aplicativo confere tudo antes de gravar.</li>
                <li>Confira o resumo e confirme a importação.</li>
            </ol>
            <div className="row row--wrap">
                <button className="btn btn--ghost" onClick={template}>
                    <DownloadSimple size={18} aria-hidden="true" /> Baixar modelo
                </button>
                <button className="btn btn--soft" onClick={() => input.current.click()} disabled={busy}>
                    <UploadSimple size={18} aria-hidden="true" /> {sheet ? 'Enviar outra planilha' : 'Enviar planilha'}
                </button>
                <input ref={input} className="sr-only" type="file" accept=".csv,text/csv,text/plain" onChange={choose} aria-label="Arquivo da planilha" tabIndex={-1} />
            </div>
            {busy && <Loading label="Conferindo a planilha" />}
            {sheet && report && !busy && (
                <>
                    <p className="muted">Arquivo: {sheet.name}</p>
                    <Report report={report} saved={saved} />
                    {!saved && report.created > 0 && (
                        <div className="row row--wrap">
                            <button className="btn" onClick={() => send(sheet.csv, true)}>
                                Importar {plural(report.created, 'comércio', 'comércios')}
                            </button>
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

export default function AdminImport(){
    const status = useLoad(() => api('/admin/import'), []);
    if(status.loading && !status.data){
        return <Loading />;
    }
    if(status.error){
        return <ErrorBox message={status.error} onRetry={status.reload} />;
    }
    return (
        <div className="stack stack--lg">
            <BaseCard status={status.data} onDone={(result) => status.setData({ base: result.base, totals: result.totals })} />
            <SheetCard onDone={status.reload} />
        </div>
    );
}
