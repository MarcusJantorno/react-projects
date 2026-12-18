// Importação de comércios pela administração: base aberta da região e planilha (CSV).
import { Router } from 'express';
import { requireAdmin } from '../auth.js';
import { importRecords, importSnapshot, importStatus } from '../importer/index.js';
import { recordsFromCsv, csvTemplate } from '../importer/csv.js';
import { fail } from '../util.js';

export const router = Router();

router.use(requireAdmin);

router.get('/', (req, res) => {
    res.json(importStatus());
});

// Traz para o aplicativo os comércios reais da região. Pode repetir à vontade: quem já entrou não duplica.
router.post('/base', (req, res) => {
    const report = importSnapshot({ createdBy: req.user.id });
    res.json({ report, ...importStatus() });
});

router.get('/template', (req, res) => {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="modelo-comercios.csv"');
    // O BOM faz o Excel abrir os acentos certos.
    res.send(`\uFEFF${csvTemplate()}`);
});

// Primeiro confere (confirm: false) e mostra o que entraria; com confirm: true, grava.
router.post('/csv', (req, res) => {
    if(typeof req.body.csv !== 'string' || !req.body.csv.trim()){
        fail(400, 'Escolha o arquivo da planilha.');
    }
    const confirm = req.body.confirm === true;
    const { records, errors } = recordsFromCsv(req.body.csv);
    const report = importRecords(records, { createdBy: req.user.id, dryRun: !confirm });
    report.total += errors.length;
    report.invalid = [...errors, ...report.invalid].sort((a, b) => (a.line || 0) - (b.line || 0));
    res.json({ saved: confirm, report });
});
