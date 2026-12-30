/* Page « Constat anomalie déchet » de bout en bout : administrateur, agents 5S de deux zones et service déchet.
   MODE=anciennes-regles : règles Firestore pas encore republiées → la page prévient, le reste de l'application marche. */
const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs');
const JSZip = require(path.join(__dirname, '../../node_modules/jszip')); const ExcelJS = require(path.join(__dirname, '../../node_modules/exceljs'));
const URL = process.argv[2]; const OLD = process.env.MODE === 'anciennes-regles';
const OUT = path.join(__dirname, 'output'); fs.mkdirSync(OUT, { recursive: true });
const IMG = (n) => path.join(__dirname, '../../public', n);
const results = [];
const vis = (loc, timeout = 6000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false);
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const ignorable = (t) => /Could not reach Cloud Firestore|ERR_INTERNET_DISCONNECTED|net::ERR_|WebChannelConnection|Failed to load resource|@firebase\/firestore/.test(t);
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? '✔' : '✘'} ${name}${extra ? ' — ' + extra : ''}`); };
const fin = async (browser) => { await browser.close(); console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications réussies`); process.exit(results.every(Boolean) ? 0 : 1); };

(async () => {
  const browser = await chromium.launch(); const errors = [];
  const open = async (who) => {
    const c = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    const p = await c.newPage(); p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !ignorable(m.text()) && errors.push(`${who}: ${m.text()}`));
    await p.goto(URL); return { c, p, shot: (n, full) => p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full }) };
  };
  const login = async (who, id, pw) => { const o = await open(who); await o.p.getByTestId('login-id').fill(id); await o.p.getByTestId('login-pw').fill(pw); await o.p.getByTestId('login-submit').click(); await o.p.waitForSelector('[data-testid=sync-badge][data-loaded="1"]', { state: 'attached', timeout: 20000 }); return o; };
  const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const text = (p, id) => p.getByTestId(id).first().textContent();
  const A = await open('admin'), a = A.p;
  await a.getByTestId('setup-name').fill('Chef Test'); await a.getByTestId('setup-id').fill('chef'); await a.getByTestId('setup-pw').fill('Gemba2026x'); await a.getByTestId('setup-pw2').fill('Gemba2026x'); await a.getByTestId('setup-submit').click();
  await a.waitForURL(/#\/configuration/, { timeout: 20000 }); await a.getByTestId('setup-zone-input').fill('EXT'); await a.getByTestId('setup-zone-add').click(); await a.getByTestId('setup-next').click(); await a.getByText('Coller une liste de machines').click();
  await a.locator('textarea').fill('GAI-03 ; Gaineuse 3 ; Gaineuse\nGAI-02 ; Gaineuse 2 ; Gaineuse'); await a.getByRole('button', { name: 'Importer la liste' }).click(); await a.getByTestId('setup-finish').click(); await a.waitForURL(/#\/tour/);
  await a.goto(URL + '#/parametres'); await a.getByTestId('add-zone').click(); await a.getByTestId('zone-name').fill('SLC'); await a.getByTestId('zone-save').click(); await a.getByTestId('zone-add-machine').click(); await a.getByTestId('machine-name').fill('Armeuse 1'); await a.getByTestId('machine-save').click();
  const account = async (name, id, pw, role, zone) => {
    await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill(name); await a.getByTestId('account-id').fill(id); await a.getByTestId('account-pw').fill(pw);
    if (role) await a.getByTestId('account-role').getByRole('button', { name: role }).click(); if (zone) await a.getByTestId('account-zones').getByRole('button', { name: zone, exact: true }).click(); await a.getByTestId('account-save').click();
  };
  await account('Agent Ext', 'a.ext', 'Machine77x', '', 'EXT'); await a.getByTestId('account-row').filter({ hasText: 'Agent Ext' }).waitFor();

  if (OLD) {
    await a.goto(URL + '#/constats'); ok('Anciennes règles : message avec les liens', await vis(a.getByTestId('constat-rules-notice').getByRole('link', { name: 'firestore.rules' }), 15000)); ok('Anciennes règles : saisie bloquée (rien ne serait perdu)', await a.getByTestId('recl-new').isDisabled());
    await a.goto(URL + '#/parametres'); await account('Service Déchet', 's.dechet', 'Benne2026y', 'Service déchet'); ok('Anciennes règles : compte service déchet, explication', await vis(a.getByTestId('account-rules').getByRole('link', { name: 'firestore.rules' })) && await vis(a.getByTestId('account-save'))); await A.shot('c0-regles'); await a.getByRole('button', { name: 'Annuler' }).last().click();
    const O = await login('ext', 'a.ext', 'Machine77x'); await O.p.goto(URL + '#/tour'); await O.p.getByTestId('machine-card').filter({ hasText: 'Gaineuse 3' }).click(); await O.p.getByTestId('mark-compliant').click();
    await a.goto(URL + '#/tour'); ok('Anciennes règles : le suivi journalier marche', await until(async () => /Conforme/i.test(await a.getByTestId('machine-card').filter({ hasText: 'Gaineuse 3' }).textContent()))); ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 300)); return fin(browser);
  }

  // --- Compte du service déchet
  await account('Service Déchet', 's.dechet', 'Benne2026y', 'Service déchet'); ok('Compte service déchet créé, sans zone à choisir', await vis(a.getByTestId('account-row').filter({ hasText: 'Service Déchet' }).getByText('toutes les zones, constats déchet seulement'), 15000));
  await account('Agent Slc', 'a.slc', 'Machine88x', '', 'SLC'); await a.getByTestId('account-row').filter({ hasText: 'Agent Slc' }).waitFor();

  // --- L'agent 5S réclame au service déchet
  const E = await login('ext', 'a.ext', 'Machine77x'), e = E.p; await e.goto(URL + '#/constats');
  ok('Page et ses quatre onglets', await vis(e.getByRole('heading', { name: 'Constat anomalie déchet' })) && (await e.getByTestId('section-tabs').getByRole('link').allTextContents()).join('|') === 'Saisie|Indicateurs|Historique|Rapport');
  ok('Deux parties : production et service déchet', /Partie Production.*réclame au service déchet/.test(await text(e, 'partie-vers_dechet')) && /Partie Service déchet.*réclame à la production/.test(await text(e, 'partie-vers_prod')));
  ok('Menu du bas : « Constat » compris, sans débordement', (await e.locator('nav.fixed a').count()) === 4 && await noOverflow(e));
  await e.getByTestId('partie-vers_prod').click(); ok('L’agent ne saisit pas dans la partie du service déchet', !(await e.getByTestId('recl-new').count()) && await vis(e.getByText('Le service déchet saisit ici'))); await e.getByTestId('partie-vers_dechet').click();
  await e.getByTestId('recl-new').click(); const opts = await e.getByTestId('recl-lieu').locator('option').allTextContents(); ok('Machines de sa zone et « Zone déchets »', opts.join('|') === '— Choisir —|GAI-02 – Gaineuse 2|GAI-03 – Gaineuse 3|Zone déchets (EXT)', opts.join('|'));
  ok('24 anomalies du classeur', (await e.getByTestId('recl-anomalie').locator('optgroup option').count()) === 23 && (await e.getByTestId('recl-anomalie').locator('option', { hasText: 'Autre (à décrire)' }).count()) === 1);
  await e.getByTestId('recl-save').click(); ok('Machine obligatoire', await vis(e.getByText('Choisissez la machine ou la zone déchets.'))); await e.getByTestId('recl-lieu').selectOption({ label: 'GAI-03 – Gaineuse 3' });
  await e.getByTestId('recl-anomalie').selectOption('Autre'); await e.getByTestId('recl-save').click(); ok('« Autre » : description demandée', await vis(e.getByText('décrivez ce que vous avez constaté')));
  await e.getByTestId('recl-anomalie').selectOption('Benne non vidée'); ok('L’anomalie remplit l’action et le service', (await e.getByTestId('recl-action').inputValue()) === 'Vider la benne chaque jour.' && (await e.getByTestId('recl-service').inputValue()) === 'Valorisation déchets' && await vis(e.getByText('Impact attendu : Pas de débordement')));
  await e.getByTestId('recl-benne').fill('BT-GAINEUSE 3-N1'); await e.getByTestId('recl-desc').fill('Benne pleine depuis deux jours, la purge déborde sur l’allée piétonne.\nمملوءة منذ يومين');
  await e.getByTestId('recl-new-photo-gallery').setInputFiles([IMG('icone-512.png'), IMG('logo-5s-methodes.png')]); ok('Deux photos avant', await until(async () => (await e.getByTestId('recl-new-photos').locator('img').count()) === 2)); await E.shot('c1-formulaire');
  ok('Signalé par : nom du compte', (await e.getByTestId('recl-signale').inputValue()) === 'Agent Ext'); await e.getByTestId('recl-save').click(); await e.waitForURL(/#\/constats\/[^/]+$/);
  const ref = await text(e, 'recl-ref'); ok('N° de la zone', ref === 'R-EXT-001', ref); ok('Constat en cours', (await text(e, 'situation')) === 'En cours'); await E.shot('c2-detail', true);

  // --- Fiche PDF
  const pdfOf = async (p, name) => { const [d] = await Promise.all([p.waitForEvent('download'), p.getByTestId('recl-pdf').click()]); const f = path.join(OUT, name); await d.saveAs(f); return { nom: d.suggestedFilename(), buf: fs.readFileSync(f) }; };
  const f1 = await pdfOf(e, 'constat-avant.pdf'); ok('Constat téléchargé : PDF, 2 exemplaires', f1.nom === `Constat_anomalie_dechet_${ref}.pdf` && f1.buf.subarray(0, 5).toString() === '%PDF-' && f1.buf.toString('latin1').includes('/Count 2') && f1.buf.length > 100000, `${f1.nom} ${Math.round(f1.buf.length / 1024)} Ko`);

  // --- Le service déchet : seulement les constats, dans toutes les zones
  const D = await login('dechet', 's.dechet', 'Benne2026y'), d = D.p; await d.waitForURL(/#\/constats$/);
  ok('Service déchet : menu réduit', (await d.locator('nav.fixed a').allTextContents()).join('|') === 'Constat|Paramètres'); await d.goto(URL + '#/tour'); ok('Service déchet : suivi journalier fermé', await until(async () => /#\/constats$/.test(d.url())));
  await d.goto(URL + '#/parametres'); await d.getByTestId('my-account').waitFor(); ok('Service déchet : ni comptes, ni zones', !(await d.getByTestId('accounts').count()) && !(await d.getByTestId('zones-admin').count())); await d.goto(URL + '#/constats');
  const card = (p, t) => p.getByTestId('recl-card').filter({ hasText: t }); ok('Il reçoit la réclamation de l’agent', await vis(card(d, ref), 15000) && (await text(d, 'kpi-a-traiter')) === '1'); await D.shot('c3-dechet');
  ok('Il ne crée pas dans la partie Production', !(await d.getByTestId('recl-new').count())); await card(d, ref).click(); ok('Il voit les photos, ne modifie pas la réclamation', await until(async () => (await d.getByTestId('photos-avant').locator('img').count()) === 2) && !(await d.getByTestId('recl-edit').count()) && !(await d.getByTestId('recl-delete').count()));
  await d.getByTestId('trait-open').click(); ok('Statut : En cours ou Traité seulement', (await d.getByTestId('trait-statut').getByRole('button').allTextContents()).join('|') === 'En cours|Traité'); await d.getByTestId('trait-action').fill('Benne vidée et remise à sa place, sol nettoyé.'); await d.getByTestId('trait-photo-gallery').setInputFiles([IMG('icone-192.png')]); await d.getByTestId('trait-new-photos').locator('img').first().waitFor(); ok('Traité par : service et nom', (await d.getByTestId('trait-par').inputValue()) === 'Valorisation déchets (Service Déchet)'); await D.shot('c4-traitement'); await d.getByTestId('trait-save').click();
  ok('Constat traité', await until(async () => (await text(d, 'situation')) === 'Traité')); ok('L’agent le voit traité, avec la photo après', await until(async () => (await text(e, 'situation')) === 'Traité' && (await e.getByTestId('photos-apres').locator('img').count()) === 1)); ok('L’agent ne modifie plus sa réclamation', !(await e.getByTestId('recl-edit').count()));
  await e.getByTestId('recl-signe').check(); ok('Fiche signée : vue par le service déchet', await until(async () => d.getByTestId('recl-signe').isChecked())); await pdfOf(e, 'constat-apres.pdf'); await E.shot('c5-traite', true);

  // --- Le service déchet réclame à la production, dans une autre zone
  await d.goto(URL + '#/constats'); ok('Traité : retiré des constats à traiter', await vis(d.getByText('Aucun constat à traiter'))); await d.getByTestId('partie-vers_prod').click(); await d.getByTestId('recl-new').click();
  await d.getByTestId('recl-lieu').selectOption({ label: 'Zone déchets (SLC)' }); await d.getByTestId('recl-anomalie').selectOption('Déchets non coupés'); ok('Réclamation à la production', (await d.getByTestId('recl-service').inputValue()) === 'Production');
  const hier = await d.evaluate(() => { const x = new Date(Date.now() - 864e5 * 3); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }); await d.getByTestId('recl-date').fill(hier); await d.getByTestId('recl-delai').fill(hier); await d.getByTestId('recl-save').click(); await d.waitForURL(/#\/constats\/[^/]+$/);
  ok('N° de la zone SLC, en retard', (await text(d, 'recl-ref')) === 'R-SLC-001' && (await text(d, 'situation')) === 'En retard'); await pdfOf(d, 'constat-prod.pdf');
  const L = await login('slc', 'a.slc', 'Machine88x'), l = L.p; await l.goto(URL + '#/constats'); ok('Agent SLC : ne voit pas EXT', await until(async () => (await text(l, 'partie-vers_prod')).includes('1')) && !(await card(l, 'R-EXT').count())); await l.getByTestId('partie-vers_prod').click(); ok('Agent SLC : reçoit la réclamation du service déchet', await vis(card(l, 'R-SLC-001')) && (await text(l, 'kpi-retard')) === '1');
  await card(l, 'R-SLC-001').click(); await l.getByTestId('trait-open').click(); await l.getByTestId('trait-statut').getByRole('button', { name: 'En cours' }).click(); await l.getByTestId('trait-save').click(); ok('Mis « En cours » mais délai dépassé : toujours en retard', await until(async () => (await l.getByTestId('trait-view').count()) === 1) && (await text(l, 'situation')) === 'En retard');
  await e.goto(URL + '#/constats/historique'); ok('Agent EXT : historique de sa zone seulement', await vis(card(e, 'R-EXT-001')) && !(await card(e, 'R-SLC').count()));

  // --- Administrateur : les deux parties, indicateurs, historique, rapports, liste des anomalies
  await a.goto(URL + '#/'); ok('Accueil : constats de la semaine', await until(async () => (await text(a, 'home-constats-traites')) === '1' && (await text(a, 'home-constats-open')) === '1' && (await text(a, 'home-constats-late')) === '1')); await a.getByTestId('home-constats').scrollIntoViewIfNeeded(); await A.shot('c6-accueil');
  await a.goto(URL + '#/constats/indicateurs'); await a.getByTestId('period-all').click(); ok('Indicateurs : reçues, à traiter, traitées, retard, taux', await until(async () => (await Promise.all(['ri-recues', 'ri-a-traiter', 'ri-traitees', 'ri-retard', 'ri-taux'].map((x) => text(a, x)))).join('|') === '2|1|1|1|50 %')); ok('Indicateurs : pas de défilement de côté', await noOverflow(a)); await A.shot('c7-indicateurs', true);
  await a.getByTestId('partie-vers_prod').click(); ok('Indicateurs d’une partie', (await text(a, 'ri-recues')) === '1' && (await text(a, 'ri-traitees')) === '0'); await a.getByTestId('partie-tout').click();
  await a.goto(URL + '#/constats/historique'); ok('Historique : tout', await until(async () => (await a.getByTestId('recl-card').count()) === 2)); await a.getByTestId('recl-etats').getByRole('button', { name: 'En retard' }).click(); ok('Historique : en retard', (await a.getByTestId('recl-card').count()) === 1); await a.getByTestId('recl-etats').getByRole('button', { name: 'Tous' }).click(); await a.getByTestId('recl-search').fill('gaineuse 3-n1'); ok('Recherche par benne', (await a.getByTestId('recl-card').count()) === 1);
  await a.goto(URL + '#/constats/rapport'); await a.getByTestId('export-scope').getByRole('button', { name: 'Tout' }).click(); await a.getByTestId('export-format').getByRole('button', { name: 'Excel' }).click();
  const dl = async () => { const [x] = await Promise.all([a.waitForEvent('download', { timeout: 60000 }), a.getByTestId('export-excel').or(a.getByTestId('export-ppt')).first().click()]); const f = path.join(OUT, x.suggestedFilename()); await x.saveAs(f); return { nom: x.suggestedFilename(), f }; };
  const x = await dl(); { const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(x.f); const w = wb.getWorksheet('Réclamations'); ok('Rapport Excel : 2 lignes, 2 photos, logo, graphiques', /^IMACAB_Constat_anomalie_dechet_\d{4}-\d{2}-\d{2}\.xlsx$/.test(x.nom) && w.getCell('A6').value === 'R-EXT-001' && w.getCell('A7').value === 'R-SLC-001' && w.getImages().length === 3 && wb.getWorksheet('Indicateurs').getImages().length === 4, `${w.getImages().length} ${wb.getWorksheet('Indicateurs').getImages().length}`); }
  await a.getByTestId('export-format').getByRole('button', { name: 'PowerPoint' }).click(); const pp = await dl(); { const z = await JSZip.loadAsync(fs.readFileSync(pp.f)); const t = (await Promise.all(Object.keys(z.files).filter((n) => /slides\/slide\d+\.xml$/.test(n)).map((n) => z.file(n).async('string')))).join(' ').replace(/<[^>]+>/g, ' '); ok('Rapport PowerPoint', /\.pptx$/.test(pp.nom) && t.includes('Rapport Constat anomalie déchet') && t.includes('R-SLC-001') && t.includes('Benne vidée et remise')); }
  await a.goto(URL + '#/parametres'); await a.getByTestId('anomalie-new').click(); await a.getByTestId('anomalie-nom').fill('benne non VIDÉE'); await a.getByTestId('anomalie-save').click(); ok('Anomalie en double refusée', await vis(a.getByText('Cette anomalie existe déjà.'))); await a.getByTestId('anomalie-nom').fill('Benne sur l’allée'); await a.getByTestId('anomalie-action').fill('Dégager l’allée.'); await a.getByTestId('anomalie-save').click();
  await e.goto(URL + '#/constats'); await e.getByTestId('recl-new').click(); ok('Anomalie ajoutée par l’administrateur : proposée à l’agent', await until(async () => (await e.getByTestId('recl-anomalie').locator('option', { hasText: 'Benne sur l’allée' }).count()) === 1 && (await e.getByTestId('recl-anomalie').locator('optgroup option').count()) === 24));
  await e.getByTestId('recl-lieu').selectOption({ label: 'GAI-02 – Gaineuse 2' }); await e.getByTestId('recl-anomalie').selectOption('Benne sur l’allée'); await e.getByTestId('recl-save').click(); await e.waitForURL(/#\/constats\/[^/]+$/); ok('N° suivant', (await text(e, 'recl-ref')) === 'R-EXT-002');
  await e.getByTestId('recl-edit').click(); await e.getByTestId('recl-benne').fill('BT-GAINEUSE 2-N1'); await e.getByTestId('recl-save').click(); ok('Modification par l’auteur, reçue par l’administrateur', await vis(e.getByText('BT-GAINEUSE 2-N1')) && (await a.goto(URL + '#/constats'), await vis(card(a, 'BT-GAINEUSE 2-N1'), 15000)));
  await e.getByTestId('recl-delete').click(); await e.getByTestId('confirm-ok').click(); ok('Suppression par l’auteur, partout', await until(async () => (await card(a, 'R-EXT-002').count()) === 0));

  // --- Hors ligne
  await E.c.setOffline(true); await e.goto(URL + '#/constats'); await e.getByTestId('recl-new').click(); await e.getByTestId('recl-lieu').selectOption({ label: 'Zone déchets (EXT)' }); await e.getByTestId('recl-anomalie').selectOption('Déchets non évacués'); await e.getByTestId('recl-save').click(); await e.waitForURL(/#\/constats\/[^/]+$/); const f3 = await pdfOf(e, 'constat-horsligne.pdf'); ok('Hors ligne : constat saisi et PDF téléchargé', f3.buf.subarray(0, 5).toString() === '%PDF-');
  await E.c.setOffline(false); ok('Retour du réseau : reçu par l’administrateur', await vis(card(a, 'Déchets non évacués'), 30000));
  const W = await A.c.newPage(); await W.setViewportSize({ width: 1366, height: 860 }); await W.goto(URL + '#/constats'); ok('Bureau : menu « Constat anomalie déchet »', await vis(W.locator('aside').getByText('Constat anomalie déchet'))); await W.waitForTimeout(500); await W.screenshot({ path: path.join(OUT, 'c8-bureau.png') });
  // légende du graphique : reste dans son cadre, même avec le type au nom le plus long
  await a.goto(URL + '#/constats'); await a.getByTestId('recl-new').click(); await a.getByTestId('recl-lieu').selectOption({ label: 'GAI-02 – Gaineuse 2' }); await a.getByTestId('recl-anomalie').selectOption('Benne manquante'); await a.getByTestId('recl-save').click(); await a.waitForURL(/#\/constats\/[^/]+$/);
  for (const w of [1366, 1440, 1024]) { await W.setViewportSize({ width: w, height: 860 }); await W.goto(URL + '#/constats/indicateurs'); await W.getByTestId('category-legend').getByText('Bennes et bacs à fournir ou réparer').waitFor(); ok(`Bureau ${w} px : noms et pourcentages dans leur cadre`, await W.evaluate(() => { const l = document.querySelector('[data-testid=category-legend]'), c = l.closest('section').getBoundingClientRect(); return [...l.querySelectorAll('span')].every((s) => s.getBoundingClientRect().right <= c.right && s.getBoundingClientRect().width > 0) && document.documentElement.scrollWidth <= innerWidth; })); }
  await W.setViewportSize({ width: 1440, height: 900 }); await W.waitForTimeout(400); await W.getByTestId('category-legend').scrollIntoViewIfNeeded(); await W.screenshot({ path: path.join(OUT, 'c9-legende.png') });
  ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 400));
  await fin(browser);
})().catch((e) => { console.error(e); process.exit(2); });
