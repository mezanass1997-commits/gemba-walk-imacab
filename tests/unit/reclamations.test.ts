import 'fake-indexeddb/auto';
import { writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { db, onLocalChange, type LocalChange } from '../../src/db';
import { buildBackup, resetAllData, restoreBackup, validateBackup } from '../../src/lib/backup';
import { ANOMALIES, canCreate, canEdit, filterReclamations, jours, METHODES, nextNumero, PRODUCTION, reclStats, sanitizeAnomalies, sanitizeReclamation, serviceFor, SERVICES, situation, TYPES_PROBLEME, VALORISATION, zoneCode } from '../../src/lib/reclamations';
import { addReclPhotos, createReclamation, deleteReclamation, removeReclPhoto, saveSigne, saveTraitement, updateReclamation, type ReclInfo } from '../../src/lib/reclamationRepo';
import { buildReclPresentation, buildReclWorkbook, reclPhotoIds, reclReportFile } from '../../src/lib/reclamationReport';
import { reclFigures } from '../../src/lib/overview';
import { jpegPdf } from '../../src/lib/pdf';
import { setSession } from '../../src/lib/session';
import { EMPTY_FILTERS } from '../../src/lib/stats';
import type { Profile, Reclamation } from '../../src/types';

const T = '2026-12-29', J = 'data:image/jpeg;base64,A';
beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 29, 9, 0) }); await db.open(); onLocalChange(null); await resetAllData(); });
afterEach(() => { vi.useRealTimers(); onLocalChange(null); setSession({ profile: null }); });
const info = (o: Partial<ReclInfo> = {}): ReclInfo => ({ date: T, delai: '2026-12-30', zoneId: 'z1', zoneName: 'EXT', machineId: 'm1', machineCode: '', machineName: 'Gaineuse 3', benne: 'BT-GAINEUSE 3-N1', anomalie: 'Benne non vidée', typeProbleme: 'ramassage', description: '', signalePar: 'Agent', serviceAgit: VALORISATION, action: 'Vider la benne chaque jour.', impact: 'Pas de débordement', ...o });
const mk = (id: string, o: object): Reclamation => sanitizeReclamation({ ...info(), id, ref: 'R-EXT-00' + id, sens: 'vers_dechet', serviceSignale: METHODES, statut: 'en_cours', createdAt: id, ...o })!;
const LIST = [
  mk('1', { date: '2026-12-10', delai: '2026-12-12', photosAvant: ['p1'] }),                                                                              // en retard
  mk('2', { date: '2026-12-20', delai: '2026-12-22', statut: 'traite', traiteLe: '2026-12-21', photosAvant: ['p1'], photosApres: ['p2'], signe: true, actionRealisee: 'Benne vidée', traitePar: VALORISATION }),   // 1 jour, dans le délai
  mk('3', { date: '2026-12-20', delai: '2026-12-21', statut: 'traite', traiteLe: '2026-12-25', anomalie: 'Déchets mélangés', typeProbleme: 'tri', zoneId: 'z2', zoneName: 'SLC', machineId: null, machineName: 'Zone déchets' }),   // 5 jours, hors délai
  mk('4', { sens: 'vers_prod', serviceSignale: VALORISATION, serviceAgit: PRODUCTION, anomalie: 'Déchets non coupés', typeProbleme: 'tri', statut: 'en_cours', date: '2026-11-28', delai: '2026-12-31' })
];

describe('réclamations déchets : règles du classeur', () => {
  it('anomalies : 23, chacune avec un type, une action, un impact et un service connus', () => {
    expect(ANOMALIES).toHaveLength(23); expect(new Set(ANOMALIES.map((a) => a.nom)).size).toBe(23);
    for (const a of ANOMALIES) { expect(TYPES_PROBLEME.some((t) => t.id === a.type)).toBe(true); expect(SERVICES).toContain(a.service); expect(a.action && a.impact).toBeTruthy(); }
    expect(sanitizeAnomalies([{ nom: ' Neuve ', type: '?', service: '?' }, { nom: '' }, null, { nom: 'autre' }])).toEqual([{ nom: 'Neuve', type: 'autre', action: '', impact: '', service: VALORISATION }]); expect(sanitizeAnomalies('x')).toBe(ANOMALIES);
  });
  it('service qui agit : jamais celui qui réclame', () => {
    const of = (nom: string) => ANOMALIES.find((a) => a.nom === nom);
    expect([serviceFor('vers_dechet'), serviceFor('vers_dechet', of('Déchets non coupés')), serviceFor('vers_dechet', of('Benne manquante'))]).toEqual([VALORISATION, VALORISATION, 'Chaudronnerie']);
    expect([serviceFor('vers_prod'), serviceFor('vers_prod', of('Benne non vidée')), serviceFor('vers_prod', of('Déchets mélangés'))]).toEqual([PRODUCTION, PRODUCTION, PRODUCTION]);
  });
  it('situation et jours', () => {
    expect(LIST.map((r) => situation(r, T))).toEqual(['En retard', 'Traité', 'Traité', 'En cours']); expect(situation(mk('5', { delai: T }), T)).toBe('En cours'); expect(LIST.map((r) => jours(r, T))).toEqual([19, 1, 5, 31]);
  });
  it('numéros par zone', () => {
    expect(['EXT', 'CENTRALE PVC', 'DEV-ARM', 'Énergie BT', '', 'Moyenne Tension Longue'].map(zoneCode)).toEqual(['EXT', 'CPVC', 'DEV-ARM', 'EBT', 'ZONE', 'MTLONGUE']);
    expect(nextNumero('EXT', [])).toBe('R-EXT-001'); expect(nextNumero('EXT', [{ ref: 'R-EXT-009' }, { ref: 'R-VIEUX-041' }, { ref: '' }])).toBe('R-EXT-042');
  });
  it('droits : chaque service sa partie, l’auteur sa réclamation', () => {
    const p = (uid: string, role: Profile['role']) => ({ uid, role, name: '', identifiant: '', zones: ['z1'], actif: true }) as Profile, r = mk('6', { createdBy: 'u1' });
    expect([canCreate('vers_dechet', p('u', 'agent')), canCreate('vers_prod', p('u', 'agent')), canCreate('vers_dechet', p('u', 'dechet')), canCreate('vers_prod', p('u', 'dechet')), canCreate('vers_prod', p('u', 'admin'))]).toEqual([true, false, false, true, true]);
    expect([canEdit(r, p('u1', 'agent')), canEdit(r, p('u2', 'dechet')), canEdit({ ...r, statut: 'traite' }, p('u1', 'agent')), canEdit({ ...r, statut: 'traite' }, p('x', 'admin'))]).toEqual([true, false, false, true]);
  });
  it('données mal formées ignorées ou nettoyées', () => {
    expect(sanitizeReclamation({ id: 'x', date: 'hier', anomalie: 'A', sens: 'vers_prod' })).toBeNull(); expect(sanitizeReclamation({ id: 'x', date: T, anomalie: 'A', sens: 'ailleurs' })).toBeNull();
    const r = sanitizeReclamation({ id: 'x', date: T, anomalie: 'A', sens: 'vers_prod', statut: '?', photosAvant: 'non', signe: 'oui', evil: 1 })!; expect(r).toMatchObject({ statut: 'en_cours', photosAvant: [], signe: false, typeProbleme: 'autre' }); expect('evil' in r).toBe(false);
  });
});

describe('indicateurs', () => {
  it('mêmes calculs que la feuille Indicateurs', () => {
    const s = reclStats(LIST, T); expect(s).toMatchObject({ recues: 4, aTraiter: 2, traitees: 2, retard: 1, taux: 50, dansDelai: 50, delaiMoyen: 3, signes: 1 });
    expect(s.parZone.map((g) => [g.label, g.recues, g.traitees])).toEqual([['EXT', 3, 1], ['SLC', 1, 1]]); expect(s.parService.map((g) => g.recues)).toEqual([3, 0, 1, 0, 0, 0]);
    expect(s.parType.find((g) => g.key === 'tri')).toMatchObject({ recues: 2, traitees: 1 }); expect(s.parSignale.map((g) => g.recues)).toEqual([3, 1]); expect(s.parAnomalie[0].label).toBe('Benne non vidée'); expect(s.parMachine.map((g) => g.label)).toEqual(['Gaineuse 3', 'Zone déchets (SLC)']);
    expect(reclStats([], T)).toMatchObject({ recues: 0, taux: null, dansDelai: null, delaiMoyen: null });
  });
  it('filtres et tableau de bord', () => {
    const f = { ...EMPTY_FILTERS, period: 'monthpick' as const, month: '2026-12' }; expect(filterReclamations(LIST, f, T)).toHaveLength(3); expect(filterReclamations(LIST, { ...EMPTY_FILTERS, period: 'all' }, T, 'vers_prod').map((r) => r.id)).toEqual(['4']);
    expect(reclFigures(LIST, { from: '2026-12-21', to: '2026-12-27' })).toEqual({ recues: 0, traitees: 2 });
  });
});

describe('enregistrement', () => {
  it('création, traitement, photos, signature, suppression ; seuls les changements partent au serveur', async () => {
    const id = await createReclamation('vers_dechet', info(), [J, J]), r = (await db.reclamations.get(id))!; expect(r).toMatchObject({ ref: 'R-EXT-001', serviceSignale: METHODES, statut: 'en_cours', signe: false }); expect((await db.photos.get(r.photosAvant[0]))!.zoneId).toBe('z1');
    expect((await db.reclamations.get(await createReclamation('vers_prod', info(), [])))!).toMatchObject({ ref: 'R-EXT-002', serviceSignale: VALORISATION });
    const sent: LocalChange[] = []; onLocalChange((c) => sent.push(c));
    await addReclPhotos(id, 'photosApres', [J, J, J, J, J]); expect((await db.reclamations.get(id))!.photosApres).toHaveLength(4); await expect(addReclPhotos(id, 'photosApres', [J])).rejects.toThrow('4 photos');
    sent.length = 0; await saveTraitement(id, { statut: 'traite', actionRealisee: 'Vidée', traitePar: 'X', traiteLe: '' }); await saveSigne(id, true); await new Promise((x) => setTimeout(x, 20));
    expect((await db.reclamations.get(id))!).toMatchObject({ statut: 'traite', traiteLe: T, signe: true }); expect(sent.flatMap((c) => Object.keys(c.mods!)).filter((k) => !k.startsWith('updated')).sort()).toEqual(['actionRealisee', 'signe', 'statut', 'traiteLe', 'traitePar']);
    await saveTraitement(id, { statut: 'en_cours', actionRealisee: 'Vidée', traitePar: 'X', traiteLe: T }); expect((await db.reclamations.get(id))!.traiteLe).toBe('');
    await expect(updateReclamation(id, info({ zoneId: 'z2' }))).rejects.toThrow('zone'); await updateReclamation(id, info({ benne: 'N2' })); expect((await db.reclamations.get(id))!.benne).toBe('N2');
    await removeReclPhoto(id, 'photosAvant', r.photosAvant[0]); expect(await db.photos.count()).toBe(5); await deleteReclamation(id); expect(await db.photos.count()).toBe(0);
  });
  it('sauvegarde : agent ses zones, service déchet et administrateur tout ; photos remises dans leur zone', async () => {
    await createReclamation('vers_dechet', info(), [J]); await createReclamation('vers_dechet', info({ zoneId: 'z2', zoneName: 'SLC' }), []);
    const as = async (role: Profile['role']) => { setSession({ profile: { uid: 'u', name: '', identifiant: '', role, zones: ['z1'], actif: true } }); return (await buildBackup()).data.reclamations.length; };
    expect([await as('agent'), await as('dechet'), await as('admin')]).toEqual([1, 2, 2]); setSession({ profile: null });
    const b = JSON.parse(JSON.stringify(await buildBackup())); b.data.photos.forEach((p: any) => { delete p.zoneId; }); await resetAllData(); const v = validateBackup(b); expect(v.ok).toBe(true); await restoreBackup(v.backup!, 'merge'); expect(await db.reclamations.count()).toBe(2); expect((await db.photos.toArray())[0].zoneId).toBe('z1');
  });
});

describe('rapports et fiche', () => {
  const F = { ...EMPTY_FILTERS, period: 'all' as const }, PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', photos = new Map([['p1', { dataUrl: PNG, w: 200, h: 100 }], ['p2', { dataUrl: PNG, w: 200, h: 100 }]]);
  it('Excel : mêmes colonnes que le classeur, situation, photos avant et après, indicateurs', async () => {
    const r = await buildReclWorkbook(LIST, F, '', { photos }), buf = Buffer.from(await r.blob.arrayBuffer()); if (process.env.OUT) writeFileSync(process.env.OUT + '/recl.xlsx', buf);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as never); expect(r.filename).toBe('IMACAB_Constat_anomalie_dechet_2026-12-29.xlsx'); expect(wb.worksheets.map((w) => w.name)).toEqual(['Réclamations', 'Indicateurs']);
    const w = wb.getWorksheet('Réclamations')!; expect((w.getRow(5).values as string[]).slice(1)).toEqual(['N°', 'Date', 'Zone', 'Machine ou zone', 'Nom de la benne', 'Anomalie', 'Description', 'Photo', 'Signalé par', 'Service qui signale', 'Service qui agit', 'Action demandée', 'À faire avant', 'Statut', 'Action réalisée', 'Traité par', 'Traité le', 'Photo après', 'Signé en 2 ex.', 'Jours', 'Situation']);
    const rows = [6, 7, 8, 9].map((n) => [w.getCell(n, 1).value, w.getCell(n, 20).value, w.getCell(n, 21).value]); expect(rows).toEqual([['R-EXT-003', 5, 'Traité'], ['R-EXT-002', 1, 'Traité'], ['R-EXT-001', 19, 'En retard'], ['R-EXT-004', 31, 'En cours']]); expect(w.getImages()).toHaveLength(3);
    const i = wb.getWorksheet('Indicateurs')!; expect([4, 5, 6, 7, 8, 9, 10, 11].map((n) => i.getCell(n, 2).value)).toEqual([4, 2, 2, 1, '50 %', '50 %', '3', '25 %']);
  });
  it('PowerPoint : synthèse, Pareto, à traiter, un constat par diapositive', async () => {
    const r = await buildReclPresentation(LIST, F, '', { photos }), buf = Buffer.from(await r.blob.arrayBuffer()); if (process.env.OUT) writeFileSync(process.env.OUT + '/recl.pptx', buf);
    const z = await JSZip.loadAsync(buf), n = (x: string) => parseInt(x.match(/\d+/)![0]), files = Object.keys(z.files).filter((x) => /slides\/slide\d+\.xml$/.test(x)).sort((a, b) => n(a) - n(b)), txt = await Promise.all(files.map(async (x) => (await z.file(x)!.async('string')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')));
    expect(txt).toHaveLength(9); expect(txt[0]).toContain('Rapport Constat anomalie déchet'); expect(txt[4]).toContain('R-EXT-001'); expect(txt[4]).not.toContain('R-EXT-002'); expect(txt[5]).toContain('Benne non vidée'); expect(txt.join(' ')).not.toMatch(/undefined|NaN|null/);
    expect(reclPhotoIds(LIST, 'xlsx')).toHaveLength(3); expect(reclReportFile({ ...F, period: 'monthpick', month: '2026-12' })).toBe('IMACAB_Constat_anomalie_dechet_2026-12');
  });
  it('sans aucun constat : fichiers valides', async () => {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await (await buildReclWorkbook([], F)).blob.arrayBuffer()); expect(wb.worksheets).toHaveLength(2); expect(Object.keys((await JSZip.loadAsync(await (await buildReclPresentation([], F)).blob.arrayBuffer())).files).filter((x) => /slides\/slide\d+\.xml$/.test(x))).toHaveLength(2);
  });
  it('PDF : chaque objet est à l’adresse annoncée', () => {
    const j = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), pdf = Buffer.from(jpegPdf([{ jpeg: j, w: 10, h: 20 }, { jpeg: j, w: 10, h: 20 }], 'Déchet')), s = pdf.toString('latin1'), xref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.startsWith('%PDF-1.4')).toBe(true); expect(s.slice(xref, xref + 4)).toBe('xref'); const at = [...s.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1])); expect(at).toHaveLength(9); at.forEach((o, i) => expect(s.slice(o, o + 8)).toBe(`${i + 1} 0 obj\n`.slice(0, 8))); expect(s).toContain('/Count 2');
  });
});
