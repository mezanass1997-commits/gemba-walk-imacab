import { writeFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { sanitizeConstat } from '../../src/lib/constats';
import { constatStats, filterConstats } from '../../src/lib/constatStats';
import { buildConstatPresentation, buildConstatWorkbook, constatPhotoIds, constatReportFile } from '../../src/lib/constatReport';
import { buckets, constatSeries, tourSeries, trend } from '../../src/lib/overview';
import { EMPTY_FILTERS } from '../../src/lib/stats';
import type { Constat, Deviation, Inspection, Machine } from '../../src/types';

const T = '2026-12-29';
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 29, 9, 0) }); });
afterEach(() => { vi.useRealTimers(); });
const act = (id: string, delai: string, etat = 'en_cours', responsable = 'Resp A') => ({ id, cause: 'Réglage', action: 'Action ' + id, responsable, delai, etat, soldeLe: etat === 'solde' ? '2026-12-20' : '' });
const mk = (id: string, o: object): Constat => sanitizeConstat({ id, ref: 'CA-' + id, date: '2026-12-15', time: '08:00', machineId: 'm1', machineCode: 'EXT-01', machineName: 'Extrudeuse 1', zoneId: 'z1', zoneName: 'Extrusion', types: ['PVC'], description: 'Purge', ...o })!;
const LIST = [
  mk('1', { quantite: 42.5, photoIds: ['p1', 'p2'], actions: [act('a', '2026-12-20'), act('b', '2027-01-10'), act('c', '', 'solde')] }),
  mk('2', { date: '2026-12-28', quantite: 7.5, types: ['Cuivre', 'PVC'], decision: ['Recycler'], qteTraiter: 7, decRespNom: 'Chef Prod', decRespDate: '2026-12-28', status: 'solde', soldeLe: '2026-12-29', machineId: 'm2', machineCode: '', machineName: 'Armeuse' }),
  mk('3', { date: '2026-11-03', quantite: null, types: ['Autre'], typeAutre: 'Bois', machineId: null, machineCode: '', machineName: 'Zone déchets', zoneId: 'z2' })
];

describe('indicateurs des constats', () => {
  it('quantités, statuts, décisions, actions, groupes', () => {
    const s = constatStats(LIST, T);
    expect([s.total, s.kg, s.open, s.solved, s.waiting, s.withoutKg]).toEqual([3, 50, 2, 1, 2, 1]);
    expect([s.actions.total, s.actions.done, s.actions.open, s.actions.late]).toEqual([3, 1, 2, 1]);
    expect(s.byMachine.map((m) => [m.label, m.constats, m.kg])).toEqual([['EXT-01', 1, 42.5], ['Armeuse', 1, 7.5], ['Zone déchets', 1, 0]]);
    expect(Object.fromEntries(s.byType.map((t) => [t.key, t.constats]))).toEqual({ Cuivre: 1, Aluminium: 0, PVC: 2, 'PR / PE': 0, Câble: 0, Autre: 1 });
    expect(s.byDecision.find((d) => d.label === 'Recycler')).toEqual({ label: 'Recycler', constats: 1, kg: 7 });
  });
  it('filtres : période, zone, machine, statut', () => {
    const n = (o: object) => filterConstats(LIST, { ...EMPTY_FILTERS, period: 'all', ...o }, T).map((c) => c.id);
    expect(n({})).toEqual(['1', '2', '3']); expect(n({ period: 'monthpick', month: '2026-12' })).toEqual(['1', '2']); expect(n({ period: 'week' })).toEqual(['2']);
    expect(n({ status: 'resolu' })).toEqual(['2']); expect(n({ status: 'en_cours' })).toEqual(['1', '3']); expect(n({ zoneId: 'z2' })).toEqual(['3']); expect(n({ machineId: 'm1' })).toEqual(['1']);
  });
});

describe('évolution du tableau de bord', () => {
  it('douze semaines ou douze mois, sans trou', () => {
    const w = buckets('semaine', T), m = buckets('mois', T);
    expect(w).toHaveLength(12); expect(w[11]).toMatchObject({ from: '2026-12-28', to: '2027-01-03', label: 'S53' }); expect(w[0].from).toBe('2026-10-12');
    expect(m).toHaveLength(12); expect(m[0]).toMatchObject({ from: '2026-01-01', to: '2026-01-31', label: 'Jan', full: 'Janvier 2026' }); expect(m[1].to).toBe('2026-02-28'); expect(m[11].to).toBe('2026-12-31');
    expect(new Set(m.map((x) => x.label)).size).toBe(12);
    for (let i = 1; i < 12; i++) expect(new Date(w[i].from + 'T12:00Z').getTime() - new Date(w[i - 1].to + 'T12:00Z').getTime()).toBe(86400000);
  });
  it('constats et écarts comptés dans la bonne période ; soldés à leur date de solde', () => {
    const c = constatSeries(LIST, buckets('mois', T)); expect(c[11]).toMatchObject({ constats: 2, kg: 50 }); expect(c[10]).toMatchObject({ constats: 1, kg: 0 });
    expect(trend(c, (p) => p.kg)).toEqual({ now: 50, diff: 50 });
    const d = (date: string, status = 'en_cours', resolutionDate = '') => ({ date, status, resolutionDate, createdAt: date + 'T08:00:00.000Z' }) as Deviation;
    const i = (machineId: string, date: string, status = 'conforme') => ({ machineId, date, status }) as Inspection;
    const machines = [{ id: 'm1', active: true }, { id: 'm2', active: true }, { id: 'm3', active: false }] as Machine[];
    const s = tourSeries([d('2026-12-28'), d('2026-12-21', 'resolu', '2026-12-29'), d('2026-12-22', 'resolu', '2026-12-23')], [i('m1', '2026-12-28'), i('m1', '2026-12-29'), i('m3', '2026-12-28'), i('m2', '2026-12-28', 'en_cours'), i('m2', '2026-12-21')], machines, buckets('semaine', T));
    expect(s[11]).toMatchObject({ releves: 1, soldes: 1, realisation: 50 }); expect(s[10]).toMatchObject({ releves: 2, soldes: 1, realisation: 50 });
    expect(trend(s, (p) => p.releves)).toEqual({ now: 1, diff: -1 }); expect(trend([], () => 1)).toEqual({ now: 0, diff: 0 });
  });
});

describe('rapports des constats', () => {
  const F = { ...EMPTY_FILTERS, period: 'monthpick' as const, month: '2026-12' };
  const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const photos = new Map([['p1', { dataUrl: px, w: 1, h: 1 }], ['p2', { dataUrl: px, w: 1, h: 1 }]]);
  it('noms de fichiers et photos à charger', () => {
    expect(constatReportFile(F, T)).toBe('IMACAB_Constat_anomalie_2026-12'); expect(constatReportFile({ ...EMPTY_FILTERS, period: 'all' }, T)).toBe('IMACAB_Constat_anomalie_2026-12-29');
    expect(constatPhotoIds(LIST, 'pptx')).toEqual([{ id: 'p1', zoneId: 'z1' }, { id: 'p2', zoneId: 'z1' }]);
  });
  it('Excel : feuilles, constats, actions, retard, mois', async () => {
    const r = await buildConstatWorkbook(LIST, F, { photos }); const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await r.blob.arrayBuffer());
    if (process.env.OUT) writeFileSync(process.env.OUT + '/constats.xlsx', Buffer.from(await r.blob.arrayBuffer()));
    expect(r.filename).toBe('IMACAB_Constat_anomalie_2026-12.xlsx'); expect(wb.worksheets.map((w) => w.name)).toEqual(['SYNTHESE', 'CONSTATS', 'ACTIONS', 'MACHINES', 'PAR MOIS']);
    const s = wb.getWorksheet('SYNTHESE')!; expect(s.getCell('B1').value).toBe('RAPPORT CONSTAT ANOMALIE'); expect([5, 6, 7, 8, 9, 12].map((n) => s.getCell('B' + n).value)).toEqual([2, 50, 1, 1, 1, 1]);
    const c = wb.getWorksheet('CONSTATS')!, head = (c.getRow(1).values as string[]).slice(1); expect(c.actualRowCount).toBe(3); expect(c.getImages()).toHaveLength(2); expect(head.slice(-2)).toEqual(['Photo 1', 'Photo 2']);
    const cell = (row: number, h: string) => c.getRow(row).getCell(head.indexOf(h) + 1).value;
    expect([cell(2, 'N° constat'), cell(2, 'Décision'), cell(2, 'Responsable Production'), cell(2, 'Statut')]).toEqual(['CA-2', 'Recycler', 'Chef Prod (28/12/2026)', 'Soldé']); expect([cell(3, 'Quantité (kg)'), cell(3, 'Décision'), cell(3, 'Actions soldées')]).toEqual([42.5, 'À prendre', '1 / 3']);
    const a = wb.getWorksheet('ACTIONS')!; expect([2, 3, 4].map((n) => [a.getCell('E' + n).value, a.getCell('H' + n).value])).toEqual([['Action a', 'En retard'], ['Action b', 'En cours'], ['Action c', 'Soldé']]);
    expect(wb.getWorksheet('PAR MOIS')!.getCell('C2').value).toBe(50);
  });
  it('Excel et PowerPoint sans aucun constat : fichiers valides', async () => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await (await buildConstatWorkbook([], F)).blob.arrayBuffer()); expect(wb.getWorksheet('CONSTATS')!.actualRowCount).toBe(1);
    const z = await JSZip.loadAsync(await (await buildConstatPresentation([], F)).blob.arrayBuffer()); expect(Object.keys(z.files).filter((f) => /slides\/slide\d+\.xml$/.test(f))).toHaveLength(2);
  });
  it('PowerPoint : synthèse, Pareto, tableaux, un constat avec ses photos', async () => {
    const r = await buildConstatPresentation(LIST, F, { photos }); const buf = Buffer.from(await r.blob.arrayBuffer()); if (process.env.OUT) writeFileSync(process.env.OUT + '/constats.pptx', buf);
    const z = await JSZip.loadAsync(buf), files = Object.keys(z.files).filter((f) => /slides\/slide\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)![0]) - parseInt(b.match(/\d+/)![0]));
    const txt = await Promise.all(files.map(async (f) => (await z.file(f)!.async('string')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));
    expect(r.filename).toBe('IMACAB_Constat_anomalie_2026-12.pptx'); expect(txt).toHaveLength(7);
    expect(txt[0]).toContain('Rapport Constat anomalie'); expect(txt[0]).toContain('Décembre 2026'); expect(txt[1]).toMatch(/50.kg/); expect(txt[2]).toContain('Pareto du déchet par machine'); expect(txt[3]).toContain('type de déchet');
    expect(txt[4]).toContain('CA-2'); expect(txt[4]).not.toContain('CA-3'); expect(txt[5]).toContain('Action a'); expect(txt[5]).not.toContain('Action c'); expect(txt[6]).toContain('EXT-01 – Extrudeuse 1'); expect(txt.join(' ')).not.toMatch(/undefined|NaN|null/);
  });
});
