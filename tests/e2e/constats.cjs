/* Page « Constat anomalie déchet » de bout en bout : administrateur + deux agents de zones différentes.
   MODE=anciennes-regles : règles Firestore pas encore republiées → la page prévient, le reste de l'application marche. */
const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs');
const JSZip = require(path.join(__dirname, '../../node_modules/jszip')); const ExcelJS = require(path.join(__dirname, '../../node_modules/exceljs'));
const URL = process.argv[2]; const OLD = process.env.MODE === 'anciennes-regles';
const OUT = path.join(__dirname, 'output'); fs.mkdirSync(OUT, { recursive: true });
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
  const browser = await chromium.launch();
  const errors = [];
  const open = async (who) => {
    const c = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    const p = await c.newPage(); p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !ignorable(m.text()) && errors.push(`${who}: ${m.text()}`));
    await p.goto(URL); return { c, p, shot: (n, full) => p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full }) };
  };
  const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const A = await open('admin'); const a = A.p;
  await a.getByTestId('setup-name').fill('Chef Test'); await a.getByTestId('setup-id').fill('chef'); await a.getByTestId('setup-pw').fill('Gemba2026x'); await a.getByTestId('setup-pw2').fill('Gemba2026x'); await a.getByTestId('setup-submit').click();
  await a.waitForURL(/#\/configuration/, { timeout: 20000 });
  for (const z of ['Extrusion', 'Câblage']) { await a.getByTestId('setup-zone-input').fill(z); await a.getByTestId('setup-zone-add').click(); }
  await a.getByTestId('setup-next').click(); await a.getByText('Coller une liste de machines').click();
  await a.locator('textarea').fill('EXT-01 ; Extrudeuse 1 ; Extrudeuse\nTOR-01 ; Torsadeuse 1 ; Torsadeuse'); await a.getByRole('button', { name: 'Importer la liste' }).click();
  await a.getByTestId('setup-finish').click(); await a.waitForURL(/#\/tour/);
  for (const [m, z] of [['Extrudeuse 1', 'Extrusion'], ['Torsadeuse 1', 'Câblage']]) { await editMachine(a, m); await a.getByTestId('machine-zone').selectOption({ label: z }); await a.getByTestId('machine-save').click(); await a.getByTestId('machine-save').waitFor({ state: 'detached' }); }

  if (OLD) {
    await a.goto(URL + '#/constats');
    ok('Anciennes règles : message à l’administrateur avec les liens', await vis(a.getByTestId('constat-rules-notice').getByRole('link', { name: 'firestore.rules' }), 15000));
    ok('Anciennes règles : saisie bloquée (rien ne serait perdu)', await a.getByTestId('constat-new').isDisabled());
    await A.shot('constat-regles');
    await a.goto(URL + '#/tour'); await a.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 1' }).click(); await a.getByTestId('mark-compliant').click();
    ok('Anciennes règles : le reste de l’application est synchronisé', await until(async () => (await a.getByTestId('sync-badge').first().getAttribute('data-loaded')) === '1' && (await a.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 1' }).getAttribute('data-state')) === 'ok', 20000));
    await a.waitForTimeout(1500); ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 300));
    await browser.close(); process.exit(results.every(Boolean) ? 0 : 1);
  }

  await a.goto(URL + '#/parametres'); await vis(a.getByTestId('account-new'));
  for (const [name, id, pw, z] of [['Agent Un', 'a.un', 'Agent2026a', 'Extrusion'], ['Agent Deux', 'a.deux', 'Agent2026b', 'Câblage'], ['Agent Trois', 'a.trois', 'Agent2026c', 'Extrusion']]) {
    await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill(name); await a.getByTestId('account-id').fill(id); await a.getByTestId('account-pw').fill(pw);
    await a.getByTestId('account-zones').getByRole('button', { name: z, exact: true }).click(); await a.getByTestId('account-save').click(); await a.getByTestId('account-row').filter({ hasText: name }).waitFor();
  }
  const agent = async (id, pw) => { const x = await open(id); await x.p.getByTestId('login-id').fill(id); await x.p.getByTestId('login-pw').fill(pw); await x.p.getByTestId('login-submit').click(); await x.p.waitForSelector('[data-testid=sync-badge][data-loaded="1"]', { state: 'attached', timeout: 20000 }); await x.p.goto(URL + '#/constats'); return x; };
  const [U, D, T] = await Promise.all([agent('a.un', 'Agent2026a'), agent('a.deux', 'Agent2026b'), agent('a.trois', 'Agent2026c')]);
  const u = U.p, d = D.p, t = T.p;

  // --- Menu et saisie par l'agent
  ok('Menu du bas : « Constat » compris, sans débordement', (await u.locator('nav.fixed a').count()) === 4 && await vis(u.locator('nav.fixed').getByText('Constat', { exact: true })) && await noOverflow(u));
  ok('Page « Constat anomalie déchet » avec ses quatre onglets', await vis(u.getByRole('heading', { name: 'Constat anomalie déchet' })) && (await u.getByTestId('section-tabs').getByRole('link').allTextContents()).join('|') === 'Saisie|Indicateurs|Historique|Rapport' && !(await u.getByTestId('constat-rules-notice').count()));
  await U.shot('c1-vide');
  await u.setViewportSize({ width: 360, height: 740 });
  ok('Petit téléphone (360 px) : menu sans texte coupé', await noOverflow(u) && await u.locator('nav.fixed a').evaluateAll((l) => l.every((e) => e.scrollWidth <= e.clientWidth))); await U.shot('c1b-360');
  await u.setViewportSize({ width: 412, height: 839 });
  await u.getByTestId('constat-new').click();
  const opts = (await u.getByTestId('constat-machine').locator('option').allTextContents()).join('|');
  ok('Agent : seulement les machines de sa zone', opts.includes('Extrudeuse 1') && !opts.includes('Torsadeuse'), opts);
  await u.getByTestId('constat-save').click(); ok('Contrôle : machine obligatoire', await vis(u.getByRole('alert').getByText('Choisissez la machine')));
  await u.getByTestId('constat-machine').selectOption({ label: 'EXT-01 – Extrudeuse 1' });
  ok('Constat : aucun opérateur à saisir', !/op[ée]rateur/i.test(await u.getByRole('dialog').textContent()));
  await u.getByTestId('constat-save').click(); ok('Contrôle : type de déchet obligatoire', await vis(u.getByText('Choisissez au moins un type')));
  await u.getByTestId('constat-types').getByRole('button', { name: 'PVC' }).click(); await u.getByTestId('constat-types').getByRole('button', { name: 'Autre' }).click(); await u.getByLabel('Autre type de déchet').fill('Mélange');
  await u.getByTestId('constat-qte').fill('abc'); await u.getByTestId('constat-desc').fill('Purge de démarrage'); await u.getByTestId('constat-save').click();
  ok('Contrôle : quantité illisible refusée', await vis(u.getByText('écrivez un nombre en kg')));
  await u.getByTestId('constat-qte').fill('42,5'); await u.getByTestId('constat-article').fill('U1000 R2V'); await u.getByTestId('constat-lot').fill('OF-77');
  await u.getByTestId('constat-new-photo-gallery').setInputFiles([IMG('icone-192.png'), IMG('icone-512.png')]);
  ok('Deux photos choisies d’un coup dans la galerie', await until(async () => (await u.getByTestId('constat-new-photos').locator('img').count()) === 2));
  ok('Position du déchet retirée, plan d’action directement visible', !(await u.getByText('Position du déchet').count()) && (await u.getByTestId('plan-row').count()) === 1);
  await u.getByTestId('plan-text').fill('Trier le mélange'); await u.getByTestId('plan-resp').fill('Sara'); await u.getByTestId('plan-delai').fill('2999-02-01');
  for (let i = 1; i < 5; i++) { await u.getByTestId('plan-add').click(); await u.getByTestId('plan-text').nth(i).fill('Action rapide ' + (i + 1)); }
  await u.getByTestId('plan-add').click(); await u.getByTestId('plan-resp').nth(5).fill('Personne'); await u.getByTestId('constat-save').click();
  ok('Contrôle : responsable sans action signalé', await vis(u.getByRole('alert').getByText('écrivez l’action 6')));
  await u.getByRole('button', { name: 'Retirer l’action 6' }).click(); for (let i = 5; i > 1; i--) await u.getByRole('button', { name: 'Retirer l’action ' + i }).click();
  await u.getByTestId('plan-add').click();   // ligne laissée vide : ignorée
  await u.getByTestId('plan-text').first().scrollIntoViewIfNeeded(); await U.shot('c2b-plan');
  await U.shot('c2-formulaire');
  await u.getByTestId('constat-save').click(); await u.waitForURL(/#\/constats\/.+/);
  const ref = await u.getByTestId('constat-ref').textContent();
  ok('Constat enregistré avec sa référence', /^CA-\d{8}-001$/.test(ref), ref);
  ok('Photos de l’anomalie affichées', await until(async () => (await u.getByTestId('constat-photo').locator('img').count()) === 2));
  ok('Plan d’action enregistré avec le constat', (await u.getByTestId('constat-actions').getByTestId('action-row').count()) === 1 && await vis(u.getByTestId('constat-actions').getByText('Trier le mélange')) && await vis(u.getByTestId('constat-actions').getByText('Sara')));
  await u.getByTestId('action-toggle').first().click(); await u.getByTestId('constat-actions').getByRole('button', { name: 'Modifier l’action' }).first().click(); await u.getByRole('button', { name: 'Supprimer l’action' }).click(); await u.getByTestId('confirm-ok').click(); await until(async () => (await u.getByTestId('action-row').count()) === 0);
  ok('Agent : pas de saisie de décision ni de validation', !(await u.getByTestId('decision-add').count()) && !(await u.getByTestId('validation-open').count()) && await vis(u.getByText('En attente de la décision')));

  // --- Actions
  const addAct = async (p, kind, o) => { await p.getByTestId('add-' + kind).click(); if (o.cause) await p.getByTestId('action-cause').fill(o.cause); await p.getByTestId('action-text').fill(o.action); await p.getByTestId('action-resp').fill(o.resp); if (o.delai) await p.getByTestId('action-delai').fill(o.delai); await p.getByTestId('action-save').click(); await p.getByTestId('action-save').waitFor({ state: 'detached' }); };
  await addAct(u, 'actions', { cause: 'Réglage', action: 'Former les opérateurs', resp: 'Ali', delai: '2020-01-10' });
  ok('Action en retard signalée', await vis(u.getByTestId('constat-actions').getByText('En retard')));

  // --- Partage : collègue de la même zone, autre zone, administrateur
  ok('Collègue de la même zone : constat reçu', await vis(t.getByTestId('constat-card').filter({ hasText: ref }), 15000));
  await t.getByTestId('constat-card').first().click();
  ok('Collègue : photos visibles, suivi possible, constat non modifiable', await until(async () => (await t.getByTestId('constat-photo').locator('img').count()) === 2) && !(await t.getByTestId('constat-edit').count()) && !(await t.getByTestId('constat-delete').count()) && await vis(t.getByTestId('add-actions')));
  await addAct(t, 'actions', { cause: 'Filtre usé', action: 'Changer le filtre', resp: 'Maintenance', delai: '2999-01-01' });
  await t.getByTestId('constat-photo-input-gallery').setInputFiles([IMG('logo-5s-methodes.png')]);
  ok('Collègue : action et photo reçues chez l’auteur', await until(async () => (await u.getByTestId('action-row').count()) === 2 && (await u.getByTestId('constat-photo').locator('img').count()) === 3));
  ok('Agent d’une autre zone : ne voit rien', (await d.getByTestId('constat-card').count()) === 0 && await vis(d.getByText('Aucun constat d’anomalie')));
  await d.goto(u.url()); ok('Autre zone : lien direct refusé', await vis(d.getByText('Constat introuvable'), 10000));

  // --- Suivi des actions
  await u.goto(URL + '#/constats'); await u.getByTestId('constat-tabs').getByRole('button', { name: /Suivi des actions/ }).click();
  ok('Suivi : retard en premier, compteur', (await u.getByTestId('follow-row').count()) === 2 && (await u.getByTestId('follow-row').first().textContent()).includes('Former') && (await u.getByTestId('kpi-late').textContent()) === '1');
  await U.shot('c3-suivi');
  await u.getByTestId('follow-row').first().getByTestId('action-toggle').click();
  ok('Solder une action d’un appui', await until(async () => (await u.getByTestId('follow-row').count()) === 1 && (await u.getByTestId('kpi-late').textContent()) === '0'));

  // --- Décision puis validation par l'administrateur
  await a.goto(URL + '#/constats');
  ok('Administrateur : constat, quantité et décision à prendre', await vis(a.getByTestId('constat-card').filter({ hasText: ref }), 15000) && (await a.getByTestId('kpi-kg').textContent()).startsWith('42,5') && (await a.getByTestId('kpi-decisions').textContent()) === '1');
  await A.shot('c4-liste-admin'); await a.getByTestId('constat-card').first().click();
  await a.getByTestId('decision-add').click(); await a.getByTestId('decision-save').click();
  ok('Contrôle : décision obligatoire', await vis(a.getByRole('alert').getByText('au moins une décision')));
  await a.getByTestId('decision-choices').getByRole('button', { name: 'Recycler' }).click(); await a.getByTestId('decision-save').click();
  ok('Contrôle : qui a décidé', await vis(a.getByText('Indiquez qui a pris la décision')));
  await a.getByTestId('decision-note').fill('Broyage'); await a.getByTestId('dec-resp-nom').fill('Resp Prod'); await a.getByTestId('dec-dir-nom').fill('Dir Prod');
  await A.shot('c5-decision'); await a.getByTestId('decision-save').click();
  ok('Décision enregistrée avec les deux responsables', await vis(a.getByTestId('decision-view').getByText('Recycler')) && await vis(a.getByText('Resp Prod')) && await vis(a.getByText('Dir Prod')));
  await u.goto(a.url()); ok('Décision visible chez l’agent ; suppression retirée', await vis(u.getByTestId('decision-view').getByText('Recycler'), 15000) && !(await u.getByTestId('constat-delete').count()));
  await u.getByTestId('constat-edit').click(); await u.getByTestId('constat-lot').fill('OF-78'); await u.getByTestId('constat-save').click();
  await u.getByTestId('results-edit').click(); await u.getByTestId('results-text').fill('8 kg au lieu de 42 kg'); await u.getByTestId('results-obj').fill('< 10 kg'); await u.getByTestId('results-save').click();
  await addAct(u, 'finales', { action: 'Mettre à jour le standard', resp: 'Méthodes' });
  ok('Modification et résultats de l’agent reçus par l’administrateur, décision gardée', await vis(a.getByText('OF-78'), 15000) && await vis(a.getByText('8 kg au lieu de 42 kg')) && await vis(a.getByText('Mettre à jour le standard')) && await vis(a.getByTestId('decision-view').getByText('Recycler')));

  // --- Fiche Word
  const [dl] = await Promise.all([a.waitForEvent('download'), a.getByTestId('constat-fiche').click()]);
  const f = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(f);
  const z = await JSZip.loadAsync(fs.readFileSync(f)); const x = (await z.file('word/document.xml').async('string')).replace(/<[^>]+>/g, '');
  ok('Fiche Word : nom, contenu et 3 photos', dl.suggestedFilename() === `Constat_anomalie_dechet_${ref}.docx` && ['EXT-01 – Extrudeuse 1', 'OF-78', 'Recycler ☒', 'Resp Prod', 'Dir Prod', 'Changer le filtre', '&lt; 10 kg'].every((s) => x.includes(s)) && Object.keys(z.files).filter((n) => /media\/photo\d/.test(n)).length === 3 && !x.includes('{{') && !/Opérateur/.test(x), dl.suggestedFilename());
  await A.shot('c6-detail', true); ok('Détail : pas de débordement sur téléphone', await noOverflow(a));

  await a.getByTestId('validation-open').click();
  ok('Validation : noms proposés, actions restantes signalées', (await a.getByTestId('val-resp-nom').inputValue()) === 'Resp Prod' && await vis(a.getByText('2 action(s) encore en cours')));
  await a.getByTestId('validation-solder').click(); await a.getByTestId('confirm-ok').click();
  ok('Constat soldé', await until(async () => (await a.getByTestId('constat-status').textContent()).includes('Soldé')));
  await a.goto(URL + '#/constats'); ok('Constat soldé : plus dans la saisie', await until(async () => (await a.getByTestId('constat-card').count()) === 0));
  await a.goto(URL + '#/constats/historique'); ok('Constat soldé : dans l’historique', await vis(a.getByTestId('constat-card').filter({ hasText: ref }))); await A.shot('c8-historique');
  await a.getByTestId('constat-tabs').getByRole('button', { name: /Actions/ }).click(); ok('Historique : toutes les actions', (await a.getByTestId('follow-row').count()) === 3); await a.getByTestId('constat-tabs').getByRole('button', { name: 'Constats' }).click();
  // Indicateurs, accueil et rapports de la page
  await a.goto(URL + '#/constats/indicateurs'); ok('Indicateurs : constats, kg et soldés', await until(async () => (await a.getByTestId('ci-total').textContent()) === '1' && (await a.getByTestId('ci-kg').textContent()).startsWith('42,5') && (await a.getByTestId('ci-solved').textContent()) === '1') && (await a.getByTestId('pareto-vital').textContent()).includes('EXT-01')); await A.shot('c9-indicateurs', true); ok('Indicateurs : pas de débordement sur téléphone', await noOverflow(a));
  await a.goto(URL + '#/'); ok('Accueil : constats de la semaine', await until(async () => (await a.getByTestId('home-constats-n').textContent()) === '1' && (await a.getByTestId('home-constats-kg').textContent()).startsWith('42,5')));
  await a.goto(URL + '#/constats/rapport');
  { const save = async (id) => { const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 60000 }), a.getByTestId(id).click()]); const f = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(f); return { name: dl.suggestedFilename(), f }; };
    await a.getByTestId('export-format').getByRole('button', { name: 'Excel' }).click(); const x = await save('export-excel'); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(x.f); const w = wb.getWorksheet('CONSTATS');
    ok('Rapport Excel des constats : constat, 3 photos, actions', /^IMACAB_Constat_anomalie_dechet_\d{4}-\d{2}\.xlsx$/.test(x.name) && w.actualRowCount === 2 && w.getCell('A2').value === ref && w.getImages().length === 3 && wb.getWorksheet('ACTIONS').actualRowCount === 4, x.name);
    await a.getByTestId('export-format').getByRole('button', { name: 'PowerPoint' }).click(); const pp = await save('export-ppt'); const zz = await JSZip.loadAsync(fs.readFileSync(pp.f)); const tx = (await Promise.all(Object.keys(zz.files).filter((n) => /slides\/slide\d+\.xml$/.test(n)).map((n) => zz.file(n).async('string')))).join(' ').replace(/<[^>]+>/g, ' ');
    ok('Rapport PowerPoint des constats', /^IMACAB_Constat_anomalie_dechet_\d{4}-\d{2}\.pptx$/.test(pp.name) && tx.includes('Rapport Constat anomalie déchet') && tx.includes(ref) && tx.includes('Broyage') === false && tx.includes('Resp Prod') && Object.keys(zz.files).filter((n) => /media\/image/.test(n)).length >= 3, pp.name); await A.shot('c10-rapport'); }
  await a.goto(URL + '#/constats/historique'); await a.getByTestId('constat-card').filter({ hasText: ref }).click(); await a.getByTestId('constat-status').waitFor(); ok('Retour vers l’historique d’où l’on vient', await vis(a.getByRole('button', { name: 'Historique des constats' })));
  ok('Constat soldé : verrouillé chez l’agent', await until(async () => (await u.getByTestId('constat-status').textContent()).includes('Soldé') && !(await u.getByTestId('constat-edit').count()) && !(await u.getByTestId('add-actions').count()), 15000));
  await a.getByTestId('constat-reopen').click(); await a.getByTestId('confirm-ok').click();
  ok('Réouverture', await until(async () => (await u.getByTestId('constat-edit').count()) === 1, 15000));

  // --- Conflit : l'agent modifie hors ligne un constat que l'administrateur solde entre-temps → le serveur refuse, la version du serveur revient
  await U.c.setOffline(true); await u.getByTestId('constat-edit').click(); await u.getByTestId('constat-lot').fill('OF-REFUSE'); await u.getByTestId('constat-save').click();
  ok('Hors ligne : modification visible sur le téléphone', await vis(u.getByText('OF-REFUSE')));
  await a.getByTestId('validation-open').click(); await a.getByTestId('validation-solder').click(); await a.getByTestId('confirm-ok').click(); await until(async () => (await a.getByTestId('constat-status').textContent()).includes('Soldé'));
  await a.waitForSelector('[data-testid=sync-badge][data-pending="0"]', { state: 'attached' }); await U.c.setOffline(false);
  ok('Modification refusée : le téléphone revient à la version du serveur', await until(async () => (await u.getByTestId('constat-status').textContent()).includes('Soldé') && await u.getByText('OF-78').isVisible() && !(await u.getByText('OF-REFUSE').count()), 40000));
  ok('Administrateur : version gardée', await vis(a.getByText('OF-78')) && !(await a.getByText('OF-REFUSE').count()));
  await a.getByTestId('constat-reopen').click(); await a.getByTestId('confirm-ok').click(); await until(async () => (await u.getByTestId('constat-edit').count()) === 1, 15000);
  // Deux actions ajoutées coup sur coup : aucune n'est perdue
  const avant = await a.getByTestId('constat-actions').getByTestId('action-row').count();
  for (const n of ['Vite 1', 'Vite 2', 'Vite 3']) { await u.getByTestId('add-actions').click(); await u.getByTestId('action-text').fill(n); await u.getByTestId('action-save').click(); await u.getByTestId('action-save').waitFor({ state: 'detached' }); }
  ok('Trois actions rapides : toutes gardées des deux côtés', await until(async () => (await u.getByTestId('constat-actions').getByTestId('action-row').count()) === avant + 3 && (await a.getByTestId('constat-actions').getByTestId('action-row').count()) === avant + 3, 15000));

  // --- Hors ligne : saisie gardée puis envoyée
  await u.evaluate(() => navigator.serviceWorker.ready); await U.c.setOffline(true);
  await u.goto(URL + '#/constats'); await u.getByTestId('constat-new').click(); await u.getByTestId('constat-machine').selectOption('__place__'); await u.getByTestId('constat-place').fill('Zone déchets');
  await u.getByTestId('constat-types').getByRole('button', { name: 'Cuivre' }).click(); await u.getByTestId('constat-new-photo').setInputFiles(IMG('icone-192.png')); await until(async () => (await u.getByTestId('constat-new-photos').locator('img').count()) === 1);
  await u.getByTestId('constat-save').click(); await u.waitForURL(/#\/constats\/.+/);
  ok('Hors ligne : constat enregistré sur le téléphone', await vis(u.getByRole('heading', { name: 'Zone déchets' })));
  await U.c.setOffline(false); await a.goto(URL + '#/constats');
  ok('Retour du réseau : constat reçu par l’administrateur', await vis(a.getByTestId('constat-card').filter({ hasText: 'Zone déchets' }), 40000));

  // --- Photo supprimée, puis constat supprimé
  await u.getByTestId('constat-photo').first().click(); await u.getByTestId('photo-delete').click(); await u.getByTestId('confirm-ok').click();
  ok('Photo supprimée', await until(async () => (await u.getByTestId('constat-photo').count()) === 0));
  await u.getByTestId('constat-delete').click(); await u.getByTestId('confirm-ok').click(); await u.waitForURL(/#\/constats$/);
  ok('Constat supprimé partout', await until(async () => (await a.getByTestId('constat-card').filter({ hasText: 'Zone déchets' }).count()) === 0, 15000));

  // --- Bureau
  const W = await a.context().newPage(); await W.setViewportSize({ width: 1366, height: 860 }); await W.goto(URL + '#/constats');
  ok('Bureau : menu « Constat anomalie déchet »', await vis(W.locator('aside').getByText('Constat anomalie déchet'))); await W.screenshot({ path: path.join(OUT, 'c7-bureau.png') });
  ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 400));
  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications réussies`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
