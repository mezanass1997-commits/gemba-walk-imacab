import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { db, onLocalChange } from '../../src/db';
import { resetAllData } from '../../src/lib/backup';
import { DAY, enteredOn, HEBDO, isoWeek, mondayOf, ofKind, weekKey, weekLabel, weekOptions, whenText } from '../../src/lib/hebdo';
import { addParticipants, getOrCreateInspection, markCompliant, resolveDeviation, saveDeviation } from '../../src/lib/repo';
import { computeStats, describeRange, EMPTY_FILTERS, reportFile, reportTitle, resolveRange } from '../../src/lib/stats';
import { buildWorkbook } from '../../src/lib/excel';
import type { Machine } from '../../src/types';

const zone = { id: 'z1', name: 'Extrusion', createdAt: '' };
const M = (id: string, name: string): Machine => ({ id, code: id.toUpperCase(), name, zoneId: 'z1', type: '', description: '', active: true, createdAt: '' });
const m1 = M('m1', 'Extrudeuse 1'), m2 = M('m2', 'Extrudeuse 2');
const cat = { id: 'c5s', key: '5s' as const, name: '5S', color: '#1d64c9', order: 1, active: true, templates: [] };
const dev = (title: string, severity = '50') => ({ categoryId: 'c5s', title, description: '', severity: severity as any, status: 'en_cours' as const, correctiveAction: '', responsible: '', resolutionDate: '', time: '10:15' });

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 15) });   // mercredi, semaine 52
  await db.open(); onLocalChange(null); await resetAllData();
  await db.zones.put(zone); await db.machines.bulkPut([m1, m2]); await db.categories.put(cat);
});
afterEach(() => { vi.useRealTimers(); onLocalChange(null); });

describe('semaines', () => {
  it('lundi et numéro ISO, y compris aux changements d’année et d’heure', () => {
    expect([mondayOf('2026-12-26'), mondayOf('2026-12-21'), mondayOf('2026-12-27')]).toEqual(['2026-12-21', '2026-12-21', '2026-12-21']);
    const w = (d: string) => weekKey(d);
    expect([w('2026-12-26'), w('2026-12-31'), w('2027-01-03'), w('2027-01-04'), w('2026-01-01'), w('2024-12-30'), w('2021-01-03'), w('2026-03-30'), w('2026-10-26')])
      .toEqual(['2026-S52', '2026-S53', '2026-S53', '2027-S01', '2026-S01', '2025-S01', '2020-S53', '2026-S14', '2026-S44']);
    // numéros qui se suivent, sans trou ni doublon, sur 6 ans
    let d = '2022-01-03', prev = isoWeek(d);
    for (let i = 0; i < 310; i++) { const n = new Date(Date.UTC(2022, 0, 3 + 7 * (i + 1))).toISOString().slice(0, 10); const x = isoWeek(n); expect(x.year === prev.year ? x.week === prev.week + 1 : x.week === 1 && x.year === prev.year + 1).toBe(true); prev = x; d = n; }
  });
  it('libellés et choix des semaines', () => {
    expect(weekLabel('2026-12-24')).toBe('Semaine 52 (21/12 → 27/12/2026)');
    const o = weekOptions('2026-12-23', ['2026-08-03', '2027-05-01']); expect(o[0]).toBe('2026-12-21'); expect(o).toHaveLength(13); expect(o[12]).toBe('2026-08-03');
  });
  it('période « semaine », nom des fichiers', () => {
    const f = { ...EMPTY_FILTERS, period: 'weekpick' as const };
    expect(resolveRange(f, '2026-12-23')).toEqual({ from: '2026-12-21', to: '2026-12-27' });
    expect(describeRange({ ...f, week: '2026-12-14' }, '2026-12-23')).toBe('Semaine 51 (14/12 → 20/12/2026)');
    expect([reportFile(f, '2026-12-23', 'hebdo'), reportFile({ ...EMPTY_FILTERS, period: 'monthpick', month: '2026-11' }, '2026-12-23', 'hebdo'), reportFile({ ...EMPTY_FILTERS, period: 'all' }, '2026-12-23', 'hebdo'),
      reportFile({ ...EMPTY_FILTERS, period: 'monthpick', month: '2026-11' }, '2026-12-23'), reportFile({ ...EMPTY_FILTERS, period: 'custom', from: '2026-12-01' }, '2026-12-23')])
      .toEqual(['IMACAB_Gemba_Walk_Semaine_52_2026', 'IMACAB_Gemba_Walk_Semaines_2026-11', 'IMACAB_Gemba_Walk_Semaines_2026-12-23', 'IMACAB_Suivi_journalier_2026-11', 'IMACAB_Suivi_journalier_2026-12-23']);
    expect([reportTitle(f, '2026-12-23', 'hebdo'), reportTitle({ ...f, week: '2027-01-04' }, '2027-01-05', 'hebdo'), reportTitle({ ...EMPTY_FILTERS, period: 'monthpick', month: '2026-11' }, '2026-12-23', 'hebdo'), reportTitle({ ...EMPTY_FILTERS, period: 'all' }, '2026-12-23', 'hebdo'), reportTitle(f, '2026-12-23')])
      .toEqual(['Rapport Gemba Walk – Semaine 52', 'Rapport Gemba Walk – Semaine 1', 'Rapport Gemba Walk – Semaines de Novembre 2026', 'Rapport Gemba Walk – Toutes les semaines', 'Rapport Suivi journalier']);
  });
});

async function seed() {
  const w = mondayOf('2026-12-23');
  const day = await getOrCreateInspection('2026-12-21', DAY, m1); await saveDeviation(day, dev('Sol sale'));   // tour journalière du lundi
  await addParticipants(w, HEBDO, ['A. Chef']);
  const h1 = await getOrCreateInspection(w, HEBDO, m1); const id = await saveDeviation(h1, dev('Zone encombrée', '100'));
  const h2 = await getOrCreateInspection(w, HEBDO, m2); await markCompliant(h2.id);
  return { w, day, h1, h2, id };
}
const input = async (kind: 'jour' | 'hebdo') => ({ deviations: ofKind(await db.deviations.toArray(), kind), inspections: ofKind(await db.inspections.toArray(), kind), machines: [m1, m2], categories: [cat], zones: [zone] });

describe('tour hebdomadaire séparée de la journalière', () => {
  it('même machine, même lundi : deux fiches distinctes, références propres, une seule fiche par semaine', async () => {
    const { w, day, h1 } = await seed();
    expect(day.id).not.toBe(h1.id); expect(day.ref).toBe('INS-20261221-001'); expect(h1.ref).toBe('INS-2026S52-001');
    expect((await getOrCreateInspection(w, HEBDO, m1)).id).toBe(h1.id);
    const d = (await db.deviations.toArray()).find((x) => x.shiftId === 'hebdo')!;
    expect(d.ref).toBe('EC-2026S52-001'); expect(d.date).toBe('2026-12-21'); expect(enteredOn(d)).toBe('2026-12-23');
    expect(whenText(d)).toBe('Semaine 52 (21/12 → 27/12/2026)'); expect(whenText(day)).toBe('21/12/2026');
    expect((await db.inspections.get(h1.id))!.participants).toEqual(['A. Chef']); expect((await db.inspections.get(day.id))!.participants).toEqual([]);
  });
  it('chiffres : chaque tour ne compte que ses fiches', async () => {
    await seed();
    const j = computeStats(await input('jour'), { ...EMPTY_FILTERS, period: 'all' }, '2026-12-23'), h = computeStats(await input('hebdo'), { ...EMPTY_FILTERS, period: 'weekpick' }, '2026-12-23');
    expect([j.totalDeviations, j.inspectionsCount, j.completion, j.criticalDeviations]).toEqual([1, 1, 50, 0]);
    expect([h.totalDeviations, h.inspectionsCount, h.completion, h.criticalDeviations]).toEqual([1, 2, 100, 1]);
    expect(computeStats(await input('hebdo'), { ...EMPTY_FILTERS, period: 'weekpick', week: '2026-12-14' }, '2026-12-23').totalDeviations).toBe(0);
  });
  it('écart hebdomadaire soldé : la date est le jour réel, pas le lundi', async () => {
    const { h1, id } = await seed();
    await resolveDeviation(id, {}); expect((await db.deviations.get(id))!.resolutionDate).toBe('2026-12-23');
    const n = await saveDeviation(h1, { ...dev('Soldé tout de suite'), status: 'resolu' }); expect((await db.deviations.get(n))!.resolutionDate).toBe('2026-12-23');
  });
  it('rapport Excel hebdomadaire : seulement la tour hebdomadaire, colonnes par semaine', async () => {
    await seed();
    const r = await buildWorkbook(await input('hebdo'), { ...EMPTY_FILTERS, period: 'weekpick' }, '', { kind: 'hebdo' });
    expect(r.filename).toBe('IMACAB_Gemba_Walk_Semaine_52_2026.xlsx');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await r.blob.arrayBuffer());
    expect(wb.worksheets.map((s) => s.name)).toEqual(['DASHBOARD', 'ECARTS', 'MACHINES', 'STATISTIQUES', 'PAR SEMAINE', 'INSPECTIONS']);
    expect(wb.getWorksheet('DASHBOARD')!.getCell('B1').value).toBe('RAPPORT GEMBA WALK – SEMAINE 52'); expect(String(wb.getWorksheet('DASHBOARD')!.getCell('A2').value)).toContain('Semaine 52 (21/12 → 27/12/2026)');
    const e = wb.getWorksheet('ECARTS')!; expect(e.actualRowCount).toBe(2);
    expect([e.getCell('B1').value, e.getCell('C1').value, e.getCell('C2').value, e.getCell('E1').value, (e.getCell('E2').value as Date).toISOString().slice(0, 10), e.getCell('I2').value]).toEqual(['Semaine du', 'Semaine', '2026-S52', 'Saisi le', '2026-12-23', 'Zone encombrée']);
    const s = wb.getWorksheet('PAR SEMAINE')!; expect([s.getCell('A2').value, s.getCell('B2').value, s.getCell('E2').value]).toEqual(['2026-S52', 2, 1]);
  });
  it('rapport Excel du suivi journalier : sans le Gemba Walk, ni poste, ni opérateur', async () => {
    await seed();
    const r = await buildWorkbook(await input('jour'), { ...EMPTY_FILTERS, period: 'all' }, 'Toutes les données');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await r.blob.arrayBuffer()); const e = wb.getWorksheet('ECARTS')!;
    expect(r.filename).toBe('IMACAB_Suivi_journalier_2026-12-23.xlsx'); expect(wb.worksheets[4].name).toBe('PAR MOIS');
    expect([e.actualRowCount, e.getCell('B1').value, e.getCell('C1').value, e.getCell('E1').value, e.getCell('H2').value]).toEqual([2, 'Date', 'Mois', 'Machine', 'Sol sale']);
    const all = wb.worksheets.flatMap((w) => { const v: string[] = []; w.eachRow((row) => row.eachCell((c) => v.push(String(c.value)))); return v; }).join('|');
    expect(all).not.toMatch(/op[ée]rateur|\bposte\b|matin|apr[èe]s-midi/i); expect(all).toContain('RAPPORT SUIVI JOURNALIER');
  });
});
