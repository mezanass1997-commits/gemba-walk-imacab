/* Test de bout en bout : node tests/e2e/e2e.cjs [url]  (build servi en statique) */
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const ExcelJS = require(path.join(__dirname, '../../node_modules/exceljs'));
const JSZip = require(path.join(__dirname, '../../node_modules/jszip'));
const URL = process.argv[2];
const OUT = path.join(__dirname, 'output'); fs.mkdirSync(OUT, { recursive: true });
const results = [];
const vis = (loc, timeout = 5000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false);
// Messages de connexion de Firebase pendant les essais hors ligne : attendus, pas des erreurs de l'application
const ignorable = (t) => /Could not reach Cloud Firestore|ERR_INTERNET_DISCONNECTED|net::ERR_|WebChannelConnection|Failed to load resource|@firebase\/firestore/.test(t);
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond, extra }); console.log(`${cond ? '✔' : '✘'} ${name}${extra ? ' — ' + extra : ''}`); };

/** Écart type : choisi dans la liste déroulante, ou écrit à la main */
const pickType = async (p, label) => {
  if (!(await p.getByTestId('dev-type-panel').count())) await p.getByTestId('dev-type').click();
  await p.getByTestId('dev-type-search').fill(label);
  const o = p.getByTestId('dev-type-option').filter({ hasText: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') });
  if (await o.count()) await o.first().click(); else await p.getByTestId('dev-type-add').click();
};
/** Machine : ouverte dans Paramètres > Zones et machines */
const editMachine = async (p, name) => {
  if (!/#\/parametres$/.test(p.url())) await p.goto(URL + '#/parametres'); await p.getByTestId('zone-row').first().waitFor();
  const b = p.getByRole('button', { name: `Modifier ${name}`, exact: true });
  for (const r of await p.getByTestId('zone-row').all()) { if (await b.count()) break; const t = r.getByRole('button').first(); if ((await t.getAttribute('aria-expanded')) === 'false') await t.click(); await p.waitForTimeout(80); }
  await b.click();
};
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !ignorable(m.text()) && errors.push(m.text()));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png'), fullPage: false });
  const confirmOk = () => page.getByTestId('confirm-ok').click();
  const closeModal = () => page.getByRole('button', { name: 'Fermer' }).last().click();

  await page.goto(URL);
  // --- Première installation : le premier compte devient administrateur
  await page.getByTestId('setup-name').waitFor();
  ok('Premier lancement → création du compte administrateur', true);
  await shot('00-first-install');
  await page.getByTestId('setup-name').fill('Chef Test');
  await page.getByTestId('setup-id').fill('chef');
  await page.getByTestId('setup-pw').fill('chef');
  await page.getByTestId('setup-pw2').fill('chef');
  await page.getByTestId('setup-submit').click();
  ok('Mot de passe faible refusé', await vis(page.getByText('au moins 8 caractères')));
  await page.getByTestId('setup-pw').fill('Gemba2026x');
  await page.getByTestId('setup-pw2').fill('Gemba2026x');
  await page.getByTestId('setup-submit').click();
  await page.waitForURL(/#\/configuration/, { timeout: 20000 });
  ok('Compte administrateur créé → assistant de configuration', true);
  await shot('01-setup');

  // --- Configuration initiale
  for (const z of ['Extrusion', 'Câblage']) { await page.getByTestId('setup-zone-input').fill(z); await page.getByTestId('setup-zone-add').click(); }
  await page.getByTestId('setup-next').click();
  await page.getByText('Coller une liste de machines').click();
  await page.locator('textarea').fill('EXT-01 ; Extrudeuse 1 ; Extrudeuse\nEXT-02 ; Extrudeuse 2 ; Extrudeuse\nTOR-01 ; Torsadeuse 1 ; Torsadeuse\nGAI-01 ; Gaineuse 1 ; Gaineuse');
  await page.getByRole('button', { name: 'Importer la liste' }).click();
  await shot('02-setup-machines');
  ok('Assistant : deux étapes, sans opérateurs', !(await page.getByText(/op[ée]rateur/i).count()));
  await page.getByTestId('setup-finish').click();
  await page.waitForURL(/#\/tour/);
  await page.getByTestId('machine-card').first().waitFor();
  ok('Configuration enregistrée (4 machines)', (await page.getByTestId('machine-card').count()) === 4);

  // --- Machines : ajout + modification
  await page.goto(URL + '#/machines'); await page.waitForURL(/#\/parametres$/); ok('Ancienne page Machines : renvoie à Paramètres', await vis(page.getByTestId('zones-admin')));
  await page.getByTestId('zone-row').filter({ hasText: 'Câblage' }).getByRole('button').first().click(); await page.getByTestId('zone-add-machine').click();
  await page.getByTestId('machine-code').fill('ARM-01');
  await page.getByTestId('machine-name').fill('Armure 1');
  await page.getByTestId('machine-type').selectOption('Armure');
  await page.getByTestId('machine-save').click();
  ok('Ajout machine', await vis(page.getByTestId('zone-machine').filter({ hasText: 'Armure 1' })));
  await editMachine(page, 'Armure 1');
  await page.getByTestId('machine-name').fill('Armure 1 bis');
  await page.getByTestId('machine-save').click();
  ok('Modification machine', await vis(page.getByTestId('zone-machine').filter({ hasText: 'Armure 1 bis' })));
  await shot('03-machines');

  // --- Suivi journalier
  await page.goto(URL + '#/tour');
  ok('Suivi journalier : ni poste ni opérateur', await vis(page.getByRole('heading', { name: 'Suivi journalier' })) && !(await page.getByTestId('tour-shift').count()) && !/op[ée]rateur|matin|nuit/i.test(await page.locator('main').textContent()));
  // Participants : saisis avant la première machine
  await page.getByTestId('participants-edit').click();
  await page.getByTestId('participant-input').fill('A. Chef – Production, B. Maint – Maintenance');
  await page.evaluate(() => { const seq = (window.__seq = []); const f = () => { const n = document.querySelectorAll('[data-testid=participant-list] button').length; if (seq.at(-1) !== n) seq.push(n); }; f(); new MutationObserver(f).observe(document.body, { childList: true, subtree: true }); });
  await page.getByTestId('participant-add').click();
  ok('Participants : deux personnes ajoutées d’un coup', await vis(page.getByTestId('participant-list').getByText('B. Maint – Maintenance')) && (await page.getByTestId('participant-list').getByRole('button').count()) === 2);
  await page.waitForTimeout(600);
  { const seq = await page.evaluate(() => window.__seq); ok('Participants : la liste ne disparaît pas pendant l’envoi au serveur', JSON.stringify(seq) === '[0,2]', JSON.stringify(seq)); }
  await page.getByTestId('participant-input').fill('C. Oubli');
  await page.getByTestId('participants-done').click();
  await page.getByText('Participants (3)').waitFor({ timeout: 5000 }).catch(() => undefined);
  ok('Participants : nom tapé sans « Ajouter » gardé', (await page.getByTestId('participants-names').textContent()) === 'A. Chef – Production, B. Maint – Maintenance, C. Oubli');
  await page.getByTestId('participants-edit').click();
  await shot('04b-participants');
  await page.getByRole('button', { name: 'Retirer C. Oubli' }).click();
  await page.getByTestId('participants-done').click();
  await page.getByText('Participants (2)').waitFor({ timeout: 5000 }).catch(() => undefined);
  await shot('04-tour-empty');
  await page.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 1' }).click();
  ok('Fiche machine : aucun opérateur à choisir', await vis(page.getByTestId('add-deviation')) && !/op[ée]rateur/i.test(await page.getByRole('dialog').textContent()));
  await page.getByTestId('add-deviation').click();
  await page.getByTestId('dev-status').waitFor();
  const stOpts = await page.getByTestId('dev-status').getByRole('button').allTextContents();
  ok('Statut : seulement « En cours » et « Soldé », « En cours » par défaut', JSON.stringify(stOpts) === JSON.stringify(['En cours', 'Soldé']) && (await page.getByTestId('dev-status').getByRole('button', { name: 'En cours' }).getAttribute('class')).includes('shadow'), stOpts.join(','));
  await page.getByTestId('dev-categories').getByRole('button', { name: '5S' }).click();
  ok('Écart type : la liste s’ouvre dès la catégorie choisie', await vis(page.getByTestId('dev-type-panel')) && (await page.getByTestId('dev-type-option').count()) === 5);
  await page.getByTestId('dev-type-search').fill('RANGE'); ok('Écart type : recherche sans accents', (await page.getByTestId('dev-type-option').allTextContents()).sort().join('|') === 'Matériel non rangé|Poste mal rangé'); await shot('05b-liste-types');
  await page.getByTestId('dev-type-search').fill('sol  SALE'); ok('Écart type : pas de doublon proposé pour « sol  SALE »', !(await page.getByTestId('dev-type-add').count())); await page.getByTestId('dev-type-search').press('Enter');
  ok('Écart type : repris comme dans la liste', (await page.getByTestId('dev-type').textContent()) === 'Sol sale');
  await page.getByTestId('dev-severity').getByRole('button', { name: '25 %' }).click();
  await shot('05-deviation-form');
  await page.getByTestId('dev-save-new').click();
  await page.getByTestId('dev-categories').getByRole('button', { name: 'Production NC' }).click();
  await pickType(page, 'Défaut de diamètre');
  await page.getByTestId('dev-severity').getByRole('button', { name: '100 %' }).click();
  await page.getByTestId('dev-description').fill('Diamètre mesuré 2,9 mm pour 2,5 mm nominal');
  await page.getByTestId('dev-photo-input').setInputFiles(path.join(__dirname, '../../public/icone-192.png'));
  await page.waitForTimeout(300);
  await page.getByTestId('dev-save').click();
  await page.waitForTimeout(300);
  ok('Plusieurs écarts sur une même machine', (await page.getByTestId('deviation-card').count()) === 2);
  await shot('06-machine-sheet');

  // Modification d'un écart
  await page.getByTestId('deviation-card').filter({ hasText: 'Sol sale' }).click();
  await page.getByTestId('dev-edit').click();
  await pickType(page, 'Sol sale – huile au sol');
  await page.getByTestId('dev-save').click();
  await page.waitForTimeout(300);
  ok('Modification écart', await vis(page.getByText('Sol sale – huile au sol')));
  // Suppression d'un écart (ajout puis suppression)
  await page.getByTestId('add-deviation').click();
  await page.getByTestId('dev-categories').getByRole('button', { name: 'Autre' }).click();
  await pickType(page, 'Écart à supprimer');
  await page.getByTestId('dev-save').click();
  await page.waitForTimeout(300);
  await page.getByTestId('deviation-card').filter({ hasText: 'Écart à supprimer' }).click();
  await page.getByTestId('dev-delete').click();
  await confirmOk();
  await page.waitForTimeout(300);
  ok('Suppression écart après confirmation', (await page.getByTestId('deviation-card').count()) === 2);
  await closeModal();

  await page.getByTestId('machine-card').filter({ hasText: 'Gaineuse 1' }).click();
  await page.getByTestId('add-deviation').click();
  await page.getByTestId('dev-categories').getByRole('button', { name: 'Déchets' }).click();
  await pickType(page, 'Perte matière');
  await page.getByTestId('dev-save').click();
  await page.waitForTimeout(300);
  await closeModal();
  // Torsadeuse : conforme
  await page.getByTestId('machine-card').filter({ hasText: 'Torsadeuse 1' }).click();
  await page.getByTestId('mark-compliant').click();
  await page.waitForTimeout(300);
  const prog = await page.getByTestId('tour-progress').textContent();
  ok('Avancement 3/5 = 60 %', prog.includes('3/5') && prog.includes('60'), prog);
  ok('Compteur écarts tour = 3', (await page.getByTestId('tour-devcount').textContent()) === '3');
  ok('Carte conforme', (await page.getByTestId('machine-card').filter({ hasText: 'Torsadeuse 1' }).getAttribute('data-state')) === 'ok');
  ok('Carte critique', (await page.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 1' }).getAttribute('data-state')) === 'crit');
  await shot('07-tour-progress');

  await page.getByTestId('finish-tour').click();
  await confirmOk();
  ok('Résumé de fin de tour', await vis(page.getByText('Résumé du suivi journalier')));
  ok('Résumé : participants de la tour', (await page.getByTestId('summary-participants').textContent()).includes('A. Chef – Production, B. Maint – Maintenance'));
  await shot('08-summary');
  await closeModal();

  // --- Tableau de bord
  await page.goto(URL + '#/tour/indicateurs');
  await page.waitForSelector('[data-testid=kpi-total]');
  ok('KPI total écarts = 3', (await page.getByTestId('kpi-total').textContent()) === '3');
  ok('KPI critiques = 1', (await page.getByTestId('kpi-critical').textContent()) === '1');
  ok('KPI réalisation = 60 %', (await page.getByTestId('kpi-completion').textContent()).startsWith('60'));
  const pct5s = (await page.getByTestId('pct-5S').textContent()).replace(/\s/g, ' ');
  ok('% catégorie 5S = 33,3 %', pct5s.includes('33,3'), pct5s);
  const rankTxt = await page.getByTestId('machine-indicators').textContent();
  ok('Indicateurs par machine : Extrudeuse 1 en tête (66,7 %)', rankTxt.indexOf('Extrudeuse 1') < rankTxt.indexOf('Gaineuse 1') && rankTxt.includes('66,7'));
  ok('Indicateurs par machine : toutes les machines, même sans écart (5)', (await page.getByTestId('mi-row').count()) === 5);
  ok('Pareto par machine : graphique + priorité', await vis(page.getByTestId('pareto-chart').locator('svg')) && (await page.getByTestId('pareto-vital').textContent()).includes('EXT-01'), await page.getByTestId('pareto-vital').textContent());
  await page.getByTestId('pareto-tabs').getByRole('button', { name: 'Catégories' }).click();
  ok('Pareto par catégorie', (await page.getByTestId('pareto-vital').textContent()).includes('catégorie'));
  await page.getByTestId('pareto-tabs').getByRole('button', { name: 'Types' }).click();
  ok('Pareto par type d’écart', (await page.getByTestId('pareto-vital').textContent()).includes("type(s) d'écart"));
  await page.getByTestId('pareto').scrollIntoViewIfNeeded();
  await page.getByTestId('pareto-tabs').getByRole('button', { name: 'Machines' }).click();
  await page.waitForTimeout(300);
  await page.getByTestId('pareto').screenshot({ path: path.join(OUT, '09d-pareto.png') });
  await page.getByTestId('machine-indicators').screenshot({ path: path.join(OUT, '09e-indicateurs.png') });
  ok('Tableau de bord : aucun opérateur, écarts soldés affichés', !/op[ée]rateur/i.test(await page.locator('main').textContent()) && (await page.getByTestId('kpi-solved').textContent()) === '0');
  await shot('09-dashboard');
  await page.screenshot({ path: path.join(OUT, '09b-dashboard-full.png'), fullPage: true });
  await page.getByTestId('filters-toggle').click();
  await page.getByLabel('Catégorie').selectOption({ label: '5S' });
  ok('Filtre catégorie → total 1', (await page.getByTestId('kpi-total').textContent()) === '1');
  await page.getByRole('button', { name: 'Réinitialiser' }).click();
  ok('Réinitialisation filtres', (await page.getByTestId('kpi-total').textContent()) === '3');
  await page.getByRole('button', { name: 'Hier' }).click();
  ok('Filtre « Hier » → 0 écart', (await page.getByTestId('kpi-total').textContent()) === '0');
  await page.getByRole('button', { name: "Aujourd'hui" }).click();
  // Filtre « Mois »
  await page.getByTestId('period-monthpick').click();
  const curMonth = await page.getByTestId('month-select').inputValue();
  ok('Filtre mois : mois courant → 3 écarts', (await page.getByTestId('kpi-total').textContent()) === '3', curMonth);
  const opts = await page.getByTestId('month-select').locator('option').allTextContents();
  ok('Filtre mois : liste en français', opts.length >= 12 && /^(Janvier|Février|Mars|Avril|Mai|Juin|Juillet|Août|Septembre|Octobre|Novembre|Décembre) \d{4}$/.test(opts[0]), opts.slice(0, 2).join(', '));
  await page.getByTestId('month-select').selectOption({ index: 1 });
  ok('Filtre mois : mois précédent → 0 écart', (await page.getByTestId('kpi-total').textContent()) === '0');
  await shot('09c-dashboard-mois');
  await page.getByRole('button', { name: "Aujourd'hui" }).click();

  // --- Tableau de bord : les trois suivis
  await page.goto(URL + '#/'); await page.getByTestId('home-jour').waitFor();
  ok('Accueil : Suivi journalier, GEMBA WALK et Constat anomalie déchet', await vis(page.getByTestId('home-hebdo')) && await vis(page.getByTestId('home-constats')));
  { const v = (id) => page.getByTestId(id).textContent(); const got = [await v('home-jour-releves'), await v('home-jour-soldes'), (await v('home-jour-realisation')).replace(/\s/g, ''), await v('home-jour-open'), await v('home-hebdo-releves'), await v('home-constats-n')];
    ok('Accueil : chiffres du suivi, rien dans les deux autres', JSON.stringify(got) === JSON.stringify(['3', '0', '60%', '3', '0', '0']), got.join(' ')); }
  ok('Accueil : graphique d’évolution', await vis(page.getByTestId('home-jour').getByTestId('evolution').locator('svg')) && await vis(page.getByTestId('home-hebdo').getByText('Pas encore de données')));
  { const P = page.getByTestId('home-period'), v = (id) => page.getByTestId(id).textContent();
    ok('Accueil : filtre Aujourd’hui, Cette semaine, Ce mois, Personnalisé', (await P.getByRole('button').allTextContents()).join('|') === 'Aujourd’hui|Cette semaine|Ce mois|Personnalisé');
    await P.getByRole('button', { name: 'Aujourd’hui' }).click(); ok('Accueil : aujourd’hui', (await v('home-jour-releves')) === '3' && await vis(page.getByTestId('home-jour').getByText('Écarts aujourd’hui')) && await vis(page.getByTestId('home-jour').getByText('14 derniers jours')) && await vis(page.getByTestId('home-hebdo').getByText('ceux de la semaine en cours')));
    await P.getByRole('button', { name: 'Ce mois' }).click(); ok('Accueil : ce mois', (await v('home-jour-releves')) === '3' && await vis(page.getByTestId('home-jour').getByText('Évolution par mois')));
    await P.getByRole('button', { name: 'Personnalisé' }).click(); await page.getByTestId('home-from').fill('2020-01-01'); await page.getByTestId('home-to').fill('2020-01-31');
    ok('Accueil : dates personnalisées sans données', (await v('home-jour-releves')) === '0' && (await v('home-title')) === 'Du 01/01/2020 au 31/01/2020' && await vis(page.getByTestId('home-jour').getByText('Aucun écart sur cette période')));
    await page.getByTestId('home-to').fill(await page.evaluate(() => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })); ok('Accueil : dates personnalisées avec données', (await v('home-jour-releves')) === '3' && await vis(page.getByTestId('home-jour').getByText('Évolution par année')));
    await page.goto(URL + '#/parametres'); await page.goto(URL + '#/'); ok('Accueil : période gardée', (await page.getByTestId('home-from').inputValue()) === '2020-01-01'); await P.getByRole('button', { name: 'Cette semaine' }).click(); }
  ok('Accueil : pas de défilement de côté', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(OUT, '09f-accueil.png'), fullPage: true });
  await page.goto(URL + '#/historique'); await page.getByTestId('hist-search').waitFor(); ok('Anciennes adresses redirigées', /#\/tour\/historique$/.test(page.url()));
  await page.goto(URL + '#/export?date=2026-12-01'); await page.getByTestId('export-format').waitFor(); ok('Ancien lien de rapport : date gardée', /#\/tour\/rapport\?date=2026-12-01$/.test(page.url()));

  // --- Historique
  await page.goto(URL + '#/tour/historique');
  await page.getByTestId('period-monthpick').click();
  ok('Historique : filtre mois disponible', (await page.getByTestId('deviation-card').count()) === 3);
  await page.getByTestId('hist-search').fill('diametre');
  ok('Recherche historique (sans accents)', (await page.getByTestId('deviation-card').count()) === 1);
  await page.getByTestId('deviation-card').first().click();
  ok('Détail écart avec photo', await vis(page.getByAltText("Photo de l'écart")));
  await shot('10-detail');
  // Solder l'écart avec une photo « état après »
  await page.getByTestId('dev-resolve').click();
  ok('Solder : fenêtre photo état après', await vis(page.getByRole('button', { name: 'Prendre la photo état après' })));
  await page.getByTestId('resolve-photo-input').setInputFiles(path.join(__dirname, '../../public/icone-512.png'));
  await page.waitForTimeout(300);
  ok('Solder : aperçu photo état après', await vis(page.getByAltText('Photo état après')));
  await page.getByTestId('resolve-action').fill('Réglage filière, diamètre contrôlé 2,5 mm');
  await shot('10b-solder');
  await page.getByTestId('resolve-confirm').click();
  await page.waitForTimeout(300);
  await page.getByTestId('deviation-card').first().click();
  ok('Détail : photos Avant / Après côte à côte', await vis(page.getByTestId('dev-before-after')) && await vis(page.getByAltText('Photo état après')) && await vis(page.getByAltText("Photo de l'écart")));
  ok('Détail : statut Soldé + action', await vis(page.getByText('Réglage filière, diamètre contrôlé 2,5 mm')) && !(await vis(page.getByTestId('dev-resolve'))));
  await shot('10c-avant-apres');
  // Le formulaire de modification affiche la photo état après
  await page.getByTestId('dev-edit').click();
  ok('Formulaire : champ photo état après (statut Soldé)', await vis(page.getByTestId('dev-after-section')) && await vis(page.getByTestId('dev-after-section').getByAltText('Photo état après')));
  await closeModal();

  // --- Détail machine
  await page.goto(URL + '#/operateurs'); await page.getByTestId('home-jour').waitFor(); ok('Ancienne page Opérateurs : retour à l’accueil', /#\/$/.test(page.url()));
  await page.goto(URL + '#/tour/indicateurs');
  await page.getByTestId('mi-row').filter({ hasText: 'Gaineuse 1' }).first().click();
  ok('Détail machine : historique sans opérateur', await vis(page.getByText('Historique des inspections')) && !/op[ée]rateur/i.test(await page.locator('main').textContent()));
  await shot('12-machine-detail');

  // --- Export Excel
  await page.goto(URL + '#/tour/rapport');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-excel').click()]);
  const xlsx = path.join(OUT, dl.suggestedFilename()); await dl.saveAs(xlsx);
  ok('Nom de fichier Excel', /^IMACAB_Suivi_journalier_\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(xlsx);
  const names = wb.worksheets.map((w) => w.name);
  ok('6 feuilles, sans OPERATEURS', JSON.stringify(names) === JSON.stringify(['DASHBOARD', 'ECARTS', 'MACHINES', 'STATISTIQUES', 'PAR MOIS', 'INSPECTIONS']), names.join(','));
  const ec = wb.getWorksheet('ECARTS');
  ok('ECARTS : 3 lignes + entête', ec.actualRowCount === 4);
  ok('ECARTS : entête figée + filtre', ec.views[0].state === 'frozen' && !!ec.autoFilter);
  ok('ECARTS : colonnes « Mois » et « Image écart »', ec.getCell('C1').value === 'Mois' && /^\d{4}-\d{2} \S+$/.test(ec.getCell('C2').value) && ec.getCell('O1').value === 'Image écart', String(ec.getCell('C2').value));
  const pm = wb.getWorksheet('PAR MOIS');
  ok('PAR MOIS : 1 mois, 3 écarts, 3 inspections', pm.getCell('A2').value === ec.getCell('C2').value && pm.getCell('E2').value === 3 && pm.getCell('B2').value === 3 && pm.getCell('A3').value === 'TOTAL');
  { const wi = wb.getWorksheet('INSPECTIONS'); const c = wi.getRow(1).values.indexOf('Participants');
    ok('INSPECTIONS : participants sur chaque fiche de la tour', c > 0 && [2, 3, 4].every((r) => wi.getRow(r).getCell(c).value === 'A. Chef – Production, B. Maint – Maintenance'), `col=${c}`); }
  ok('INSPECTIONS : colonne « Mois »', wb.getWorksheet('INSPECTIONS').getCell('C1').value === 'Mois');
  const ecImgs = ec.getImages();
  const diamRow = ec.getRows(2, 3).find((r) => String(r.getCell(8).value).includes('diamètre')).number;
  const imgAt = (col) => ecImgs.find((im) => Math.floor(im.range.tl.nativeCol) === col);
  ok('ECARTS : ni poste ni opérateur', !ec.getRow(1).values.some((v) => /poste|op[ée]rateur/i.test(String(v))));
  ok('ECARTS : colonne « Image après »', ec.getCell('P1').value === 'Image après');
  ok('ECARTS : photo avant + photo après sur la ligne de l’écart', ecImgs.length === 2 && imgAt(14) && imgAt(15) && Math.floor(imgAt(14).range.tl.nativeRow) === diamRow - 1 && Math.floor(imgAt(15).range.tl.nativeRow) === diamRow - 1, `images=${ecImgs.length}`);
  ok('ECARTS : écart soldé = Soldé', ec.getRow(diamRow).getCell(11).value === 'Soldé' && !ec.getRow(diamRow).getCell(16).value);
  ok('DASHBOARD : logo IMACAB', wb.getWorksheet('DASHBOARD').getImages().length >= 2);
  ok('ECARTS : date au format date', ec.getCell('B2').value instanceof Date && ec.getCell('B2').numFmt === 'dd/mm/yyyy');
  const st = wb.getWorksheet('STATISTIQUES');
  const row5s = st.getRows(2, 8).find((r) => r.getCell(1).value === '5S');
  ok('STATISTIQUES : 5S = 1 / 33,3 %', row5s.getCell(2).value === 1 && Math.abs(row5s.getCell(3).value - 0.333) < 0.001 && row5s.getCell(3).numFmt === '0.0%');
  const mac = wb.getWorksheet('MACHINES');
  ok('MACHINES : 5 machines', mac.actualRowCount === 6);
  const ins = wb.getWorksheet('INSPECTIONS');
  ok('INSPECTIONS : 3 inspections', ins.actualRowCount === 4);
  ok('DASHBOARD : graphiques intégrés', wb.getWorksheet('DASHBOARD').getImages().length >= 1);

  // --- Export PowerPoint
  await page.getByTestId('export-format').getByRole('button', { name: 'PowerPoint' }).click();
  ok('Export : choix PowerPoint', await vis(page.getByTestId('export-ppt')) && await vis(page.getByTestId('ppt-content')));
  await page.waitForTimeout(500);
  await shot('13b-export-ppt');
  const [pdl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId('export-ppt').click()]);
  ok('Nom de fichier PowerPoint', /^IMACAB_Suivi_journalier_\d{4}-\d{2}-\d{2}\.pptx$/.test(pdl.suggestedFilename()), pdl.suggestedFilename());
  const pptPath = path.join(OUT, pdl.suggestedFilename()); await pdl.saveAs(pptPath);
  const zip = await JSZip.loadAsync(fs.readFileSync(pptPath));
  const slideFiles = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
  const slideTxt = await Promise.all(slideFiles.map((f) => zip.file(f).async('string')));
  const txt = (i) => (slideTxt[i] || '').replace(/<[^>]+>/g, ' ');
  const find = (t) => slideTxt.findIndex((x, i) => txt(i).includes(t));
  ok('PPT : 8 diapositives (couverture, synthèse, indicateurs, 3 Pareto, à solder, avant/après)', slideFiles.length === 8, `slides=${slideFiles.length}`);
  ok('PPT : couverture avec les participants', txt(0).includes('Rapport Suivi journalier') && !/op[ée]rateur|matin/i.test(slideTxt.join(' ').replace(/<[^>]+>/g, ' ')) && txt(0).includes('Participants : ') && txt(0).includes('B. Maint – Maintenance'));
  ok('PPT : synthèse + points clés', txt(1).includes('Synthèse de la période') && txt(1).includes('Points clés') && txt(1).includes('3 écart(s) relevé(s)'));
  const iInd = find('Indicateurs par machine');
  ok('PPT : indicateurs par machine (toutes les machines, même sans écart)', iInd === 2 && txt(iInd).includes('Extrudeuse 2') && txt(iInd).includes('Armure 1 bis') && txt(iInd).includes('% soldés'));
  const iPm = find('Pareto des écarts par machine'), iPc = find('Pareto des écarts par catégorie'), iPt = find('Pareto des écarts par type');
  ok('PPT : Pareto par machine, catégorie et type', iPm === 3 && iPc === 4 && iPt === 5 && txt(iPm).includes('À traiter en priorité') && txt(iPm).includes('EXT-01'), `${iPm},${iPc},${iPt}`);
  const chartFiles = Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f));
  ok('PPT : graphiques natifs (synthèse + 3 Pareto)', chartFiles.length === 4, `charts=${chartFiles.length}`);
  const combo = await Promise.all(chartFiles.map((f) => zip.file(f).async('string')));
  ok('PPT : Pareto = barres + courbe du cumul sur 2 axes', combo.filter((x) => x.includes('<c:barChart>') && x.includes('<c:lineChart>')).length === 3);
  const iSold = find('Écarts à solder');
  ok('PPT : tableau des écarts à solder', iSold === 6 && txt(iSold).includes('Sol sale'));
  const iAa = find('Avant / Après');
  ok('PPT : diapositive Avant / Après', iAa === 7 && txt(iAa).includes('AVANT') && txt(iAa).includes('APRÈS') && txt(iAa).includes('Réglage filière'));
  const picRels = (await zip.file(`ppt/slides/_rels/slide${iAa + 1}.xml.rels`).async('string')).match(/relationships\/image"/g) || [];
  ok('PPT : photos avant et après insérées', picRels.length === 2, `images=${picRels.length}`);

  // --- Sauvegarde JSON
  await page.goto(URL + '#/parametres');
  const [bk] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup-export').click()]);
  const bkPath = path.join(OUT, bk.suggestedFilename()); await bk.saveAs(bkPath);
  const bj = JSON.parse(fs.readFileSync(bkPath, 'utf8'));
  ok('Sauvegarde JSON complète', bj.app === 'tour-de-ligne' && bj.data.machines.length === 5 && bj.data.deviations.length === 3 && bj.data.photos.length === 2,
    `machines=${bj.data.machines.length} écarts=${bj.data.deviations.length} photos=${bj.data.photos.length}`);
  // Fichier invalide refusé
  const bad = path.join(OUT, 'bad.json'); fs.writeFileSync(bad, '{"foo":1}');
  await page.getByTestId('backup-file').setInputFiles(bad);
  ok('Restauration : fichier invalide refusé', await vis(page.getByText('Fichier refusé')));
  await closeModal();
  // Reprise d'une sauvegarde de l'ancienne application (hors ligne) : un écart et sa photo en plus
  const old = JSON.parse(JSON.stringify(bj));
  const src = old.data.deviations.find((d) => d.title.includes('Sol sale'));
  old.data.deviations.push({ ...src, status: 'ouvert', id: 'old-dev-1', ref: 'EC-ANCIEN-001', title: 'Ancien écart importé', photoId: 'old-photo-1', afterPhotoId: null, createdBy: undefined, createdByName: undefined, updatedAt: new Date().toISOString() });
  old.data.photos.push({ id: 'old-photo-1', dataUrl: bj.data.photos[0].dataUrl, createdAt: new Date().toISOString() });
  const oldPath = path.join(OUT, 'ancienne-sauvegarde.json'); fs.writeFileSync(oldPath, JSON.stringify(old));
  await page.getByTestId('backup-file').setInputFiles(oldPath);
  ok('Import : aperçu de la sauvegarde', await vis(page.getByTestId('restore-confirm')));
  await page.getByTestId('restore-confirm').click();
  await page.waitForTimeout(800);
  await page.goto(URL + '#/tour/indicateurs');
  await page.getByRole('button', { name: "Aujourd'hui" }).click();
  ok('Import de l’ancienne sauvegarde : écart ajouté (4)', (await page.getByTestId('kpi-total').textContent()) === '4');
  await page.goto(URL + '#/tour/historique'); await page.getByTestId('period-monthpick').click(); await page.getByTestId('hist-search').fill('Ancien écart');
  ok('Ancien statut « Ouvert » affiché « En cours »', await vis(page.getByTestId('deviation-card').filter({ hasText: 'Ancien écart importé' }).filter({ hasText: 'En cours' })));
  await page.goto(URL + '#/tour/indicateurs');
  let TOTAL = 4;

  // --- Import de la base Excel (données de test fictives)
  const baseXlsx = path.join(OUT, 'base-test.xlsx');
  { const w = new ExcelJS.Workbook(); const s = w.addWorksheet('Base');
    s.addRow(['Base de test']); s.addRow(['Zone', 'Machine', 'Matricule', 'Nom']);
    [['Tréfilage', 'TREF-A', 9001, 'TEST. UN'], ['Tréfilage', 'TREF-A', 9002, 'TEST. DEUX'], ['Tréfilage', 'TREF-B', 9001, 'TEST. UN'], ['Tréfilage', 'TREF-B', 9003, 'TEST. TROIS']].forEach((r) => s.addRow(r));
    await w.xlsx.writeFile(baseXlsx); }
  await page.goto(URL + '#/parametres');
  await page.getByTestId('open-import').click();
  await page.getByTestId('import-file').setInputFiles(baseXlsx);
  await page.getByTestId('import-preview').waitFor();
  ok('Import Excel : aperçu (1 zone, 2 machines, aucun opérateur)', (await page.getByTestId('import-Zones').textContent()) === '1' && (await page.getByTestId('import-Machines').textContent()) === '2' && !(await page.getByTestId('import-Opérateurs').count()));
  await page.getByTestId('import-confirm').click();
  await page.waitForTimeout(400);
  await page.goto(URL + '#/tour');
  await page.getByTestId('machine-card').filter({ hasText: 'TREF-B' }).waitFor();
  ok('Import Excel : machines dans le suivi', (await page.getByTestId('machine-card').count()) === 7);
  { const noms = await page.evaluate(async () => { const o = indexedDB.open('gemba-walk-online'); await new Promise((res) => (o.onsuccess = res)); return new Promise((res) => { const q = o.result.transaction('operators').objectStore('operators').count(); q.onsuccess = () => res(q.result); }); });
    ok('Import Excel : aucun nom enregistré', noms === 0, `operateurs=${noms}`); }
  await page.goto(URL + '#/parametres'); await page.getByTestId('zone-row').first().getByRole('button').first().click(); await page.getByTestId('zone-machine').first().waitFor();
  ok('Zones et machines : pas de défilement de côté sur téléphone', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: path.join(OUT, '12c-machines-mobile.png') });
  await page.goto(URL + '#/tour/indicateurs');
  await page.getByTestId('kpi-total').waitFor();

  // ===== Comptes des agents 5S (zones) =====
  await page.goto(URL + '#/parametres');
  await page.getByTestId('accounts').waitFor();
  const mkAccount = async (name, id, pw, zones) => {
    await page.getByTestId('account-new').click();
    await page.getByTestId('account-name').fill(name);
    await page.getByTestId('account-id').fill(id);
    await page.getByTestId('account-pw').fill(pw);
    for (const z of zones) await page.getByTestId('account-zones').getByRole('button', { name: z, exact: true }).click();
    await page.getByTestId('account-save').click();
    await page.getByTestId('account-row').filter({ hasText: name }).waitFor({ timeout: 15000 });
  };
  await page.getByTestId('account-new').click();
  await page.getByTestId('account-name').fill('Faible'); await page.getByTestId('account-id').fill('faible'); await page.getByTestId('account-pw').fill('faible12');
  await page.getByTestId('account-zones').getByRole('button', { name: 'Extrusion', exact: true }).click();
  await page.getByTestId('account-save').click();
  ok('Compte agent : mot de passe contenant l’identifiant refusé', await vis(page.getByText("ne doit pas contenir l'identifiant")));
  await closeModal();
  await mkAccount('Agent Un', 'a.un', 'Agent1pass', ['Extrusion']);
  await mkAccount('Agent Deux', 'a.deux', 'Agent2pass', ['Extrusion']);
  await mkAccount('Agent Trois', 'b.trois', 'Agent3pass', ['Câblage']);
  ok('Comptes agents créés (3 + administrateur)', (await page.getByTestId('account-row').count()) === 4);
  await shot('17-comptes');

  const agentPage = async (id, pw) => {
    const c = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(`${id}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !ignorable(m.text()) && errors.push(`${id}: ${m.text()}`));
    await p.goto(URL);
    await p.getByTestId('login-id').fill(id); await p.getByTestId('login-pw').fill(pw);
    await p.getByTestId('login-submit').click();
    await p.waitForSelector('[data-testid=sync-badge][data-loaded="1"]', { state: 'attached', timeout: 20000 });
    return { c, p };
  };
  const histCount = async (p, search = '') => {
    await p.goto(URL + '#/tour/historique');
    await p.getByTestId('period-monthpick').click();
    await p.getByTestId('hist-search').fill(search);
    await p.waitForTimeout(300);
    return p.getByTestId('deviation-card').count();
  };
  const waitCard = (p, text, timeout = 15000) => p.getByTestId('deviation-card').filter({ hasText: text }).first().waitFor({ timeout }).then(() => true).catch(() => false);

  // Mauvais mot de passe
  { const c = await browser.newContext({ ...devices['Pixel 7'] }); const p = await c.newPage(); await p.goto(URL);
    await p.getByTestId('login-id').fill('a.un'); await p.getByTestId('login-pw').fill('Mauvais123'); await p.getByTestId('login-submit').click();
    ok('Connexion : mauvais mot de passe refusé', await vis(p.getByText('Identifiant ou mot de passe incorrect')));
    await p.screenshot({ path: path.join(OUT, '18-login.png') }); await c.close(); }

  const A1 = await agentPage('a.un', 'Agent1pass');
  { const deux = await A1.c.newPage(); await deux.goto(URL); ok('Deuxième onglet : déjà connecté', await vis(deux.getByTestId('home-jour'), 15000)); await deux.waitForTimeout(2500);
    ok('Deuxième onglet ouvert : le premier reste connecté', await vis(A1.p.getByTestId('home-jour')) && !(await A1.p.getByTestId('login-id').count())); await deux.close(); }
  await A1.p.goto(URL + '#/tour'); await A1.p.getByTestId('machine-card').first().waitFor();
  const a1cards = await A1.p.getByTestId('machine-card').allTextContents();
  ok('Agent Extrusion : seulement les machines de sa zone (4)', a1cards.length === 4 && !a1cards.some((t) => /Armure|TREF/.test(t)), `machines=${a1cards.length}`);
  ok('Agent de la zone : voit les participants du jour', await vis(A1.p.getByTestId('participants-names').getByText('A. Chef – Production')));
  await A1.p.getByTestId('participants-edit').click();
  await A1.p.getByTestId('participant-known').getByRole('button', { name: 'Agent Un' }).click();
  await A1.p.getByTestId('participants-done').click();
  await page.goto(URL + '#/tour');
  ok('Administrateur : participant ajouté par l’agent reçu en direct', await vis(page.getByTestId('participants-names').getByText('Agent Un'), 15000));
  // Un autre jour : liste séparée, puis reprise de la dernière liste
  const jour = await A1.p.getByTestId('tour-date').inputValue(); const hier = new Date(Date.parse(jour + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
  await A1.p.getByTestId('tour-date').fill(hier);
  ok('Un autre jour : liste vide', await vis(A1.p.getByText('Qui participe avec vous ?')));
  await A1.p.getByTestId('participants-edit').click(); await A1.p.getByTestId('participant-input').fill('D. Hier'); await A1.p.getByTestId('participants-done').click();
  await A1.p.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 2' }).click(); await A1.p.getByTestId('mark-compliant').click(); await A1.p.waitForTimeout(400);
  await A1.p.getByTestId('tour-date').fill(jour);
  ok('Un jour ne change pas l’autre', await vis(A1.p.getByText('Participants (3)')));
  await A1.p.getByTestId('participants-edit').click(); await A1.p.getByTestId('participants-last').click();
  ok('Reprendre la dernière liste de participants', await vis(A1.p.getByText('Présents (4)')));
  await A1.p.getByRole('button', { name: 'Retirer D. Hier' }).click(); await A1.p.getByTestId('participants-done').click(); await A1.p.getByText('Participants (3)').waitFor();
  await A1.p.screenshot({ path: path.join(OUT, '19-agent-tour.png') });
  ok('Agent Extrusion : écarts de sa zone (4)', (await histCount(A1.p)) === 4);
  await A1.p.goto(URL + '#/tour/indicateurs'); await A1.p.getByTestId('dash-scope').waitFor();
  ok('Tableau de bord agent : « Mes zones : Extrusion »', (await A1.p.getByTestId('dash-scope').textContent()).includes('Mes zones : Extrusion'));
  ok('Tableau de bord agent : indicateurs de ses 4 machines', (await A1.p.getByTestId('mi-row').count()) === 4);
  ok('Tableau de bord agent : Pareto de sa zone', await vis(A1.p.getByTestId('pareto-chart').locator('svg')));
  await A1.p.screenshot({ path: path.join(OUT, '19b-agent-dashboard.png'), fullPage: true });
  await histCount(A1.p);
  await A1.p.getByTestId('deviation-card').filter({ hasText: 'Sol sale – huile au sol' }).click();
  await A1.p.getByTestId('dev-resolve').waitFor();
  ok('Écart saisi par un autre : ni Modifier ni Supprimer, mais Solder', (await A1.p.getByTestId('dev-edit').count()) === 0 && (await A1.p.getByTestId('dev-delete').count()) === 0);
  ok('Détail : « Saisi par »', await vis(A1.p.getByText('Chef Test')));
  await A1.p.getByRole('button', { name: 'Fermer' }).last().click();
  // L'agent saisit un écart avec photo
  await A1.p.goto(URL + '#/tour');
  await A1.p.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 2' }).click();
  await A1.p.getByTestId('add-deviation').click();
  await A1.p.getByTestId('dev-categories').getByRole('button', { name: '5S' }).click();
  await pickType(A1.p, 'Fuite huile EXT-02');
  await A1.p.getByTestId('dev-severity').getByRole('button', { name: '75 %' }).click();
  const gal = A1.p.getByTestId('dev-photo-input-gallery');
  ok('Photo : bouton Galerie (sans forcer l’appareil photo)', await vis(A1.p.getByTestId('dev-photo-input-gallery-btn')) && (await gal.getAttribute('capture')) === null && (await A1.p.getByTestId('dev-photo-input').getAttribute('capture')) === 'environment');
  const [chooser] = await Promise.all([A1.p.waitForEvent('filechooser'), A1.p.getByTestId('dev-photo-input-gallery-btn').click()]);
  await chooser.setFiles(path.join(__dirname, '../../public/icone-192.png'));
  ok('Photo choisie dans la galerie : aperçu', await vis(A1.p.getByAltText("Photo de l'écart")));
  await A1.p.screenshot({ path: path.join(OUT, '19d-photo-galerie.png') });
  await A1.p.waitForTimeout(300);
  await A1.p.getByTestId('dev-save').click();
  await A1.p.waitForTimeout(500);
  await A1.p.getByTestId('deviation-card').filter({ hasText: 'Fuite huile EXT-02' }).click();
  ok('Agent : son écart → Modifier et Supprimer', await vis(A1.p.getByTestId('dev-edit')) && await vis(A1.p.getByTestId('dev-delete')));
  await A1.p.getByRole('button', { name: 'Fermer' }).last().click();
  await A1.p.getByRole('button', { name: 'Fermer' }).last().click().catch(() => undefined);
  // L'administrateur le voit en direct
  await page.goto(URL + '#/tour/historique'); await page.getByTestId('period-monthpick').click(); await page.getByTestId('hist-search').fill('Fuite');
  ok('Administrateur : écart de l’agent reçu en direct', await waitCard(page, 'Fuite huile EXT-02'));
  await page.getByTestId('deviation-card').filter({ hasText: 'Fuite huile EXT-02' }).click();
  ok('Administrateur : photo de l’agent chargée', await vis(page.getByAltText("Photo de l'écart"), 15000));
  ok('Administrateur : peut modifier l’écart d’un agent', await vis(page.getByTestId('dev-edit')));
  await closeModal();
  TOTAL++;

  // Deuxième agent de la même zone : solde l'écart de l'agent 1 avec une photo après
  const A2 = await agentPage('a.deux', 'Agent2pass');
  await histCount(A2.p, 'Fuite');
  ok('Agent 2 (même zone) : voit l’écart de l’agent 1', await waitCard(A2.p, 'Fuite huile EXT-02'));
  await A2.p.getByTestId('deviation-card').filter({ hasText: 'Fuite huile EXT-02' }).click();
  ok('Agent 2 : pas de Modifier / Supprimer sur l’écart de l’agent 1', await vis(A2.p.getByTestId('dev-resolve')) && (await A2.p.getByTestId('dev-edit').count()) === 0 && (await A2.p.getByTestId('dev-delete').count()) === 0);
  await A2.p.getByTestId('dev-resolve').click();
  await A2.p.getByTestId('resolve-photo-input').setInputFiles(path.join(__dirname, '../../public/icone-512.png'));
  await A2.p.waitForTimeout(300);
  await A2.p.getByTestId('resolve-action').fill('Joint changé, sol nettoyé');
  await A2.p.getByTestId('resolve-confirm').click();
  await A2.p.waitForTimeout(500);
  await A2.p.waitForSelector('[data-testid=sync-badge][data-pending="0"]', { state: 'attached', timeout: 15000 }).catch(() => undefined);
  ok('Agent 2 : solde accepté par le serveur (pas d’erreur)', !(await vis(A2.p.getByText('refusée'), 1500)));
  await histCount(A1.p, 'Fuite');
  ok('Agent 1 : voit l’écart soldé par l’agent 2', await A1.p.getByTestId('deviation-card').filter({ hasText: 'Fuite huile EXT-02' }).filter({ hasText: 'Soldé' }).first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false));
  await A1.p.getByTestId('deviation-card').filter({ hasText: 'Fuite huile EXT-02' }).click();
  ok('Agent 1 : photos avant / après (photo après prise par l’agent 2)', await vis(A1.p.getByTestId('dev-before-after'), 15000) && await vis(A1.p.getByAltText('Photo état après'), 15000));
  ok('Agent 1 : « Dernière modification » par l’agent 2', await vis(A1.p.getByText('Agent Deux')));
  await A1.p.screenshot({ path: path.join(OUT, '20-agent-avant-apres.png') });
  await A1.p.getByRole('button', { name: 'Fermer' }).last().click();
  await A2.c.close();

  // Agent d'une autre zone
  const A3 = await agentPage('b.trois', 'Agent3pass');
  await A3.p.goto(URL + '#/tour'); await A3.p.getByTestId('machine-card').first().waitFor();
  const a3cards = await A3.p.getByTestId('machine-card').allTextContents();
  ok('Agent Câblage : seulement Armure 1 bis', a3cards.length === 1 && a3cards[0].includes('Armure'), a3cards.join('|'));
  ok('Agent Câblage : aucun écart de l’Extrusion', (await histCount(A3.p)) === 0);
  // Écart écrit à la main par un agent d'une autre zone : arrivé dans la liste de tous (par l'appareil de l'administrateur)
  { await A3.p.goto(URL + '#/tour'); await A3.p.getByTestId('machine-card').first().click(); await A3.p.getByTestId('add-deviation').click(); await A3.p.getByTestId('dev-categories').getByRole('button', { name: '5S' }).click();
    const opt = A3.p.getByTestId('dev-type-option').filter({ hasText: 'Fuite huile EXT-02' });
    ok('Écart écrit à la main : dans la liste des autres zones', await vis(opt, 20000)); await A3.p.screenshot({ path: path.join(OUT, '22-liste-agent.png') });
    // l'administrateur le retire de la liste : il ne revient pas de l'historique
    await page.goto(URL + '#/parametres'); await page.locator('li', { hasText: '5S' }).filter({ hasText: 'écart(s) type' }).getByRole('button', { name: 'Modifier' }).click();
    const lignes = (await page.getByTestId('cat-types').inputValue()).split('\n'); ok('Paramètres : la liste contient les écarts de l’historique', lignes.includes('Fuite huile EXT-02') && lignes.includes('Sol sale – huile au sol'), String(lignes.length));
    await page.getByTestId('cat-types').fill(lignes.filter((l) => l !== 'Fuite huile EXT-02').join('\n')); await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click();
    ok('Écart retiré de la liste par l’administrateur', await opt.waitFor({ state: 'detached', timeout: 15000 }).then(() => true).catch(() => false)); await page.waitForTimeout(2500); ok('… et il ne revient pas', (await opt.count()) === 0);
    // texte écrit sans appuyer sur « Ajouter »
    await A3.p.getByTestId('dev-type-search').fill('Rouleau  usé'); await A3.p.getByTestId('dev-severity').getByRole('button', { name: '50 %' }).click(); ok('Texte écrit gardé sans « Ajouter »', (await A3.p.getByTestId('dev-type').textContent()) === 'Rouleau usé' && !(await A3.p.getByTestId('dev-type-panel').count()));
    await A3.p.getByRole('button', { name: 'Fermer' }).last().click(); await A3.p.getByRole('button', { name: 'Fermer' }).last().click(); }
  ok('Agent : pas de gestion des comptes ni des machines', await (async () => { await A3.p.goto(URL + '#/parametres'); await A3.p.getByTestId('my-account').waitFor(); return (await A3.p.getByTestId('accounts').count()) === 0 && (await A3.p.getByTestId('open-import').count()) === 0; })());
  ok('Mon compte : zone affichée', (await A3.p.getByTestId('my-zones').textContent()) === 'Câblage');
  // Périmètre de l'administrateur : vue d'un agent
  await page.goto(URL + '#/tour/indicateurs');
  await page.getByTestId('dash-scope-select').selectOption({ label: 'Agent Trois (Câblage)' });
  ok('Administrateur : vue de l’agent Câblage (1 machine, 0 écart)', (await page.getByTestId('mi-row').count()) === 1 && (await page.getByTestId('kpi-total').textContent()) === '0');
  await page.getByTestId('dash-scope-select').selectOption({ label: 'Extrusion' });
  ok('Administrateur : vue de la zone Extrusion (4 machines)', (await page.getByTestId('mi-row').count()) === 4);
  await page.getByTestId('dash-scope-select').selectOption('');
  // Désactivation par l'administrateur
  await page.goto(URL + '#/parametres');
  await page.getByRole('button', { name: 'Modifier Agent Trois' }).click();
  await page.getByTestId('account-actif').uncheck();
  await page.getByTestId('account-save').click();
  ok('Compte désactivé : l’agent est bloqué aussitôt', await vis(A3.p.getByTestId('blocked-msg'), 15000));
  await A3.c.close();

  // Saisie hors ligne : envoyée au retour du réseau
  await A1.c.setOffline(true);
  await A1.p.goto(URL + '#/tour');
  await A1.p.getByTestId('machine-card').filter({ hasText: 'Extrudeuse 2' }).click();
  await A1.p.getByTestId('add-deviation').click();
  await A1.p.getByTestId('dev-categories').getByRole('button', { name: 'Sécurité' }).click();
  await pickType(A1.p, 'Écart saisi hors ligne');
  await A1.p.getByTestId('dev-save').click();
  await A1.p.waitForTimeout(500);
  ok('Hors ligne : écart enregistré sur le téléphone', await vis(A1.p.getByTestId('deviation-card').filter({ hasText: 'Écart saisi hors ligne' })));
  await A1.p.getByRole('button', { name: 'Fermer' }).last().click();
  ok('Hors ligne : envoi en attente signalé', Number(await A1.p.locator('[data-testid=sync-badge]').first().getAttribute('data-pending')) > 0);
  await A1.p.screenshot({ path: path.join(OUT, '21-agent-hors-ligne.png') });
  await A1.c.setOffline(false);
  await page.goto(URL + '#/tour/historique'); await page.getByTestId('period-monthpick').click(); await page.getByTestId('hist-search').fill('hors ligne');
  ok('Retour du réseau : l’administrateur reçoit l’écart', await waitCard(page, 'Écart saisi hors ligne', 30000));
  TOTAL++;
  // Déconnexion : copie locale effacée (après l'envoi des saisies en attente)
  ok('Retour du réseau : plus rien en attente sur le téléphone', await A1.p.waitForSelector('header [data-testid=sync-badge][data-pending="0"]', { state: 'attached', timeout: 30000 }).then(() => true).catch(() => false));
  await A1.p.goto(URL + '#/parametres');
  await A1.p.getByTestId('logout').click();
  ok('Déconnexion → écran de connexion', await vis(A1.p.getByTestId('login-id'), 10000));
  const left = await A1.p.evaluate(async () => { const r = indexedDB.open('gemba-walk-online'); await new Promise((res) => (r.onsuccess = res)); return new Promise((res) => { const q = r.result.transaction('deviations').objectStore('deviations').count(); q.onsuccess = () => res(q.result); }); });
  ok('Déconnexion : données effacées du téléphone', left === 0, `restants=${left}`);
  await A1.c.close();

  // --- Hors ligne (service worker)
  await page.goto(URL + '#/tour/indicateurs');
  await page.getByTestId('kpi-total').waitFor();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForTimeout(500);
  ok('Service worker actif', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('[data-testid=kpi-total]');
  ok('Fonctionne hors ligne après rechargement (compte gardé)', (await page.getByTestId('kpi-total').textContent()) === String(TOTAL), await page.getByTestId('kpi-total').textContent());
  ok('Indicateur hors ligne', await vis(page.locator('header').getByTitle('Hors ligne')));
  await shot('13-offline');
  await page.goto(URL + '#/tour'); await page.getByTestId('machine-card').first().waitFor();
  ok('Navigation hors ligne', (await page.getByTestId('machine-card').count()) === 7);
  await ctx.setOffline(false);

  // --- Manifest PWA
  const manifest = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); return l ? (await fetch(l.href)).json() : null; });
  ok('Manifest PWA (standalone, icônes 192/512/maskable)', manifest && manifest.display === 'standalone' && manifest.icons.length === 3 && manifest.lang === 'fr');

  // --- Thème sombre + bureau
  await page.goto(URL + '#/parametres');
  await page.getByTestId('theme').getByRole('button', { name: /Sombre/ }).click();
  await page.goto(URL + '#/tour'); await page.waitForTimeout(300); await shot('14-tour-dark');
  await page.goto(URL + '#/tour/indicateurs'); await page.waitForTimeout(300); await shot('15-dashboard-dark');
  const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  ok('Pas de défilement horizontal (mobile)', noHScroll);
  const desk = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const dp = await desk.newPage();
  await dp.goto(URL);
  ok('Nouveau navigateur : écran de connexion', await vis(dp.getByTestId('login-id'), 10000));
  await dp.screenshot({ path: path.join(OUT, '16-desktop-login.png') });
  await desk.close();

  ok('Nom de l’application', (await page.title()) === 'IMACAB Service 5S & Méthodes');
  ok('Aucune erreur JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} vérifications réussies`);
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
