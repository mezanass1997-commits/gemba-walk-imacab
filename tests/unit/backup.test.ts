import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../src/db';
import { buildBackup, restoreBackup, validateBackup, resetAllData } from '../../src/lib/backup';
import { saveMachine, saveOperator, getOrCreateInspection, saveDeviation, deleteDeviation, deleteInspection, resolveDeviation, setInspectionOperator, setInspectionOperators, historyCount, markCompliant } from '../../src/lib/repo';
import { DEFAULT_SHIFTS } from '../../src/lib/defaults';
import { computeStats, EMPTY_FILTERS } from '../../src/lib/stats';

beforeEach(async () => { await db.open(); await resetAllData(); });

describe('repository', () => {
  it('crée inspection + plusieurs écarts, références séquentielles, changement d’opérateur, suppression', async () => {
    const mid = await saveMachine({ code: 'EXT-01', name: 'Extrudeuse 1' });
    const o1 = await saveOperator({ name: 'Ali' }); const o2 = await saveOperator({ name: 'Sara' });
    const m = (await db.machines.get(mid))!;
    const i = await getOrCreateInspection('2026-11-27', DEFAULT_SHIFTS[0], m, o1);
    const again = await getOrCreateInspection('2026-11-27', DEFAULT_SHIFTS[0], m, o1);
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
    await setInspectionOperator(i.id, o2);
    expect((await db.deviations.where('inspectionId').equals(i.id).toArray()).every((d) => d.operatorName === 'Sara')).toBe(true);
    await expect(markCompliant(i.id)).rejects.toThrow();
    await deleteDeviation(d1); await deleteDeviation(d2);
    expect((await db.inspections.get(i.id))!.status).toBe('en_cours');
    await markCompliant(i.id);
    expect((await db.inspections.get(i.id))!.status).toBe('conforme');
  });
});

describe('plusieurs opérateurs sur une machine', () => {
  it('l’écart et l’inspection comptent pour chaque opérateur, changement répercuté sur les écarts', async () => {
    const mid = await saveMachine({ code: 'DEV-01', name: 'Armeuse' });
    const a = await saveOperator({ name: 'Ali', matricule: '1' }), b = await saveOperator({ name: 'Badr', matricule: '2' }), c = await saveOperator({ name: 'Chafik' });
    const m = (await db.machines.get(mid))!;
    const i = await getOrCreateInspection('2026-12-21', DEFAULT_SHIFTS[0], m, [a, b, a]);
    expect(i.operatorIds).toEqual([a, b]); expect(i.operatorName).toBe('Ali, Badr'); expect(i.operatorId).toBe(a); expect(i.operatorMatricule).toBe('1, 2');
    const base = { categoryId: 'cat-5s', title: 'Sol sale', description: '', severity: '100' as const, status: 'en_cours' as const, correctiveAction: '', responsible: '', resolutionDate: '', time: '08:00' };
    const id = await saveDeviation(i, base);
    expect((await db.deviations.get(id))!.operatorIds).toEqual([a, b]);
    const st = async (f = {}) => computeStats({ deviations: await db.deviations.toArray(), inspections: await db.inspections.toArray(), machines: await db.machines.toArray(), operators: await db.operators.toArray(), categories: await db.categories.toArray() }, { ...EMPTY_FILTERS, period: 'all', ...f }, '2026-12-21');
    let s = await st();
    expect(s.totalDeviations).toBe(1); // un seul écart au total
    expect(s.byOperator.map((o) => [o.name, o.total, o.inspections, o.critical])).toEqual([['Ali', 1, 1, 1], ['Badr', 1, 1, 1]]);
    expect(s.operatorsInvolved).toBe(2); expect(s.byMachine[0].operators).toEqual(['Ali', 'Badr']);
    expect((await st({ operatorId: b })).totalDeviations).toBe(1);
    expect((await st({ operatorId: c })).totalDeviations).toBe(0);
    // changement : Badr et Chafik
    await setInspectionOperators(i.id, [b, c]);
    expect((await db.deviations.get(id))!.operatorName).toBe('Badr, Chafik');
    s = await st({ operatorId: a }); expect(s.totalDeviations).toBe(0);
    expect(await historyCount('operator', c)).toBe(1);
    // plus aucun opérateur
    await setInspectionOperators(i.id, []);
    expect((await st()).byOperator.map((o) => o.name)).toEqual(['Non renseigné']);
    // ancienne donnée : un seul opérateur, sans liste
    await db.deviations.update(id, { operatorIds: undefined, operatorNames: undefined, operatorId: c, operatorName: 'Chafik' });
    expect((await st({ operatorId: c })).totalDeviations).toBe(1);
  });
});

describe('photo état après', () => {
  it('solde un écart avec photo après, conserve la photo avant, nettoie les photos à la suppression', async () => {
    const mid = await saveMachine({ code: 'EXT-02', name: 'Extrudeuse 2' });
    const i = await getOrCreateInspection('2026-12-10', DEFAULT_SHIFTS[0], (await db.machines.get(mid))!, null);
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
