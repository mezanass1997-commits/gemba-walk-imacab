import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db, onLocalChange, type LocalChange } from '../../src/db';
import { buildBackup, resetAllData, restoreBackup, validateBackup } from '../../src/lib/backup';
import { actionRows, canDecide, canDeleteConstat, canEditConstat, canFollowConstat, constatProgress, isLate, kg, parseKg, sanitizeConstat, typesText } from '../../src/lib/constats';
import { addConstatPhotos, createConstat, deleteAction, deleteConstat, removeConstatPhoto, reopenConstat, saveAction, saveDecision, saveValidation, setActionDone, updateConstatInfo, type ConstatInfo } from '../../src/lib/constatRepo';
import { today } from '../../src/lib/utils';
import type { Profile } from '../../src/types';

const info: ConstatInfo = { date: '2026-12-26', time: '08:30', machineId: 'm1', machineCode: 'EXT-01', machineName: 'Extrudeuse 1', zoneId: 'z1', zoneName: 'Extrusion', operatorIds: ['o1'], operatorNames: ['Ali'],
  article: 'U1000', lot: 'L1', contenaire: 'C3', quantite: 42.5, types: ['PVC', 'Autre'], typeAutre: 'Mélange', posNum: ['1', '2', '3'], posSpec: ['', '', ''], description: 'Purge de démarrage' };
beforeEach(async () => { await db.open(); onLocalChange(null); await resetAllData(); });
afterEach(() => onLocalChange(null));

describe('constats d’anomalie', () => {
  it('création : référence, photos rangées dans la zone ; ajout, retrait, limite de 8, suppression sans photo orpheline', async () => {
    const id = await createConstat(info, ['data:image/jpeg;base64,A', 'data:image/jpeg;base64,B']);
    const id2 = await createConstat(info, []);
    const c = (await db.constats.get(id))!;
    expect(c.ref).toBe('CA-20261226-001'); expect((await db.constats.get(id2))!.ref).toBe('CA-20261226-002');
    expect(c.status).toBe('en_cours'); expect(c.photoIds).toHaveLength(2);
    expect((await db.photos.get(c.photoIds[0]))!.zoneId).toBe('z1');
    await removeConstatPhoto(id, c.photoIds[0]);
    await addConstatPhotos(id, Array.from({ length: 10 }, (_, i) => 'data:image/jpeg;base64,' + i));
    expect((await db.constats.get(id))!.photoIds).toHaveLength(8);
    await expect(addConstatPhotos(id, ['data:image/jpeg;base64,Z'])).rejects.toThrow('8 photos');
    await expect(updateConstatInfo(id, { ...info, zoneId: 'z2' })).rejects.toThrow('zone');
    await deleteConstat(id);
    expect(await db.photos.count()).toBe(0); expect(await db.constats.count()).toBe(1);
  });
  it('actions, décision, validation ; les envois au serveur ne contiennent que ce qui change', async () => {
    const id = await createConstat(info, []);
    const sent: LocalChange[] = []; onLocalChange((x) => sent.push(x));
    await saveAction(id, 'actions', { cause: 'Réglage', action: 'Former', responsable: 'Ali', delai: '2020-01-01', etat: 'en_cours', soldeLe: '' });
    await saveAction(id, 'finales', { cause: '', action: 'Standard', responsable: 'Sara', delai: '', etat: 'en_cours', soldeLe: '' });
    let c = (await db.constats.get(id))!;
    expect(constatProgress(c)).toEqual({ total: 2, done: 0, late: 1 }); expect(isLate(c.actions[0])).toBe(true);
    await setActionDone(id, 'actions', c.actions[0].id, true);
    await saveAction(id, 'finales', { ...c.finales[0], responsable: 'Badr' });
    c = (await db.constats.get(id))!;
    expect(c.actions[0]).toMatchObject({ etat: 'solde', soldeLe: today(), cause: 'Réglage' }); expect(c.finales[0].responsable).toBe('Badr');
    await saveDecision(id, { qteTraiter: 40, decision: ['Recycler'], decisionNote: 'Broyage', decRespNom: 'R', decRespDate: '2026-12-26', decDirNom: '', decDirDate: '' });
    await saveValidation(id, { valRespNom: 'R', valRespDate: '2026-12-27', valDirNom: 'D', valDirDate: '2026-12-27' }, true);
    c = (await db.constats.get(id))!; expect(c.status).toBe('solde'); expect(c.soldeLe).toBe(today());
    await reopenConstat(id); expect((await db.constats.get(id))!.status).toBe('en_cours');
    await deleteAction(id, 'finales', c.finales[0].id); expect((await db.constats.get(id))!.finales).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    expect(sent.every((x) => x.table === 'constats' && x.op === 'update')).toBe(true);
    expect(Object.keys(sent[0].mods!).every((k) => ['actions', 'updatedBy', 'updatedByName', 'updatedAt'].includes(k))).toBe(true);
    expect(sent.flatMap((x) => Object.keys(x.mods!)).some((k) => k.includes('.'))).toBe(false);
  });
  it('plan d’action saisi avec le constat ; limite de 60 par liste', async () => {
    const id = await createConstat(info, [], [{ action: 'Trier', responsable: 'Ali', delai: '2027-01-05' }, { action: 'Régler', responsable: '', delai: '' }]);
    const c = (await db.constats.get(id))!;
    expect(c.actions.map((a) => [a.action, a.responsable, a.delai, a.etat, a.cause])).toEqual([['Trier', 'Ali', '2027-01-05', 'en_cours', ''], ['Régler', '', '', 'en_cours', '']]);
    expect(new Set(c.actions.map((a) => a.id)).size).toBe(2);
    const full = await createConstat(info, [], Array.from({ length: 61 }, (_, i) => ({ action: 'A' + i, responsable: '', delai: '' })));
    expect((await db.constats.get(full))!.actions).toHaveLength(60);
    await expect(saveAction(full, 'actions', { cause: '', action: 'de trop', responsable: '', delai: '', etat: 'en_cours', soldeLe: '' })).rejects.toThrow('60 actions');
  });
  it('ordre du suivi : retard, délai, sans délai, soldées', async () => {
    const id = await createConstat(info, []);
    const add = (action: string, delai: string, etat: 'en_cours' | 'solde' = 'en_cours') => saveAction(id, 'actions', { cause: '', action, responsable: '', delai, etat, soldeLe: '' });
    await add('sans délai', ''); await add('soldée', '2020-01-01', 'solde'); await add('futur', '2999-01-01'); await add('retard', '2021-01-01');
    const rows = actionRows(await db.constats.toArray());
    expect(rows.map((r) => [r.a.action, r.late])).toEqual([['retard', true], ['futur', false], ['sans délai', false], ['soldée', false]]);
  });
  it('droits', async () => {
    const c = sanitizeConstat({ ...info, id: 'c', createdBy: 'u1' })!;
    const p = (uid: string, role: 'agent' | 'admin' = 'agent') => ({ uid, name: '', identifiant: '', role, zones: ['z1'], actif: true }) as Profile;
    expect([canEditConstat(c, p('u1')), canEditConstat(c, p('u2')), canFollowConstat(c, p('u2')), canDecide(p('u1')), canDecide(p('x', 'admin'))]).toEqual([true, false, true, false, true]);
    expect(canDeleteConstat({ ...c, decision: ['Vendre'] }, p('u1'))).toBe(false);
    expect([canEditConstat({ ...c, status: 'solde' }, p('u1')), canFollowConstat({ ...c, status: 'solde' }, p('u1')), canEditConstat({ ...c, status: 'solde' }, p('x', 'admin'))]).toEqual([false, false, true]);
  });
  it('quantités, textes, données mal formées', () => {
    expect([parseKg('12,5'), parseKg(' 1 200 kg'), parseKg(''), parseKg('abc')]).toEqual([12.5, 1200, null, NaN]);
    expect(kg(null)).toBe('—'); expect(typesText({ types: ['PVC', 'Autre'], typeAutre: 'Mélange' })).toBe('PVC, Mélange');
    expect(sanitizeConstat({ id: 'x', date: 'hier', machineName: 'M' })).toBeNull();
    const c = sanitizeConstat({ id: 'x', date: '2026-12-26', machineName: 'M', quantite: '12', actions: [null, { action: 'A', etat: '?' }], photoIds: 'non', status: '??', evil: 1 })!;
    expect(c).toMatchObject({ quantite: null, photoIds: [], status: 'en_cours', posNum: ['', '', ''] }); expect(c.actions).toHaveLength(1); expect('evil' in c).toBe(false);
  });
  it('sauvegarde : constats et photos repris ; ancienne sauvegarde sans constats acceptée', async () => {
    const id = await createConstat(info, ['data:image/jpeg;base64,A']);
    const b = JSON.parse(JSON.stringify(await buildBackup())); b.data.photos.forEach((p: any) => { delete p.zoneId; });
    await resetAllData();
    const v = validateBackup(b); expect(v.ok).toBe(true); expect(v.counts.constats).toBe(1);
    await restoreBackup(v.backup!, 'merge');
    const c = (await db.constats.get(id))!; expect(c.description).toBe('Purge de démarrage'); expect((await db.photos.get(c.photoIds[0]))!.zoneId).toBe('z1');
    delete b.data.constats; expect(validateBackup(b).ok).toBe(true);
  });
});
