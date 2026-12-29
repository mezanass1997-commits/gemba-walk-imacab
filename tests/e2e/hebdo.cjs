/* GEMBA WALK (une fois par semaine) de bout en bout : séparé du suivi journalier, partagée dans la zone, rapports à part. */
const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs');
const JSZip = require(path.join(__dirname, '../../node_modules/jszip')); const ExcelJS = require(path.join(__dirname, '../../node_modules/exceljs'));
const URL = process.argv[2]; const OUT = path.join(__dirname, 'output'); fs.mkdirSync(OUT, { recursive: true });
const IMG = (n) => path.join(__dirname, '../../public', n);
const results = [];
const vis = (loc, timeout = 6000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false);
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const ignorable = (t) => /Could not reach Cloud Firestore|ERR_INTERNET_DISCONNECTED|net::ERR_|WebChannelConnection|Failed to load resource|@firebase\/firestore/.test(t);
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? '✔' : '✘'} ${name}${extra ? ' — ' + extra : ''}`); };

/** Machine : ouverte dans Paramètres > Zones et machines */
const editMachine = async (p, name) => {
  if (!/#\/parametres$/.test(p.url())) await p.goto(URL + '#/parametres'); await p.getByTestId('zone-row').first().waitFor();
  const b = p.getByRole('button', { name: `Modifier ${name}`, exact: true });
  for (const r of await p.getByTestId('zone-row').all()) { if (await b.count()) break; const t = r.getByRole('button').first(); if ((await t.getAttribute('aria-expanded')) === 'false') await t.click(); await p.waitForTimeout(80); }
  await b.click();
};
(async () => {
  const browser = await chromium.launch(); const errors = [];
  const open = async (who) => {
    const c = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    const p = await c.newPage(); p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !ignorable(m.text()) && errors.push(`${who}: ${m.text()}`));
    await p.goto(URL); return { c, p, shot: (n, full) => p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full }) };
  };
  const card = (p, m) => p.getByTestId('machine-card').filter({ hasText: m });
  const text = (p, id) => p.getByTestId(id).textContent();
  const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const A = await open('admin'); const a = A.p;
  await a.getByTestId('setup-name').fill('Chef Test'); await a.getByTestId('setup-id').fill('chef'); await a.getByTestId('setup-pw').fill('Gemba2026x'); await a.getByTestId('setup-pw2').fill('Gemba2026x'); await a.getByTestId('setup-submit').click();
  await a.waitForURL(/#\/configuration/, { timeout: 20000 });
  for (const z of ['Extrusion', 'Câblage']) { await a.getByTestId('setup-zone-input').fill(z); await a.getByTestId('setup-zone-add').click(); }
  await a.getByTestId('setup-next').click(); await a.getByText('Coller une liste de machines').click();
  await a.locator('textarea').fill('EXT-01 ; Extrudeuse 1 ; Extrudeuse\nEXT-02 ; Extrudeuse 2 ; Extrudeuse\nTOR-01 ; Torsadeuse 1 ; Torsadeuse'); await a.getByRole('button', { name: 'Importer la liste' }).click();
  await a.getByTestId('setup-finish').click(); await a.waitForURL(/#\/tour/);
  for (const [m, z] of [['Extrudeuse 1', 'Extrusion'], ['Extrudeuse 2', 'Extrusion'], ['Torsadeuse 1', 'Câblage']]) { await editMachine(a, m); await a.getByTestId('machine-zone').selectOption({ label: z }); await a.getByTestId('machine-save').click(); await a.getByTestId('machine-save').waitFor({ state: 'detached' }); }
  await a.goto(URL + '#/parametres'); await vis(a.getByTestId('account-new'));
  for (const [name, id, pw, z] of [['Agent Un', 'a.un', 'Agent2026a', 'Extrusion'], ['Agent Trois', 'a.trois', 'Agent2026c', 'Extrusion']]) {
    await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill(name); await a.getByTestId('account-id').fill(id); await a.getByTestId('account-pw').fill(pw);
    await a.getByTestId('account-zones').getByRole('button', { name: z, exact: true }).click(); await a.getByTestId('account-save').click(); await a.getByTestId('account-row').filter({ hasText: name }).waitFor();
  }
  const agent = async (id, pw) => { const x = await open(id); await x.p.getByTestId('login-id').fill(id); await x.p.getByTestId('login-pw').fill(pw); await x.p.getByTestId('login-submit').click(); await x.p.waitForSelector('[data-testid=sync-badge][data-loaded="1"]', { state: 'attached', timeout: 20000 }); return x; };
  const [U, T] = await Promise.all([agent('a.un', 'Agent2026a'), agent('a.trois', 'Agent2026c')]); const u = U.p, t = T.p;
  const addDev = async (p, m, tpl, sev, photo) => {
    await card(p, m).click(); await p.getByTestId('add-deviation').click(); await p.getByTestId('dev-categories').getByRole('button', { name: '5S' }).click(); await p.getByTestId('dev-type-search').fill(tpl); await p.getByTestId('dev-type-add').or(p.getByTestId('dev-type-option')).first().click();
    await p.getByTestId('dev-severity').getByRole('button', { name: sev, exact: true }).click(); if (photo) { await p.getByTestId('dev-photo-input').setInputFiles(IMG(photo)); await p.waitForTimeout(300); }
    await p.getByTestId('dev-save').click(); await p.getByTestId('deviation-card').filter({ hasText: tpl }).waitFor(); await p.getByRole('button', { name: 'Fermer' }).last().click();
  };

  // --- Tour journalière (référence)
  await u.goto(URL + '#/tour'); await addDev(u, 'Extrudeuse 1', 'Sol sale jour', '25 %');
  ok('Tour journalière : 1 écart', (await text(u, 'tour-devcount')) === '1');

  // --- Menu
  ok('Menu du bas : quatre pages, sans Machines, Historique ni Export', (await u.locator('nav.fixed a, nav.fixed button').allTextContents()).join('|') === 'Accueil|Suivi|Gemba Walk|Constat' && await noOverflow(u));
  ok('Suivi journalier : quatre onglets', (await u.getByTestId('section-tabs').getByRole('link').allTextContents()).join('|') === 'Saisie|Indicateurs|Historique|Rapport'); await U.shot('h0-suivi');

  // --- Saisie hebdomadaire
  await u.locator('nav.fixed').getByText('Gemba Walk', { exact: true }).click(); await u.getByTestId('week-picker').waitFor(); ok('Page nommée GEMBA WALK', (await text(u, 'section-head')).startsWith('GEMBA WALK'));
  ok('Page hebdomadaire vide malgré la tour journalière', (await text(u, 'tour-progress')).startsWith('0/2') && (await text(u, 'tour-devcount')) === '0');
  const week = (await text(u, 'week-label')); ok('Semaine en cours affichée, semaine suivante bloquée', /^Semaine \d+ · en cours$/.test(week) && await u.getByLabel('Semaine suivante').isDisabled(), week);
  await u.getByTestId('participants-edit').click(); await u.getByTestId('participant-input').fill('A. Chef – Production'); await u.getByTestId('participants-done').click();
  await addDev(u, 'Extrudeuse 1', 'Zone encombrée sem', '100 %', 'icone-192.png');
  ok('Écart hebdomadaire enregistré', (await text(u, 'tour-devcount')) === '1'); await U.shot('h1-saisie');
  // le collègue voit la même tour de la semaine et la complète
  await t.goto(URL + '#/hebdo');
  ok('Collègue de la zone : même tour de la semaine', await until(async () => (await card(t, 'Extrudeuse 1').getAttribute('data-state')) === 'crit' && (await text(t, 'participants-names')).includes('A. Chef')));
  await card(t, 'Extrudeuse 2').click(); await t.getByTestId('mark-compliant').click();
  ok('Avancement partagé 2/2', await until(async () => (await text(u, 'tour-progress')).startsWith('2/2')));
  await u.goto(URL + '#/tour'); ok('Tour journalière inchangée (1/2, 1 écart)', await until(async () => (await text(u, 'tour-progress')).startsWith('1/2') && (await text(u, 'tour-devcount')) === '1'));
  await u.goto(URL + '#/tour/indicateurs'); ok('Indicateurs du suivi : 1 seul écart', await until(async () => (await text(u, 'kpi-total')) === '1' && (await text(u, 'kpi-critical')) === '0'));
  await u.goto(URL + '#/tour/historique'); await u.getByTestId('period-all').click(); ok('Historique journalier : sans l’hebdomadaire', await until(async () => (await u.getByTestId('deviation-card').count()) === 1 && (await u.getByTestId('deviation-card').first().textContent()).includes('Sol sale jour')));

  // --- Semaine précédente, séparée
  await u.goto(URL + '#/hebdo'); await u.getByLabel('Semaine précédente').click();
  ok('Semaine précédente : tour vide', await until(async () => (await text(u, 'tour-progress')).startsWith('0/2')) && !(await text(u, 'week-label')).includes('en cours'));
  await addDev(u, 'Extrudeuse 2', 'Ancien écart', '50 %'); await u.getByLabel('Semaine suivante').click(); ok('Retour à la semaine en cours : 1 écart', await until(async () => (await text(u, 'tour-devcount')) === '1'));
  await u.getByTestId('finish-tour').click(); ok('Résumé de la tour hebdomadaire', await vis(u.getByText('Résumé du Gemba Walk')) && (await text(u, 'summary-kpis')).includes('2/2')); await U.shot('h2-resume');
  await u.getByTestId('summary-report').click(); ok('Résumé → rapport de la semaine', await vis(u.getByRole('heading', { name: /^Rapport Gemba Walk – Semaine \d+$/ })));

  // --- Indicateurs et écarts
  await a.goto(URL + '#/hebdo/indicateurs');
  ok('Indicateurs hebdo : semaine en cours', await until(async () => (await text(a, 'kpi-total')) === '1' && (await text(a, 'kpi-critical')) === '1')); await A.shot('h3-indicateurs');
  await a.getByTestId('week-select').selectOption({ index: 1 }); ok('Indicateurs : semaine précédente au choix', await until(async () => (await text(a, 'kpi-total')) === '1' && (await text(a, 'kpi-critical')) === '0'));
  await a.getByTestId('period-all').click(); ok('Indicateurs : toutes les semaines + évolution', await until(async () => (await text(a, 'kpi-total')) === '2') && await vis(a.getByText('Évolution par semaine')));
  await a.getByTestId('mi-row').filter({ hasText: 'Extrudeuse 1' }).first().click(); ok('Fiche machine ouverte sur l’hebdomadaire', await vis(a.getByTestId('deviation-card').filter({ hasText: 'Zone encombrée sem' })) && !(await a.getByTestId('deviation-card').filter({ hasText: 'Sol sale jour' }).count()));
  await a.getByTestId('detail-kind').getByRole('button', { name: 'Suivi journalier' }).click(); ok('Fiche machine : bascule vers la journalière', await vis(a.getByTestId('deviation-card').filter({ hasText: 'Sol sale jour' })) && !(await a.getByTestId('deviation-card').filter({ hasText: 'Zone encombrée sem' }).count()));
  await a.goto(URL + '#/hebdo/historique'); await a.getByTestId('period-all').click(); ok('Écarts hebdomadaires : 2', await until(async () => (await a.getByTestId('deviation-card').count()) === 2)); await A.shot('h4-ecarts');
  await a.getByTestId('deviation-card').filter({ hasText: 'Zone encombrée' }).click(); ok('Détail : semaine et jour de saisie, photo', await vis(a.getByRole('dialog').getByText('GEMBA WALK').last()) && await vis(a.getByText(/^Semaine \d+ \(/).last()) && await vis(a.getByAltText("Photo de l'écart")));
  await a.getByRole('button', { name: 'Fermer' }).last().click();

  // --- Accueil : chaque suivi à part
  await a.goto(URL + '#/'); await a.getByTestId('home-hebdo').waitFor();
  ok('Accueil : suivi et Gemba Walk comptés séparément', await until(async () => (await text(a, 'home-jour-releves')) === '1' && (await text(a, 'home-hebdo-releves')) === '1' && (await text(a, 'home-hebdo-open')) === '2' && (await text(a, 'home-hebdo-realisation')).startsWith('67')));
  await a.getByTestId('home-hebdo').getByRole('link', { name: 'Détails' }).click(); ok('Accueil → indicateurs du Gemba Walk', /#\/hebdo\/indicateurs$/.test(a.url()));

  // --- Rapports séparés
  await a.goto(URL + '#/hebdo/rapport'); await a.getByTestId('export-format').getByRole('button', { name: 'Excel' }).click(); await A.shot('h5-rapport');
  const save = async (p, id) => { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId(id).click()]); const f = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), f }; };
  const x = await save(a, 'export-excel'); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(x.f); const e = wb.getWorksheet('ECARTS');
  ok('Excel hebdo : nom, 1 écart de la semaine, photo', /^IMACAB_Gemba_Walk_Semaine_\d{2}_\d{4}\.xlsx$/.test(x.name) && /^RAPPORT GEMBA WALK – SEMAINE \d+$/.test(wb.getWorksheet('DASHBOARD').getCell('B1').value) && e.actualRowCount === 2 && e.getCell('I2').value === 'Zone encombrée sem' && e.getImages().length === 1 && !!wb.getWorksheet('PAR SEMAINE'), x.name);
  await a.getByTestId('export-format').getByRole('button', { name: 'PowerPoint' }).click(); const pp = await save(a, 'export-ppt'); const z = await JSZip.loadAsync(fs.readFileSync(pp.f));
  const slides = (await Promise.all(Object.keys(z.files).filter((n) => /slides\/slide\d+\.xml$/.test(n)).map((n) => z.file(n).async('string')))).join(' ').replace(/<[^>]+>/g, ' ');
  ok('PowerPoint hebdo : titre, participants, seulement l’hebdomadaire', /_Semaine_\d{2}_\d{4}\.pptx$/.test(pp.name) && /Rapport Gemba Walk – Semaine \d+/.test(slides) && !/hebdomadaire/i.test(slides) && slides.includes('A. Chef') && slides.includes('Zone encombrée sem') && !slides.includes('Sol sale jour') && !slides.includes('Ancien écart'), pp.name);
  await a.goto(URL + '#/tour/rapport'); await a.getByTestId('export-format').getByRole('button', { name: 'Excel' }).click(); const dj = await save(a, 'export-excel'); const wj = new ExcelJS.Workbook(); await wj.xlsx.readFile(dj.f);
  ok('Excel journalier : sans l’hebdomadaire', wj.getWorksheet('ECARTS').actualRowCount === 2 && wj.getWorksheet('ECARTS').getCell('H2').value === 'Sol sale jour' && dj.name.startsWith('IMACAB_Suivi_journalier_'), dj.name);

  // --- Hors ligne
  await u.evaluate(() => navigator.serviceWorker.ready); await U.c.setOffline(true); await u.goto(URL + '#/hebdo'); await addDev(u, 'Extrudeuse 1', 'Écart hors ligne', '25 %'); await U.c.setOffline(false);
  await a.goto(URL + '#/hebdo/historique'); ok('Saisie hebdo hors ligne reçue au retour du réseau', await vis(a.getByTestId('deviation-card').filter({ hasText: 'Écart hors ligne' }), 40000));

  // --- Petit téléphone et bureau
  await u.setViewportSize({ width: 360, height: 740 }); let fit = true; for (const r of ['', '/indicateurs', '/historique', '/rapport']) { await u.goto(URL + '#/hebdo' + r); await u.waitForTimeout(400); fit = fit && await noOverflow(u); }
  ok('Petit téléphone (360 px) : aucune page hebdo ne déborde', fit); await U.shot('h6-360');
  const W = await A.c.newPage(); await W.setViewportSize({ width: 1366, height: 860 }); await W.goto(URL + '#/hebdo/historique');
  ok('Bureau : tableau par semaine', await vis(W.locator('aside').getByRole('link', { name: 'GEMBA WALK' })) && await vis(W.getByRole('columnheader', { name: 'Semaine' }))); await W.waitForTimeout(500); await W.screenshot({ path: path.join(OUT, 'h7-bureau.png') });
  ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 400));
  await browser.close(); console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications réussies`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
