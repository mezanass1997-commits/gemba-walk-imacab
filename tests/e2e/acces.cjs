/* Accès : l'administrateur ajoute à la main zones, machines et comptes dans l'application (sans la console Firebase) ;
   chaque agent voit seulement ses zones et leurs machines, dans toutes les pages et dans sa sauvegarde ;
   mot de passe oublié : l'administrateur en donne un nouveau, l'agent garde son compte et son historique.
   MODE=anciennes-regles : règles pas encore republiées → tout marche, le changement de mot de passe explique quoi faire. */
const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs');
const URL = process.argv[2]; const OLD = process.env.MODE === 'anciennes-regles';
const OUT = path.join(__dirname, 'output'); fs.mkdirSync(OUT, { recursive: true });
const results = [];
const vis = (loc, timeout = 6000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false);
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
const ignorable = (t) => /Could not reach Cloud Firestore|ERR_INTERNET_DISCONNECTED|net::ERR_|WebChannelConnection|Failed to load resource|@firebase\/firestore/.test(t);
const ok = (name, cond, extra = '') => { results.push(!!cond); console.log(`${cond ? '✔' : '✘'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (who) => {
    const c = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    const p = await c.newPage(); p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => errors.push(`${who}: ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !ignorable(m.text()) && errors.push(`${who}: ${m.text()}`));
    await p.goto(URL); return { c, p, shot: (n) => p.screenshot({ path: path.join(OUT, n + '.png') }) };
  };
  const login = async (who, id, pw) => { const o = await open(who); await o.p.getByTestId('login-id').fill(id); await o.p.getByTestId('login-pw').fill(pw); await o.p.getByTestId('login-submit').click(); await o.p.waitForSelector('[data-testid=sync-badge][data-loaded="1"]', { state: 'attached', timeout: 20000 }); return o; };
  const A = await open('admin'), a = A.p;
  await a.getByTestId('setup-name').fill('Chef Test'); await a.getByTestId('setup-id').fill('chef'); await a.getByTestId('setup-pw').fill('Gemba2026x'); await a.getByTestId('setup-pw2').fill('Gemba2026x'); await a.getByTestId('setup-submit').click();
  await a.waitForURL(/#\/configuration/, { timeout: 20000 });
  await a.getByTestId('setup-zone-input').fill('EXT'); await a.getByTestId('setup-zone-add').click(); await a.getByTestId('setup-next').click(); await a.getByText('Coller une liste de machines').click();
  await a.locator('textarea').fill('EXT-01 ; Extrudeuse 1 ; Extrudeuse'); await a.getByRole('button', { name: 'Importer la liste' }).click(); await a.getByTestId('setup-finish').click(); await a.waitForURL(/#\/tour/);

  // --- Tout à la main dans Paramètres : zone, machines, compte
  await a.goto(URL + '#/parametres');
  const zone = (n) => a.getByTestId('zone-row').filter({ has: a.getByRole('button', { name: `Renommer ${n}`, exact: true }) });
  await a.getByTestId('add-zone').click(); await a.getByTestId('zone-name').fill('ext'); await a.getByTestId('zone-save').click(); ok('Zone en double refusée', await vis(a.getByText('Cette zone existe déjà.')));
  await a.getByTestId('zone-name').fill('GAINAGE'); await a.getByTestId('zone-save').click();
  ok('Zone ajoutée : elle s’ouvre, prête pour ses machines', await vis(zone('GAINAGE').getByTestId('zone-add-machine')) && await vis(zone('GAINAGE').getByText('0 machine(s) · aucun agent')));
  await zone('GAINAGE').getByTestId('zone-add-machine').click();
  ok('Machine : la zone est déjà choisie', (await a.getByTestId('machine-zone').evaluate((s) => s.selectedOptions[0].textContent)) === 'GAINAGE');
  await a.getByTestId('machine-code').fill('GAI-01'); await a.getByTestId('machine-name').fill('Gaineuse 1'); await a.getByTestId('machine-save-new').click();
  ok('« Enreg. + nouvelle » : formulaire vide, même zone', await until(async () => (await a.getByTestId('machine-name').inputValue()) === '') && (await a.getByTestId('machine-zone').evaluate((s) => s.selectedOptions[0].textContent)) === 'GAINAGE');
  await a.getByTestId('machine-code').fill('gai-01'); await a.getByTestId('machine-name').fill('GAINEUSE 1'); await a.getByTestId('machine-save').click(); ok('Machine en double refusée', await vis(a.getByText('Cette machine existe déjà dans cette zone.')));
  await a.getByTestId('machine-code').fill('GAI-02'); await a.getByTestId('machine-name').fill('Gaineuse 2'); await a.getByTestId('machine-save').click();
  ok('Deux machines dans la zone', await until(async () => (await zone('GAINAGE').getByTestId('zone-machine').count()) === 2)); await zone('GAINAGE').scrollIntoViewIfNeeded(); await A.shot('a1-zone-ouverte');
  await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill('Agent Gainage'); await a.getByTestId('account-id').fill('a.gain'); await a.getByTestId('account-pw').fill('Machine77x');
  await a.getByTestId('account-zones').getByRole('button', { name: 'GAINAGE', exact: true }).click();
  ok('Compte : machines que l’agent verra', /2 machine\(s\) : Gaineuse 1, Gaineuse 2\./.test(await a.getByTestId('account-machines').textContent())); await a.getByTestId('account-machines').scrollIntoViewIfNeeded(); await A.shot('a2-compte');
  await a.getByTestId('account-save').click(); ok('Compte créé dans l’application', await vis(a.getByTestId('account-row').filter({ hasText: 'Agent Gainage' }).getByText('GAINAGE'), 15000));
  ok('Zone : agent affiché', await vis(zone('GAINAGE').getByText('vue par Agent Gainage')));
  const key = (n) => a.getByRole('button', { name: `Nouveau mot de passe pour ${n}` }).click();
  if (OLD) {
    await key('Agent Gainage'); ok('Anciennes règles : message avec les liens, rien n’est changé', await vis(a.getByTestId('reset-rules').getByRole('link', { name: 'firestore.rules' }), 15000) && !(await a.getByTestId('reset-save').count())); await A.shot('a5-regles');
    await a.getByRole('dialog').getByRole('button', { name: 'Fermer' }).last().click();
    const O = await login('gainage', 'a.gain', 'Machine77x'); await O.p.goto(URL + '#/tour'); ok('Anciennes règles : l’agent se connecte et travaille', await until(async () => (await O.p.getByTestId('machine-card').count()) === 2));
    await O.p.getByTestId('machine-card').first().click(); await O.p.getByTestId('mark-compliant').click(); await a.goto(URL + '#/tour'); ok('Anciennes règles : sa saisie arrive chez l’administrateur', await until(async () => /Conforme/i.test(await a.getByTestId('machine-card').filter({ hasText: 'Gaineuse 1' }).textContent()), 15000));
    ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 300)); await browser.close(); process.exit(results.every(Boolean) ? 0 : 1);
  }
  // compte avec une zone écrite directement dans le formulaire
  await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill('Agent Bobinage'); await a.getByTestId('account-id').fill('a.bob'); await a.getByTestId('account-pw').fill('Machine88x'); await a.getByTestId('account-new-zone').fill('BOBINAGE'); await a.getByTestId('account-save').click();
  ok('Compte avec nouvelle zone : zone créée et donnée à l’agent', await vis(zone('BOBINAGE').getByText('0 machine(s) · vue par Agent Bobinage'), 15000));

  // --- L'agent : seulement sa zone et ses machines, partout
  const G = await login('gainage', 'a.gain', 'Machine77x'), g = G.p, foreign = /Extrudeuse 1|EXT-01|\bEXT\b|BOBINAGE/;
  const cards = () => g.getByTestId('machine-card').count();
  for (const [r, wait] of [['/', 'home-jour'], ['/tour', 'machine-card'], ['/tour/indicateurs', 'kpi-total'], ['/tour/historique', 'section-tabs'], ['/tour/rapport', 'section-tabs'], ['/hebdo', 'machine-card'], ['/hebdo/indicateurs', 'kpi-total'], ['/hebdo/rapport', 'section-tabs'], ['/constats', 'constat-new'], ['/constats/indicateurs', 'section-tabs'], ['/constats/rapport', 'section-tabs'], ['/parametres', 'my-account']]) {
    await g.goto(URL + '#' + r); await g.getByTestId(wait).first().waitFor(); await g.waitForTimeout(250);
    const t = await g.evaluate(() => document.querySelector('#root').textContent + [...document.querySelectorAll('option')].map((o) => ' ' + o.textContent).join('')); ok(`Agent ${r} : aucune autre zone`, !foreign.test(t), (t.match(foreign) || [''])[0]);
    if (r === '/tour' || r === '/hebdo') ok(`Agent ${r} : ses 2 machines`, (await cards()) === 2);
    if (r === '/parametres') ok('Agent : ni comptes, ni zones, ni import', !(await g.getByTestId('accounts').count()) && !(await g.getByTestId('zones-admin').count()) && !(await g.getByTestId('open-import').count()) && !(await g.getByTestId('zone-add-machine').count()));
  }
  await g.goto(URL + '#/constats'); await g.getByTestId('constat-new').click(); await g.getByRole('dialog').locator('select').first().waitFor();
  const opts = await g.getByRole('dialog').locator('option').allTextContents(); ok('Agent : constat, liste de ses machines seulement', opts.some((o) => /Gaineuse 1/.test(o)) && !foreign.test(opts.join(' | '))); await g.goto(URL + '#/parametres');
  ok('Menu sans « Machines »', !(await g.locator('nav').getByText('Machines').count()) && !(await a.locator('nav').getByText('Machines').count()));
  await g.goto(URL + '#/machines'); ok('Agent : ancienne page Machines, retour au suivi', await until(async () => /#\/tour$/.test(g.url())));
  await g.goto(URL + '#/configuration'); ok('Agent : assistant de configuration fermé', await until(async () => !/configuration/.test(g.url())));
  const ext = await a.evaluate(() => new Promise((res) => { const q = indexedDB.open('gemba-walk-online'); q.onsuccess = () => { const r = q.result.transaction('machines').objectStore('machines').getAll(); r.onsuccess = () => res(r.result.find((m) => m.name === 'Extrudeuse 1').id); }; }));
  await g.goto(URL + '#/machines/' + ext); ok('Agent : adresse d’une machine d’une autre zone refusée', await vis(g.getByText('Machine introuvable')));
  await g.goto(URL + '#/parametres'); const [dl] = await Promise.all([g.waitForEvent('download'), g.getByTestId('backup-export').click()]);
  const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).data; ok('Agent : sauvegarde de sa zone seulement', b.zones.map((z) => z.name).join() === 'GAINAGE' && b.machines.map((m) => m.name).sort().join() === 'Gaineuse 1,Gaineuse 2');

  // --- Changements de l'administrateur : reçus sans recharger
  await g.goto(URL + '#/tour'); await g.getByTestId('machine-card').first().waitFor();
  await zone('GAINAGE').getByTestId('zone-add-machine').click(); await a.getByTestId('machine-name').fill('Gaineuse 3'); await a.getByTestId('machine-save').click(); ok('Nouvelle machine : l’agent connecté la voit aussitôt', await until(async () => (await cards()) === 3, 15000));
  await a.getByRole('button', { name: 'Supprimer Gaineuse 3', exact: true }).click(); await a.getByTestId('confirm-ok').click(); ok('Machine supprimée dans la zone, et chez l’agent', await until(async () => (await zone('GAINAGE').getByTestId('zone-machine').count()) === 2 && (await cards()) === 2, 15000));
  await a.getByRole('button', { name: 'Modifier Agent Gainage' }).click(); await a.getByTestId('account-zones').getByRole('button', { name: 'EXT', exact: true }).click(); await a.getByTestId('account-zones').getByRole('button', { name: 'GAINAGE', exact: true }).click(); await a.getByTestId('account-save').click();
  ok('Zone changée : l’agent ne voit plus que la nouvelle', await until(async () => (await cards()) === 1 && /Extrudeuse 1/.test(await g.getByTestId('machine-card').first().textContent()), 15000));

  // --- Mot de passe oublié : nouveau mot de passe, même compte, même historique
  const addDev = async (p, title) => { await p.goto(URL + '#/tour'); await p.getByTestId('machine-card').first().click(); await p.getByTestId('add-deviation').click(); await p.getByTestId('dev-categories').getByRole('button', { name: '5S' }).click(); await p.getByTestId('dev-type-search').fill(title); await p.getByTestId('dev-type-add').click(); await p.getByTestId('dev-save').click(); await p.getByTestId('deviation-card').filter({ hasText: title }).waitFor(); await until(async () => (await p.getByTestId('sync-badge').first().getAttribute('data-pending')) === '0'); };
  const devOf = (title) => a.evaluate((t) => new Promise((res) => { const q = indexedDB.open('gemba-walk-online'); q.onsuccess = () => { const r = q.result.transaction('deviations').objectStore('deviations').getAll(); r.onsuccess = () => { res(r.result.find((d) => d.title === t) ?? null); q.result.close(); }; }; }), title);
  const signIn = async (p, pw) => { await p.getByTestId('login-id').fill('a.gain'); await p.getByTestId('login-pw').fill(pw); await p.getByTestId('login-submit').click(); };
  const inApp = (p) => p.waitForSelector('[data-testid=sync-badge][data-loaded="1"]', { state: 'attached', timeout: 20000 }).then(() => true).catch(() => false);
  await g.waitForTimeout(1000); await g.reload(); ok('Rouvrir l’application sans rien de nouveau : chargement terminé (agent)', await inApp(g)); await a.reload(); ok('… et pour l’administrateur', await inApp(a));
  await addDev(g, 'Fuite avant'); ok('Écart de l’agent reçu', await until(async () => !!(await devOf('Fuite avant'))));
  await a.goto(URL + '#/parametres'); const rows = await a.getByTestId('account-row').count();
  await key('Agent Gainage'); await a.getByTestId('reset-pw').fill('court1'); await a.getByTestId('reset-save').click(); ok('Nouveau mot de passe trop court refusé', await vis(a.getByText('au moins 8 caractères'))); await A.shot('a5-cle');
  await a.getByTestId('reset-pw').fill('Nouveau99k'); await a.getByTestId('reset-save').click(); ok('Mot de passe changé par l’administrateur', await vis(a.getByTestId('reset-done').getByText('a.gain'), 20000)); await A.shot('a6-change');
  await a.getByRole('dialog').getByRole('button', { name: 'Fermer' }).last().click(); ok('Même nombre de comptes, mêmes zones', (await a.getByTestId('account-row').count()) === rows && await vis(a.getByTestId('account-row').filter({ hasText: 'Agent Gainage' }).filter({ hasText: 'a.gain' }).getByText('EXT', { exact: true })));
  ok('Téléphone encore connecté : prévenu', /mot de passe a été changé/.test(await g.getByTestId('blocked-msg').textContent({ timeout: 15000 })));
  await g.getByRole('button', { name: 'Se déconnecter' }).click(); await signIn(g, 'Machine77x'); ok('Ancien mot de passe refusé', await vis(g.getByText('Identifiant ou mot de passe incorrect.'), 15000));
  await signIn(g, 'Nouveau99k'); ok('Même identifiant, nouveau mot de passe : connecté', await inApp(g));
  await g.goto(URL + '#/tour/historique'); const card = g.getByTestId('deviation-card').filter({ hasText: 'Fuite avant' }); ok('Son historique est là', await vis(card, 15000));
  await card.first().click(); ok('Il peut encore modifier et supprimer son ancien écart', await vis(g.getByTestId('dev-edit')) && await vis(g.getByTestId('dev-delete'))); await g.getByTestId('dev-edit').click(); await g.getByTestId('dev-description').fill('Joint à changer'); await g.getByTestId('dev-save').click();
  ok('Modification acceptée par le serveur', await until(async () => (await devOf('Fuite avant')).description === 'Joint à changer', 15000));
  await addDev(g, 'Fuite après'); ok('Nouvel écart : même auteur que l’ancien', await until(async () => { const x = await devOf('Fuite après'), y = await devOf('Fuite avant'); return !!x && x.createdBy === y.createdBy; }, 15000));
  // l'agent choisit le sien, puis l'oublie de nouveau
  await g.goto(URL + '#/parametres'); await g.getByRole('button', { name: 'Mot de passe', exact: true }).click(); await g.getByLabel('Mot de passe actuel').fill('Nouveau99k'); await g.getByLabel('Nouveau mot de passe').fill('Prefere55z'); await g.getByLabel('Confirmer').fill('Prefere55z'); await g.getByRole('dialog').getByRole('button', { name: 'Enregistrer' }).click(); await g.getByRole('dialog').waitFor({ state: 'detached' });
  const G2 = await open('gainage-2'); await signIn(G2.p, 'Prefere55z'); ok('Mot de passe choisi par l’agent : marche sur un autre téléphone', await inApp(G2.p));
  await key('Agent Gainage'); await a.getByTestId('reset-pw').fill('Encore33w'); await a.getByTestId('reset-save').click(); await a.getByTestId('reset-done').waitFor(); await a.getByRole('dialog').getByRole('button', { name: 'Fermer' }).last().click();
  await G2.p.getByRole('button', { name: 'Se déconnecter' }).click(); await signIn(G2.p, 'Encore33w'); await inApp(G2.p); await G2.p.goto(URL + '#/tour/historique'); ok('Deuxième changement : connecté, historique complet', await vis(G2.p.getByTestId('deviation-card').filter({ hasText: 'Fuite avant' }), 15000) && await vis(G2.p.getByTestId('deviation-card').filter({ hasText: 'Fuite après' })));
  await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill('Autre'); await a.getByTestId('account-id').fill('A.Gain'); await a.getByTestId('account-pw').fill('Machine77x'); await a.getByTestId('account-zones').getByRole('button', { name: 'EXT', exact: true }).click(); await a.getByTestId('account-save').click();
  ok('Identifiant déjà pris : refusé', await vis(a.getByText('Cet identifiant est déjà utilisé par un autre compte.'), 15000)); await a.getByRole('button', { name: 'Annuler' }).last().click();

  ok('Pas de défilement de côté', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const W = await A.c.newPage(); await W.setViewportSize({ width: 1366, height: 900 }); await W.goto(URL + '#/parametres'); await W.getByTestId('zone-row').filter({ hasText: 'GAINAGE' }).getByRole('button').first().click(); await W.getByTestId('zones-admin').scrollIntoViewIfNeeded(); await W.waitForTimeout(400); await W.screenshot({ path: path.join(OUT, 'a4-bureau.png'), fullPage: true });
  // --- Application Android : proposée seulement si celle du téléphone est plus ancienne que l'APK du site
  for (const [v, due] of [[1, true], [999999, false]]) {
    const P = await A.c.newPage(); await P.addInitScript((n) => { window.GembaAndroid = { version: () => n, versionName: () => 'test ' + n }; }, v); await P.goto(URL); await P.getByTestId('home-jour').waitFor(); await P.waitForTimeout(800);
    const n = await P.getByTestId('android-update').count(); ok(`Android version ${v} : ${due ? 'nouvelle application proposée' : 'rien à installer'}`, n === (due ? 1 : 0)); if (due) { await P.screenshot({ path: path.join(OUT, 'a7-android.png') }); const h = await P.getByTestId('android-update').getByRole('link').getAttribute('href'); ok('Le lien ouvre bien l’APK', (await (await A.c.request.get(new globalThis.URL(h, URL).href)).body()).subarray(0, 2).toString() === 'PK'); } await P.close();
  }
  ok('Dans un navigateur : pas de proposition Android', !(await a.getByTestId('android-update').count()));
  ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 400));
  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications réussies`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
