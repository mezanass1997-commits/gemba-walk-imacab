/* Accès : l'administrateur ajoute à la main zones, machines et comptes dans l'application (sans la console Firebase) ;
   chaque agent voit seulement ses zones et leurs machines, dans toutes les pages et dans sa sauvegarde. */
const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs');
const URL = process.argv[2];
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
  // compte avec une zone écrite directement dans le formulaire
  await a.getByTestId('account-new').click(); await a.getByTestId('account-name').fill('Agent Bobinage'); await a.getByTestId('account-id').fill('a.bob'); await a.getByTestId('account-pw').fill('Machine88x'); await a.getByTestId('account-new-zone').fill('BOBINAGE'); await a.getByTestId('account-save').click();
  ok('Compte avec nouvelle zone : zone créée et donnée à l’agent', await vis(zone('BOBINAGE').getByText('0 machine(s) · vue par Agent Bobinage'), 15000));

  // --- L'agent : seulement sa zone et ses machines, partout
  const G = await login('gainage', 'a.gain', 'Machine77x'), g = G.p, foreign = /Extrudeuse 1|EXT-01|\bEXT\b|BOBINAGE/;
  const cards = () => g.getByTestId('machine-card').count();
  for (const [r, wait] of [['/', 'home-jour'], ['/tour', 'machine-card'], ['/tour/indicateurs', 'kpi-total'], ['/tour/historique', 'section-tabs'], ['/tour/rapport', 'section-tabs'], ['/hebdo', 'machine-card'], ['/hebdo/indicateurs', 'kpi-total'], ['/hebdo/rapport', 'section-tabs'], ['/constats', 'constat-new'], ['/constats/indicateurs', 'section-tabs'], ['/constats/rapport', 'section-tabs'], ['/machines', 'machine-list'], ['/parametres', 'my-account']]) {
    await g.goto(URL + '#' + r); await g.getByTestId(wait).first().waitFor(); await g.waitForTimeout(250);
    const t = await g.evaluate(() => document.querySelector('#root').textContent + [...document.querySelectorAll('option')].map((o) => ' ' + o.textContent).join('')); ok(`Agent ${r} : aucune autre zone`, !foreign.test(t), (t.match(foreign) || [''])[0]);
    if (r === '/tour' || r === '/hebdo') ok(`Agent ${r} : ses 2 machines`, (await cards()) === 2);
    if (r === '/machines') { ok('Agent : ni ajout ni modification de machine', !(await g.getByTestId('add-machine').count()) && !(await g.getByRole('button', { name: 'Modifier' }).count()) && !(await g.getByRole('button', { name: 'Ajout rapide' }).count())); await G.shot('a3-agent-machines'); }
    if (r === '/parametres') ok('Agent : ni comptes, ni zones, ni import', !(await g.getByTestId('accounts').count()) && !(await g.getByTestId('zones-admin').count()) && !(await g.getByTestId('open-import').count()));
  }
  await g.goto(URL + '#/constats'); await g.getByTestId('constat-new').click(); await g.getByRole('dialog').locator('select').first().waitFor();
  const opts = await g.getByRole('dialog').locator('option').allTextContents(); ok('Agent : constat, liste de ses machines seulement', opts.some((o) => /Gaineuse 1/.test(o)) && !foreign.test(opts.join(' | '))); await g.goto(URL + '#/parametres');
  await g.goto(URL + '#/configuration'); ok('Agent : assistant de configuration fermé', await until(async () => !/configuration/.test(g.url())));
  const ext = await a.evaluate(() => new Promise((res) => { const q = indexedDB.open('gemba-walk-online'); q.onsuccess = () => { const r = q.result.transaction('machines').objectStore('machines').getAll(); r.onsuccess = () => res(r.result.find((m) => m.name === 'Extrudeuse 1').id); }; }));
  await g.goto(URL + '#/machines/' + ext); ok('Agent : adresse d’une machine d’une autre zone refusée', await vis(g.getByText('Machine introuvable')));
  await g.goto(URL + '#/parametres'); const [dl] = await Promise.all([g.waitForEvent('download'), g.getByTestId('backup-export').click()]);
  const b = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')).data; ok('Agent : sauvegarde de sa zone seulement', b.zones.map((z) => z.name).join() === 'GAINAGE' && b.machines.map((m) => m.name).sort().join() === 'Gaineuse 1,Gaineuse 2');

  // --- Changements de l'administrateur : reçus sans recharger
  await g.goto(URL + '#/tour'); await g.getByTestId('machine-card').first().waitFor();
  await zone('GAINAGE').getByTestId('zone-add-machine').click(); await a.getByTestId('machine-name').fill('Gaineuse 3'); await a.getByTestId('machine-save').click(); ok('Nouvelle machine : l’agent connecté la voit aussitôt', await until(async () => (await cards()) === 3, 15000));
  await a.getByRole('button', { name: 'Modifier Agent Gainage' }).click(); await a.getByTestId('account-zones').getByRole('button', { name: 'EXT', exact: true }).click(); await a.getByTestId('account-zones').getByRole('button', { name: 'GAINAGE', exact: true }).click(); await a.getByTestId('account-save').click();
  ok('Zone changée : l’agent ne voit plus que la nouvelle', await until(async () => (await cards()) === 1 && /Extrudeuse 1/.test(await g.getByTestId('machine-card').first().textContent()), 15000));
  ok('Pas de défilement de côté', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const W = await A.c.newPage(); await W.setViewportSize({ width: 1366, height: 900 }); await W.goto(URL + '#/parametres'); await W.getByTestId('zone-row').filter({ hasText: 'GAINAGE' }).getByRole('button').first().click(); await W.getByTestId('zones-admin').scrollIntoViewIfNeeded(); await W.waitForTimeout(400); await W.screenshot({ path: path.join(OUT, 'a4-bureau.png'), fullPage: true });
  ok('Aucune erreur JavaScript', errors.length === 0, errors.join(' | ').slice(0, 400));
  await browser.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} vérifications réussies`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
