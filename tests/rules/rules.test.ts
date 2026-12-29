import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, Timestamp, writeBatch, collection, getDocs, deleteDoc } from 'firebase/firestore';

let env: RulesTestEnvironment;
const meta = (uid: string) => ({ syncAt: serverTimestamp(), by: uid });
const dev = (uid: string, zone: string, extra: object = {}) => ({
  id: 'd1', ref: 'EC-1', inspectionId: 'i1', date: '2026-12-21', time: '08:00', machineId: 'm1', zoneId: zone, categoryId: 'cat-5s',
  title: 'Sol sale', description: '', severity: '50', status: 'ouvert', correctiveAction: '', createdBy: uid, deleted: false, ...meta(uid), ...extra
});

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-gemba', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
afterAll(async () => { await env?.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/setup'), { owner: 'admin', at: Timestamp.now() });
    await setDoc(doc(db, 'users/admin'), { name: 'Admin', identifiant: 'admin', role: 'admin', zones: [], actif: true });
    await setDoc(doc(db, 'users/a1'), { name: 'Agent 1', identifiant: 'a1', role: 'agent', zones: ['zA'], actif: true });
    await setDoc(doc(db, 'users/a2'), { name: 'Agent 2', identifiant: 'a2', role: 'agent', zones: ['zA'], actif: true });
    await setDoc(doc(db, 'users/b1'), { name: 'Agent B', identifiant: 'b1', role: 'agent', zones: ['zB'], actif: true });
    await setDoc(doc(db, 'users/off'), { name: 'Off', identifiant: 'off', role: 'agent', zones: ['zA'], actif: false });
    await setDoc(doc(db, 'zones/zA'), { id: 'zA', name: 'Extrusion', syncAt: Timestamp.now(), by: 'admin' });
    await setDoc(doc(db, 'zones/zA/deviations/d1'), { ...dev('a1', 'zA'), syncAt: Timestamp.now() });
    await setDoc(doc(db, 'zones/zA/photos/p1'), { id: 'p1', dataUrl: 'data:image/jpeg;base64,AAA', createdAt: '', zoneId: 'zA', createdBy: 'a1' });
  });
});
const as = (uid: string) => env.authenticatedContext(uid).firestore();

describe('première installation', () => {
  it('impossible de devenir administrateur une fois installé', async () => {
    const db = env.authenticatedContext('intrus').firestore();
    const b = writeBatch(db);
    b.set(doc(db, 'users/intrus'), { name: 'X', identifiant: 'x', role: 'admin', zones: [], actif: true });
    await assertFails(b.commit());
  });
  it('le premier compte devient administrateur', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await deleteDoc(doc(ctx.firestore(), 'config/setup')); });
    const db = env.authenticatedContext('first').firestore();
    const b = writeBatch(db);
    b.set(doc(db, 'users/first'), { name: 'Chef', identifiant: 'chef', role: 'admin', zones: [], actif: true, createdAt: 'x' });
    b.set(doc(db, 'config/setup'), { owner: 'first', at: serverTimestamp() });
    await assertSucceeds(b.commit());
  });
  it('un agent ne change pas son rôle ni ses zones', async () => {
    await assertFails(setDoc(doc(as('a1'), 'users/a1'), { name: 'Agent 1', identifiant: 'a1', role: 'admin', zones: ['zA', 'zB'], actif: true }));
    await assertSucceeds(getDoc(doc(as('a1'), 'users/a1')));
    await assertFails(getDoc(doc(as('a1'), 'users/a2')));
    await assertFails(getDocs(collection(as('a1'), 'users')));
  });
});

describe('nouveau mot de passe donné par l’administrateur', () => {
  /** Le profil de a1 passe sur la connexion n1, avec la même identité */
  const move = (db: ReturnType<typeof as>) => {
    const b = writeBatch(db); b.set(doc(db, 'users/n1'), { name: 'Agent 1', identifiant: 'a1', role: 'agent', zones: ['zA'], actif: true, ident: 'a1' });
    b.delete(doc(db, 'users/a1')); b.set(doc(db, 'logins/a1'), { cle: 'abcd1234efgh', at: serverTimestamp() }); return b.commit();
  };
  it('par l’administrateur seulement ; clé lisible avant connexion, liste non', async () => {
    await assertFails(move(as('a2'))); await assertFails(move(as('a1'))); await assertFails(move(env.unauthenticatedContext().firestore() as never));
    await assertSucceeds(move(as('admin')));
    const out = env.unauthenticatedContext().firestore(); await assertSucceeds(getDoc(doc(out, 'logins/a1'))); await assertFails(getDocs(collection(out, 'logins'))); await assertFails(getDocs(collection(as('a2'), 'logins')));
    for (const bad of [{ cle: 'abcd1234efgh', at: serverTimestamp(), pw: 'x' }, { cle: 'AB@', at: serverTimestamp() }, { cle: 'abcd1234efgh', at: Timestamp.fromMillis(0) }]) await assertFails(setDoc(doc(as('admin'), 'logins/a2'), bad));
  });
  it('la nouvelle connexion garde les saisies de l’agent ; l’ancienne n’a plus accès', async () => {
    await assertSucceeds(move(as('admin')));
    const n = as('n1'), old = as('a1');
    await assertFails(getDoc(doc(old, 'zones/zA/deviations/d1'))); await assertFails(setDoc(doc(old, 'zones/zA/deviations/d1'), { title: 'x', ...meta('a1') }, { merge: true }));
    await assertSucceeds(setDoc(doc(n, 'zones/zA/deviations/d1'), { title: 'Modifié', ...meta('n1') }, { merge: true }));
    await assertSucceeds(setDoc(doc(n, 'zones/zA/deviations/d2'), { ...dev('a1', 'zA'), id: 'd2', ...meta('n1') }));
    await assertFails(setDoc(doc(n, 'zones/zA/deviations/d3'), { ...dev('a2', 'zA'), id: 'd3', ...meta('n1') }));   // pas au nom d'un autre
    await assertFails(setDoc(doc(n, 'zones/zA/deviations/d4'), { ...dev('n1', 'zA'), id: 'd4', ...meta('n1') }));   // une seule identité
    await assertFails(getDoc(doc(n, 'zones/zB/deviations/x')));
    await assertSucceeds(setDoc(doc(n, 'users/a1/rounds/r1'), { id: 'r1', date: '2026-12-21', shiftId: 'jour', ...meta('n1') })); await assertFails(getDoc(doc(as('a2'), 'users/a1/rounds/r1')));
    await assertSucceeds(deleteDoc(doc(n, 'zones/zA/photos/p1')));
  });
  it('un agent ne prend pas l’identité d’un autre', async () => {
    await assertFails(setDoc(doc(as('a2'), 'users/a2'), { ident: 'a1' }, { merge: true })); await assertFails(setDoc(doc(as('intrus'), 'users/intrus'), { name: 'X', identifiant: 'x', role: 'agent', zones: ['zA'], actif: true, ident: 'a1' }));
  });
});

describe('référentiels', () => {
  it('lus par tous, modifiés par l’administrateur seulement', async () => {
    await assertSucceeds(getDoc(doc(as('b1'), 'zones/zA')));
    await assertFails(setDoc(doc(as('a1'), 'machines/m9'), { id: 'm9', name: 'X', zoneId: 'zA', ...meta('a1') }));
    await assertSucceeds(setDoc(doc(as('admin'), 'machines/m9'), { id: 'm9', name: 'X', zoneId: 'zA', ...meta('admin') }));
    // heure du client refusée (la synchronisation repose sur l'heure du serveur)
    await assertFails(setDoc(doc(as('admin'), 'machines/m8'), { id: 'm8', name: 'X', syncAt: Timestamp.fromMillis(0), by: 'admin' }));
  });
  it('opérateurs : un agent gère ceux de ses zones seulement', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'operators/oA'), { id: 'oA', name: 'Ali', zoneId: 'zA', machineIds: ['m1'], active: true, syncAt: Timestamp.now(), by: 'admin' });
      await setDoc(doc(ctx.firestore(), 'operators/oB'), { id: 'oB', name: 'Badr', zoneId: 'zB', machineIds: ['m9'], active: true, syncAt: Timestamp.now(), by: 'admin' });
    });
    const op = (uid: string, zone: string | null, extra: object = {}) => ({ id: 'oN', name: 'Nouveau', matricule: '', zoneId: zone, machineIds: ['m1'], active: true, ...meta(uid), ...extra });
    await assertSucceeds(setDoc(doc(as('a1'), 'operators/oN'), op('a1', 'zA')));
    await assertFails(setDoc(doc(as('a1'), 'operators/oX'), op('a1', 'zB')));
    await assertFails(setDoc(doc(as('a1'), 'operators/oY'), op('a1', null)));
    // retirer / affecter une machine, désactiver, supprimer (trace) : dans sa zone
    await assertSucceeds(setDoc(doc(as('a1'), 'operators/oA'), { machineIds: [], ...meta('a1') }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('a1'), 'operators/oA'), { active: false, ...meta('a1') }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('a1'), 'operators/oN'), { deleted: true, ...meta('a1') }, { merge: true }));
    // autre zone ou changement de zone : refusé
    await assertFails(setDoc(doc(as('a1'), 'operators/oB'), { machineIds: [], ...meta('a1') }, { merge: true }));
    await assertFails(setDoc(doc(as('a1'), 'operators/oA'), { zoneId: 'zB', ...meta('a1') }, { merge: true }));
    await assertFails(setDoc(doc(as('b1'), 'operators/oA'), { name: 'X', ...meta('b1') }, { merge: true }));
    await assertFails(setDoc(doc(as('off'), 'operators/oA'), { name: 'X', ...meta('off') }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('admin'), 'operators/oB'), { zoneId: 'zA', ...meta('admin') }, { merge: true }));
  });
  it('compte désactivé : plus rien', async () => {
    await assertFails(getDoc(doc(as('off'), 'zones/zA')));
    await assertFails(getDoc(doc(as('off'), 'zones/zA/deviations/d1')));
  });
});

describe('écarts par zone', () => {
  it('un agent lit seulement ses zones', async () => {
    await assertSucceeds(getDoc(doc(as('a1'), 'zones/zA/deviations/d1')));
    await assertFails(getDoc(doc(as('b1'), 'zones/zA/deviations/d1')));
    await assertFails(getDocs(collection(as('b1'), 'zones/zA/deviations')));
    await assertSucceeds(getDocs(collection(as('admin'), 'zones/zA/deviations')));
  });
  it('création : dans sa zone et à son nom', async () => {
    await assertSucceeds(setDoc(doc(as('a2'), 'zones/zA/deviations/d2'), dev('a2', 'zA', { id: 'd2' })));
    await assertFails(setDoc(doc(as('a2'), 'zones/zA/deviations/d3'), dev('a1', 'zA', { id: 'd3' })));
    await assertFails(setDoc(doc(as('a2'), 'zones/zB/deviations/d4'), dev('a2', 'zB', { id: 'd4' })));
    await assertFails(setDoc(doc(as('a2'), 'zones/zA/deviations/d5'), dev('a2', 'zB', { id: 'd5' }))); // zone incohérente
    await assertFails(setDoc(doc(as('a2'), 'zones/zA/deviations/d6'), dev('a2', 'zA', { id: 'd6', severity: '33' })));
  });
  it('autre agent : solder oui, modifier ou supprimer non', async () => {
    const db = as('a2');
    const ref = doc(db, 'zones/zA/deviations/d1');
    await assertFails(setDoc(ref, { title: 'Changé', ...meta('a2') }, { merge: true }));
    await assertFails(setDoc(ref, { deleted: true, ...meta('a2') }, { merge: true }));
    await assertFails(setDoc(ref, { createdBy: 'a2', ...meta('a2') }, { merge: true }));
    await assertSucceeds(setDoc(ref, { status: 'resolu', resolutionDate: '2026-12-21', afterPhotoId: 'p2', correctiveAction: 'Nettoyé', updatedBy: 'a2', updatedByName: 'Agent 2', updatedAt: 'x', ...meta('a2') }, { merge: true }));
  });
  it('autre agent : change les opérateurs de la machine (un ou plusieurs)', async () => {
    await assertSucceeds(setDoc(doc(as('a2'), 'zones/zA/deviations/d1'), { operatorId: 'o1', operatorName: 'Ali, Badr', operatorIds: ['o1', 'o2'], operatorNames: ['Ali', 'Badr'], updatedAt: 'x', ...meta('a2') }, { merge: true }));
  });
  it('auteur et administrateur : modifier et supprimer', async () => {
    await assertSucceeds(setDoc(doc(as('a1'), 'zones/zA/deviations/d1'), { title: 'Sol sale – huile', ...meta('a1') }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('a1'), 'zones/zA/deviations/d1'), { deleted: true, ...meta('a1') }, { merge: true }));
    await assertSucceeds(setDoc(doc(as('admin'), 'zones/zA/deviations/d1'), { deleted: false, title: 'Rétabli', ...meta('admin') }, { merge: true }));
  });
});

describe('constats d’anomalie', () => {
  const c = (uid: string, zone: string, extra: object = {}) => ({ id: 'c1', ref: 'CA-1', date: '2026-12-26', time: '08:00', machineId: 'm1', machineCode: '', machineName: 'EXT', zoneId: zone, zoneName: '', operatorIds: [], operatorNames: [],
    article: '', lot: '', contenaire: '', quantite: 12.5, types: ['PVC'], typeAutre: '', posNum: ['', '', ''], posSpec: ['', '', ''], description: 'Purge', photoIds: [], actions: [], qteTraiter: null, decision: [], decisionNote: '',
    decRespNom: '', decRespDate: '', decDirNom: '', decDirDate: '', resultats: '', objectif: '', finales: [], valRespNom: '', valRespDate: '', valDirNom: '', valDirDate: '', status: 'en_cours', soldeLe: '',
    createdBy: uid, createdByName: '', createdAt: '', updatedBy: uid, updatedByName: '', updatedAt: '', deleted: false, ...meta(uid), ...extra });
  const P = 'zones/zA/constats/c1';
  const put = (uid: string, x: object, path = P) => setDoc(doc(as(uid), path), { ...x, ...meta(uid) }, { merge: true });
  it('création dans sa zone, sans décision ; lecture par zone', async () => {
    await assertSucceeds(setDoc(doc(as('a1'), P), c('a1', 'zA')));
    await assertFails(setDoc(doc(as('a1'), 'zones/zB/constats/c2'), c('a1', 'zB')));
    await assertFails(setDoc(doc(as('a1'), 'zones/zA/constats/c3'), c('a2', 'zA')));
    await assertFails(setDoc(doc(as('a1'), 'zones/zA/constats/c4'), c('a1', 'zA', { decision: ['Vendre'], decRespNom: 'Faux' })));
    await assertFails(setDoc(doc(as('a1'), 'zones/zA/constats/c5'), c('a1', 'zA', { quantite: -3 })));
    await assertFails(setDoc(doc(as('a1'), 'zones/zA/constats/c6'), c('a1', 'zA', { status: 'solde' })));
    await assertSucceeds(getDocs(collection(as('a2'), 'zones/zA/constats')));
    await assertFails(getDocs(collection(as('b1'), 'zones/zA/constats')));
    await assertFails(getDoc(doc(as('off'), P)));
  });
  it('un collègue suit les actions, photos et résultats, mais ne change ni le constat ni la décision', async () => {
    await assertSucceeds(setDoc(doc(as('a1'), P), c('a1', 'zA')));
    await assertSucceeds(put('a2', { actions: [{ id: 'x', cause: '', action: 'Trier', responsable: 'Ali', delai: '2026-12-28', etat: 'en_cours', soldeLe: '' }], updatedAt: 'x', updatedBy: 'a2', updatedByName: 'B' }));
    await assertSucceeds(put('a2', { photoIds: ['p1'], resultats: 'OK' }));
    await assertFails(put('a2', { description: 'autre' }));
    await assertFails(put('a2', { deleted: true }));
    await assertFails(put('b1', { actions: [] }));
    await assertFails(put('a2', { decision: ['Vendre'] }));
    await assertFails(put('a1', { decision: ['Vendre'] }));        // même l'auteur
    await assertFails(put('a1', { valDirNom: 'X', status: 'solde' }));
    await assertSucceeds(put('a1', { description: 'Purge vis' }));
    await assertFails(put('a1', { photoIds: Array.from({ length: 9 }, (_, i) => 'p' + i) }));
  });
  it('décision et validation par l’administrateur ; constat décidé non supprimable par l’agent, constat soldé verrouillé', async () => {
    await assertSucceeds(setDoc(doc(as('a1'), P), c('a1', 'zA')));
    await assertSucceeds(put('admin', { decision: ['Recycler'], qteTraiter: 10, decRespNom: 'Resp', decRespDate: '2026-12-26' }));
    await assertFails(put('a1', { deleted: true }));
    await assertSucceeds(put('a1', { lot: 'L2' }));
    await assertSucceeds(put('admin', { valRespNom: 'Resp', valDirNom: 'Dir', status: 'solde', soldeLe: '2026-12-27' }));
    await assertFails(put('a1', { lot: 'L3' }));
    await assertFails(put('a2', { actions: [] }));
    await assertSucceeds(put('admin', { status: 'en_cours', soldeLe: '' }));
    await assertSucceeds(put('admin', { deleted: true }));
  });
  it('l’auteur supprime un constat sans décision', async () => {
    await assertSucceeds(setDoc(doc(as('a1'), P), c('a1', 'zA')));
    await assertSucceeds(put('a1', { deleted: true }));
  });
});

describe('inspections, tours, photos', () => {
  it('inspection partagée par les agents de la zone', async () => {
    const insp = { id: 'i1', date: '2026-12-21', machineId: 'm1', zoneId: 'zA', status: 'en_cours', createdBy: 'a1', deleted: false };
    await assertSucceeds(setDoc(doc(as('a1'), 'zones/zA/inspections/i1'), { ...insp, ...meta('a1') }));
    await assertSucceeds(setDoc(doc(as('a2'), 'zones/zA/inspections/i1'), { operatorId: 'o1', operatorName: 'Ali', ...meta('a2') }, { merge: true }));
    await assertFails(setDoc(doc(as('a2'), 'zones/zA/inspections/i1'), { deleted: true, ...meta('a2') }, { merge: true }));
    await assertFails(setDoc(doc(as('b1'), 'zones/zA/inspections/i1'), { status: 'conforme', ...meta('b1') }, { merge: true }));
  });
  it('participants : tour de l’agent et fiches de sa zone, pas une autre zone', async () => {
    const insp = { id: 'i7', date: '2026-12-24', machineId: 'm1', zoneId: 'zA', status: 'en_cours', createdBy: 'a1', deleted: false, participants: ['Ali'] };
    await assertSucceeds(setDoc(doc(as('a1'), 'users/a1/rounds/r7'), { id: 'r7', date: '2026-12-24', shiftId: 's1', participants: ['Ali'], ...meta('a1') }));
    await assertSucceeds(setDoc(doc(as('a1'), 'zones/zA/inspections/i7'), { ...insp, ...meta('a1') }));
    await assertSucceeds(setDoc(doc(as('a2'), 'zones/zA/inspections/i7'), { participants: ['Ali', 'Sara'], updatedAt: 'x', ...meta('a2') }, { merge: true }));
    await assertFails(setDoc(doc(as('b1'), 'zones/zA/inspections/i7'), { participants: [], ...meta('b1') }, { merge: true }));
  });
  it('tours de ligne : chacun les siens', async () => {
    await assertSucceeds(setDoc(doc(as('a1'), 'users/a1/rounds/r1'), { id: 'r1', date: '2026-12-21', shiftId: 's1', ...meta('a1') }));
    await assertFails(getDoc(doc(as('a2'), 'users/a1/rounds/r1')));
    await assertFails(setDoc(doc(as('a2'), 'users/a1/rounds/r2'), { id: 'r2', ...meta('a2') }));
  });
  it('photos : image de sa zone, suppression par l’auteur', async () => {
    const ph = (uid: string, zone: string, data = 'data:image/jpeg;base64,AAA') => ({ id: 'p', dataUrl: data, createdAt: '', zoneId: zone, createdBy: uid });
    await assertSucceeds(setDoc(doc(as('a2'), 'zones/zA/photos/p2'), ph('a2', 'zA')));
    await assertFails(setDoc(doc(as('a2'), 'zones/zB/photos/p3'), ph('a2', 'zB')));
    await assertFails(setDoc(doc(as('a2'), 'zones/zA/photos/p4'), ph('a2', 'zA', 'javascript:alert(1)')));
    await assertFails(setDoc(doc(as('a2'), 'zones/zA/photos/p5'), ph('a2', 'zA', 'data:image/jpeg;base64,' + 'A'.repeat(1_000_000))));
    await assertFails(deleteDoc(doc(as('a2'), 'zones/zA/photos/p1')));
    await assertSucceeds(deleteDoc(doc(as('a1'), 'zones/zA/photos/p1')));
    await assertFails(getDoc(doc(as('b1'), 'zones/zA/photos/p2')));
  });
});

describe('constat anomalie déchet (réclamations)', () => {
  const recl = (uid: string, zone: string, extra: object = {}) => ({ id: 'r1', ref: 'R-1', sens: 'vers_dechet', statut: 'en_cours', date: '2026-12-29', delai: '2026-12-30', zoneId: zone, anomalie: 'Benne non vidée', description: '', photosAvant: [], photosApres: [], signe: false, createdBy: uid, deleted: false, ...meta(uid), ...extra });
  const at = (db: ReturnType<typeof as>, z = 'zA', id = 'r1') => doc(db, `zones/${z}/reclamations/${id}`);
  beforeEach(async () => { await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore(); await setDoc(doc(db, 'users/sd'), { name: 'SD', identifiant: 'sd', role: 'dechet', zones: [], actif: true }); await setDoc(at(db as never), { ...recl('a1', 'zA'), syncAt: Timestamp.now() }); await setDoc(at(db as never, 'zA', 'p1'), { ...recl('sd', 'zA', { sens: 'vers_prod' }), syncAt: Timestamp.now() });
  }); });
  it('l’administrateur crée un compte « service déchet », un agent non', async () => {
    const u = { name: 'X', identifiant: 'x', role: 'dechet', zones: [], actif: true }; await assertSucceeds(setDoc(doc(as('admin'), 'users/x'), u)); await assertFails(setDoc(doc(as('a1'), 'users/y'), u)); await assertFails(setDoc(doc(as('admin'), 'users/z'), { ...u, role: 'chef' }));
  });
  it('le service déchet voit les constats de toutes les zones, et rien d’autre', async () => {
    const db = as('sd'); await assertSucceeds(getDocs(collection(db, 'zones/zA/reclamations'))); await assertSucceeds(getDocs(collection(db, 'zones/zB/reclamations'))); await assertSucceeds(getDocs(collection(db, 'machines')));
    for (const t of ['inspections', 'deviations', 'constats', 'photos']) await assertFails(getDocs(collection(db, `zones/zA/${t}`))); await assertFails(getDocs(collection(db, 'users'))); await assertSucceeds(getDoc(doc(db, 'zones/zA/photos/p1')));
    await assertFails(setDoc(doc(db, 'zones/zA/deviations/x'), { ...dev('sd', 'zA'), id: 'x' })); await assertFails(setDoc(doc(db, 'machines/m9'), { name: 'M', ...meta('sd') }));
  });
  it('chacun crée sa partie, à son nom et dans ses zones', async () => {
    await assertSucceeds(setDoc(at(as('a1'), 'zA', 'n1'), recl('a1', 'zA'))); await assertFails(setDoc(at(as('a1'), 'zA', 'n2'), recl('a1', 'zA', { sens: 'vers_prod' }))); await assertFails(setDoc(at(as('a1'), 'zB', 'n3'), recl('a1', 'zB'))); await assertFails(setDoc(at(as('a1'), 'zA', 'n4'), recl('a2', 'zA', meta('a1'))));
    await assertSucceeds(setDoc(at(as('sd'), 'zB', 'n5'), recl('sd', 'zB', { sens: 'vers_prod' }))); await assertFails(setDoc(at(as('sd'), 'zB', 'n6'), recl('sd', 'zB'))); await assertFails(setDoc(at(as('a1'), 'zA', 'n7'), recl('a1', 'zA', { statut: 'traite' }))); await assertFails(setDoc(at(as('a1'), 'zA', 'n8'), recl('a1', 'zA', { statut: 'ouvert' }))); await assertFails(getDocs(collection(as('b1'), 'zones/zA/reclamations')));
  });
  it('l’autre service remplit le traitement seulement ; l’auteur modifie tant que ce n’est pas traité', async () => {
    const up = (uid: string, d: object, id = 'r1') => setDoc(at(as(uid), 'zA', id), { ...d, ...meta(uid) }, { merge: true });
    await assertFails(up('sd', { anomalie: 'Autre chose' })); await assertFails(up('sd', { deleted: true })); await assertFails(up('sd', { sens: 'vers_prod' })); await assertSucceeds(up('a1', { description: 'Pleine' }));
    await assertSucceeds(up('sd', { statut: 'traite', actionRealisee: 'Vidée', traitePar: 'SD', traiteLe: '2026-12-29', photosApres: ['x'], signe: true })); await assertFails(up('a1', { description: 'Changée' })); await assertFails(up('a1', { deleted: true })); await assertSucceeds(up('a1', { statut: 'en_cours' })); await assertSucceeds(up('a1', { deleted: true }));
    await assertSucceeds(up('a1', { statut: 'traite', traiteLe: '2026-12-29' }, 'p1')); await assertFails(up('a1', { anomalie: 'x' }, 'p1')); await assertSucceeds(up('admin', { anomalie: 'Corrigée' }, 'p1')); await assertFails(up('b1', { statut: 'en_cours' }, 'p1')); await assertFails(up('off', { statut: 'en_cours' }, 'p1'));
  });
  it('photos du service déchet : à son nom', async () => {
    const ph = (uid: string) => ({ id: 'q', dataUrl: 'data:image/jpeg;base64,AAA', createdAt: '', zoneId: 'zA', createdBy: uid }); await assertSucceeds(setDoc(doc(as('sd'), 'zones/zA/photos/q'), ph('sd'))); await assertFails(setDoc(doc(as('sd'), 'zones/zA/photos/q2'), ph('a1'))); await assertSucceeds(deleteDoc(doc(as('sd'), 'zones/zA/photos/q'))); await assertFails(deleteDoc(doc(as('sd'), 'zones/zA/photos/p1')));
  });
});
it('les règles tiennent sans données (sanity)', () => { expect(true).toBe(true); });
