import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../src/db';
import { buildBackup, restoreBackup, validateBackup, resetAllData } from '../../src/lib/backup';
import { saveMachine, saveZone, getOrCreateInspection, saveDeviation, deleteDeviation, deleteInspection, resolveDeviation, historyCount, markCompliant } from '../../src/lib/repo';
import { setSession } from '../../src/lib/session';
import { DAY } from '../../src/lib/hebdo';
import { computeStats, EMPTY_FILTERS } from '../../src/lib/stats';

beforeEach(async () => { await db.open(); await resetAllData(); });

describe('repository', () => {
  it('crée inspection + plusieurs écarts, références séquentielles, suppression', async () => {
    const mid = await saveMachine({ code: 'EXT-01', name: 'Extrudeuse 1' });
    const m = (await db.machines.get(mid))!;
    const i = await getOrCreateInspection('2026-11-27', DAY, m);
    const again = await getOrCreateInspection('2026-11-27', DAY, m);
    expect(again.id).toBe(i.id);
    const base = { categoryId: 'cat-5s', title: 'Sol sale', description: '', severity: '25' as const, status: 'ouvert' as const, correctiveAction: '', responsible: '', resolutionDate: '', time: '08:00' };
    const d1 = await saveDeviation(i, base);
    const d2 = await saveDeviation(i, { ...base, categoryId: 'cat-nc', title: 'Défaut de diamètre' });
    expect((await db.deviations.get(d1))!.ref).toBe('EC-20261127-001');
    expect((await db.deviations.get(d2))!.ref).toBe('EC-20261127-002');
    expect((await db.inspections.get(i.id))!.status).toBe('ecarts');
    await saveDeviation(i, { ...base, title: 'Zone encombrée', status: 'resolu' }, d1);
    const e = (await db.deviations.get(d1))!;
    expect(e.title).toBe('Zone encombrée'); expect(e.resolutionDate).toBe('2026-11-27');
    expect(await historyCount(mid)).toBe(1);
    // plus aucun opérateur ni poste sur les nouvelles fiches
    for (const r of [i, e]) { expect(Object.keys(r).some((k) => k.startsWith('operator'))).toBe(false); expect(r.shiftId).toBe('jour'); }
    await expect(markCompliant(i.id)).rejects.toThrow();
    await deleteDeviation(d1); await deleteDeviation(d2);
    expect((await db.inspections.get(i.id))!.status).toBe('en_cours');
    await markCompliant(i.id);
    expect((await db.inspections.get(i.id))!.status).toBe('conforme');
  });
});

describe('sauvegarde d’un agent', () => {
  it('ses zones et leurs machines seulement ; tout pour l’administrateur', async () => {
    const z1 = await saveZone('EXT'), z2 = await saveZone('GAINAGE'); await saveMachine({ name: 'Extrudeuse 1', zoneId: z1 }); await saveMachine({ name: 'Gaineuse 1', zoneId: z2 }); await saveMachine({ name: 'Seule' });
    await db.table('operators').add({ id: 'o1', name: 'X', zoneId: z1, machineIds: [] });
    const agent = { uid: 'u', name: 'A', identifiant: 'a', role: 'agent' as const, zones: [z2], actif: true };
    try {
      setSession({ profile: agent }); const b = (await buildBackup()).data; expect([b.zones.length, b.machines.map((m) => m.name), b.operators.length]).toEqual([1, ['Gaineuse 1'], 0]); expect(b.categories.length).toBeGreaterThan(0);
      setSession({ profile: { ...agent, role: 'admin', zones: [] } }); expect((await buildBackup()).data.machines).toHaveLength(3);
    } finally { setSession({ profile: null }); }
  });
});

describe('anciennes fiches (par poste, avec opérateurs)', () => {
  const old = (id: string, shiftId: string, status: 'conforme' | 'ecarts' | 'en_cours', machineId: string) => ({ id, ref: 'INS-' + id, roundId: '2026-12-21|' + shiftId, date: '2026-12-21', shiftId, shiftName: shiftId, machineId, machineCode: '', machineName: 'Armeuse',
    zoneId: null, zoneName: '', operatorId: 'o1', operatorName: 'Ali', operatorMatricule: '1', operatorIds: ['o1'], operatorNames: ['Ali'], participants: ['Chef'], status, createdAt: '', updatedAt: '' });
  const base = { categoryId: 'cat-5s', title: 'Sol sale', description: '', severity: '100' as const, status: 'en_cours' as const, correctiveAction: '', responsible: '', resolutionDate: '', time: '08:00' };
  it('un jour déjà saisi par poste continue sur la même fiche, le même choix sur tous les appareils', async () => {
    const m = (await db.machines.get(await saveMachine({ code: '', name: 'Armeuse' })))!;
    await db.inspections.bulkPut([old('b-nuit', 'nuit', 'en_cours', m.id), old('a-matin', 'matin', 'conforme', m.id)]);
    const i = await getOrCreateInspection('2026-12-21', DAY, m);
    expect(i.id).toBe('a-matin'); expect(await db.inspections.count()).toBe(2);
    const d = (await db.deviations.get(await saveDeviation(i, base)))!;
    expect(d.inspectionId).toBe('a-matin'); expect(d.operatorName).toBeUndefined();
    // rien n'est effacé dans l'ancienne fiche
    expect((await db.inspections.get('a-matin'))!.operatorName).toBe('Ali');
    // un autre jour : une seule fiche du jour
    const n = await getOrCreateInspection('2026-12-22', DAY, m); expect(n.shiftId).toBe('jour'); expect((await getOrCreateInspection('2026-12-22', DAY, m)).id).toBe(n.id);
    const s = computeStats({ deviations: await db.deviations.toArray(), inspections: await db.inspections.toArray(), machines: [m], categories: await db.categories.toArray() }, { ...EMPTY_FILTERS, period: 'all' }, '2026-12-22');
    expect([s.totalDeviations, s.criticalDeviations, s.inspectedMachines, s.completion]).toEqual([1, 1, 1, 100]);
  });
  it('les opérateurs déjà enregistrés restent dans la base et dans la sauvegarde', async () => {
    await db.operators.put({ id: 'o1', name: 'Ali', matricule: '1', machineIds: ['m1'], zoneId: null, active: true, createdAt: '' });
    const b = JSON.parse(JSON.stringify(await buildBackup())); await resetAllData(); expect(await db.operators.count()).toBe(0);
    await restoreBackup(validateBackup(b).backup!, 'merge'); expect((await db.operators.get('o1'))!.machineIds).toEqual(['m1']);
  });
});

describe('photo état après', () => {
  it('solde un écart avec photo après, conserve la photo avant, nettoie les photos à la suppression', async () => {
    const mid = await saveMachine({ code: 'EXT-02', name: 'Extrudeuse 2' });
    const i = await getOrCreateInspection('2026-12-10', DAY, (await db.machines.get(mid))!);
    const base = { categoryId: 'cat-5s', title: 'Câble au sol', description: '', severity: '50' as const, status: 'ouvert' as const, correctiveAction: '', responsible: '', resolutionDate: '', time: '09:00' };
    const id = await saveDeviation(i, { ...base, photoDataUrl: 'data:image/jpeg;base64,AVANT' });
    const before = (await db.deviations.get(id))!;
    expect(before.photoId).toBeTruthy(); expect(before.afterPhotoId ?? null).toBeNull();

    await resolveDeviation(id, { correctiveAction: ' Câble rangé ', afterPhotoDataUrl: 'data:image/jpeg;base64,APRES' });
    const r = (await db.deviations.get(id))!;
    expect(r.status).toBe('resolu'); expect(r.correctiveAction).toBe('Câble rangé'); expect(r.resolutionDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.photoId).toBe(before.photoId);
    expect((await db.photos.get(r.afterPhotoId!))!.dataUrl).toBe('data:image/jpeg;base64,APRES');

    // Modification via le formulaire sans toucher aux photos : les deux sont conservées
    await saveDeviation(i, { ...base, title: 'Câble au sol (allée)', status: 'resolu', correctiveAction: 'Câble rangé' }, id);
    const e = (await db.deviations.get(id))!;
    expect(e.photoId).toBe(before.photoId); expect(e.afterPhotoId).toBe(r.afterPhotoId);
    // Remplacement de la photo après : l'ancienne est supprimée
    await saveDeviation(i, { ...base, status: 'resolu', afterPhotoDataUrl: 'data:image/jpeg;base64,APRES2' }, id);
    const e2 = (await db.deviations.get(id))!;
    expect(e2.afterPhotoId).not.toBe(r.afterPhotoId); expect(await db.photos.get(r.afterPhotoId!)).toBeUndefined();
    expect(await db.photos.count()).toBe(2);

    await deleteDeviation(id);
    expect(await db.photos.count()).toBe(0);

    // Suppression d'une inspection : photos avant et après supprimées
    const id2 = await saveDeviation(i, { ...base, photoDataUrl: 'data:image/jpeg;base64,A' });
    await resolveDeviation(id2, { afterPhotoDataUrl: 'data:image/jpeg;base64,B' });
    expect(await db.photos.count()).toBe(2);
    await deleteInspection(i.id);
    expect(await db.photos.count()).toBe(0);
  });

  it('les anciennes sauvegardes (sans afterPhotoId) restent valides', () => {
    const v = validateBackup({ app: 'tour-de-ligne', version: 1, exportedAt: '2026-01-01T00:00:00Z', data: {
      deviations: [{ id: 'd1', date: '2026-01-01', machineId: 'm', categoryId: 'c', inspectionId: 'i', severity: 'moyenne', photoId: null }] } });
    expect(v.ok).toBe(true);
    expect((v.backup!.data.deviations as any[])[0].afterPhotoId).toBeNull();
  });
});

describe('sauvegarde', () => {
  it('export → validation → restauration remplacement et fusion', async () => {
    await saveMachine({ name: 'M1' });
    const b = JSON.parse(JSON.stringify(await buildBackup()));
    const v = validateBackup(b);
    expect(v.ok).toBe(true); expect(v.counts.machines).toBe(1); expect(v.counts.categories).toBe(8);

    await saveMachine({ name: 'M2' });
    const r = await restoreBackup(v.backup!, 'merge');       // fusion : M2 conservée
    expect(await db.machines.count()).toBe(2); expect(r.added).toBe(0);

    await restoreBackup(v.backup!, 'replace');               // remplacement : seul M1
    expect((await db.machines.toArray()).map((m) => m.name)).toEqual(['M1']);
  });
  it('convertit les anciennes sauvegardes (sévérité texte, machine unique)', () => {
    const v = validateBackup({ app: 'tour-de-ligne', version: 1, data: {
      operators: [{ id: 'o1', name: 'Ali', machineId: 'm1' }],
      deviations: [{ id: 'd1', date: '2026-11-27', machineId: 'm1', categoryId: 'c', inspectionId: 'i', severity: 'critique' }] } });
    expect(v.ok).toBe(true);
    expect(v.backup!.data.operators[0].machineIds).toEqual(['m1']);
    expect(v.backup!.data.deviations[0].severity).toBe('100');
  });
  it('rejette les fichiers invalides', () => {
    expect(validateBackup(null).ok).toBe(false);
    expect(validateBackup({ app: 'autre', version: 1, data: {} }).ok).toBe(false);
    expect(validateBackup({ app: 'tour-de-ligne', version: 1, data: { machines: [{ id: 'x' }] } }).ok).toBe(false);
    expect(validateBackup({ app: 'tour-de-ligne', version: 1, data: { machines: 'oops' } }).ok).toBe(false);
    expect(validateBackup({ app: 'tour-de-ligne', version: 99, data: {} }).ok).toBe(false);
  });
});
