import type ExcelJSType from 'exceljs';
import { APP_NAME } from './app';
import type { Reclamation, Sens } from '../types';
import { barsPNG, BORDER, C, colLetter, dataBar, finishWorkbook, placeThumb, sheetHead, stackedPNG, writeTable, xlDate, XLSX_MIME, type Col, type Thumb } from './excel';
import { COL, createDeck, cut, FONT, W } from './deck';
import { fmtJours, fmtTaux, forPareto, jours, lieuOf, PARTIES, plusUrgent, reclStats, situation, STATUTS, type Groupe } from './reclamations';
import { describeRange, monthKeyLabel, resolveRange, type Filters } from './stats';
import { frDate, today } from './utils';

/* Rapports Excel et PowerPoint des constats anomalie déchet, avec les feuilles et les colonnes du classeur « Suivi des réclamations déchets ». */
export const RECL_REPORT = 'Rapport Constat anomalie déchet';
export interface ReclReportOptions { photos?: Map<string, Thumb>; logo?: Thumb | null; }
export function reclReportFile(f: Filters, t = today()): string {
  const from = resolveRange(f, t).from;
  return `IMACAB_Constat_anomalie_dechet_${f.period === 'monthpick' && from ? from.slice(0, 7) : t}`;
}
const MAX_SLIDES = 30;
/** Constats présentés avec leurs photos : ceux à traiter d'abord */
const presentes = (list: Reclamation[]) => [...list].sort((a, b) => Number(a.statut === 'traite') - Number(b.statut === 'traite') || (a.statut === 'traite' ? b.date.localeCompare(a.date) : plusUrgent(a, b))).slice(0, MAX_SLIDES);
/** Photos à charger pour un format */
export function reclPhotoIds(list: Reclamation[], format: 'xlsx' | 'pptx'): { id: string; zoneId: string | null }[] {
  const n = format === 'pptx' ? 2 : 1;
  return (format === 'pptx' ? presentes(list) : list).flatMap((r) => [...r.photosAvant.slice(0, n), ...r.photosApres.slice(0, n)].map((id) => ({ id, zoneId: r.zoneId })));
}
const statut = (r: Reclamation) => STATUTS.find((s) => s.id === r.statut)!.label;
const partie = (sens: Sens | '') => (sens ? `${PARTIES[sens].titre} : ${PARTIES[sens].detail.toLowerCase()}` : 'Les deux parties');

/* ---------- Excel ---------- */
export async function buildReclWorkbook(input: Reclamation[], f: Filters, sens: Sens | '' = '', opts: ReclReportOptions = {}): Promise<{ blob: Blob; filename: string }> {
  const ExcelJS = (await import('exceljs')).default;
  const t = today(), s = reclStats(input, t), sub = `Période : ${describeRange(f, t)}   •   ${partie(sens)}`;
  const wb = new ExcelJS.Workbook(); wb.creator = APP_NAME; wb.created = new Date();
  const solid = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } }) as ExcelJSType.Fill;

  /* 1. Réclamations : une ligne par constat, dans l'ordre des colonnes du classeur */
  const ws = wb.addWorksheet('Réclamations', { views: [{ state: 'frozen', xSplit: 1, ySplit: 5, showGridLines: false }] });
  const fr = 'dd/mm/yyyy';
  const cols: Col[] = [
    { header: 'N°', key: 'ref', width: 16 }, { header: 'Date', key: 'date', width: 12, fmt: fr }, { header: 'Zone', key: 'zoneName', width: 16 }, { header: 'Machine ou zone', key: 'lieu', width: 22 }, { header: 'Nom de la benne', key: 'benne', width: 20 },
    { header: 'Anomalie', key: 'anomalie', width: 28 }, { header: 'Description', key: 'description', width: 34 }, { header: 'Photo', key: 'avant', width: 24, align: 'center' }, { header: 'Signalé par', key: 'signalePar', width: 18 }, { header: 'Service qui signale', key: 'serviceSignale', width: 18 },
    { header: 'Service qui agit', key: 'serviceAgit', width: 18 }, { header: 'Action demandée', key: 'action', width: 34 }, { header: 'À faire avant', key: 'delai', width: 12, fmt: fr },
    { header: 'Statut', key: 'st', width: 11 }, { header: 'Action réalisée', key: 'actionRealisee', width: 34 }, { header: 'Traité par', key: 'traitePar', width: 20 }, { header: 'Traité le', key: 'traiteLe', width: 12, fmt: fr }, { header: 'Photo après', key: 'apres', width: 24, align: 'center' }, { header: 'Signé en 2 ex.', key: 'signe', width: 10, align: 'center' },
    { header: 'Jours', key: 'jours', width: 8, align: 'center' }, { header: 'Situation', key: 'situation', width: 12, align: 'center' }
  ];
  const at = (k: string) => cols.findIndex((c) => c.key === k) + 1;
  sheetHead(wb, ws, RECL_REPORT.toUpperCase(), sub, opts.logo);
  for (const [k1, k2, titre, color] of [['ref', 'delai', 'Réclamation', C.dark], ['st', 'signe', 'Traitement', 'FF1F7A45'], ['jours', 'situation', 'Automatique', 'FF475569']]) {
    ws.mergeCells(4, at(k1), 4, at(k2)); const c = ws.getCell(4, at(k1)); c.value = titre; c.font = { bold: true, color: { argb: color }, size: 12 }; c.fill = solid('FFF1F5F9');
  }
  const photo = (id: string | undefined) => (id ? (opts.photos?.has(id) ? '' : 'Photo non disponible') : '');
  const end = writeTable(ws, cols, s.list.map((r) => ({
    ...r, date: xlDate(r.date), delai: xlDate(r.delai), traiteLe: xlDate(r.traiteLe), lieu: lieuOf(r), avant: photo(r.photosAvant[0]), apres: photo(r.photosApres[0]), st: statut(r), signe: r.signe ? 'Oui' : 'Non', jours: jours(r, t), situation: situation(r, t)
  })), 5);
  ws.getRow(5).height = 34;
  for (let c = at('st'); c <= cols.length; c++) ws.getCell(5, c).fill = solid(c >= at('jours') ? 'FF475569' : 'FF1F7A45');
  s.list.forEach((r, i) => { for (const [k, id] of [['avant', r.photosAvant[0]], ['apres', r.photosApres[0]]] as const) { const th = id && opts.photos?.get(id); if (th) placeThumb(wb, ws, th, i + 5, at(k) - 1); } });
  if (end > 6) { const l = colLetter(at('situation')); (['Traité', 'En retard', 'En cours'] as const).forEach((text, i) => ws.addConditionalFormatting({ ref: `${l}6:${l}${end - 1}`, rules: [{ type: 'containsText', operator: 'containsText', text, priority: i + 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: ['FFDCFCE7', 'FFFECACA', 'FFFEF3C7'][i] } } as any } }] })); }

  /* 2. Indicateurs */
  const wi = wb.addWorksheet('Indicateurs', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.amber } } });
  wi.columns = [{ width: 40 }, ...Array.from({ length: 8 }, () => ({ width: 14 }))];
  sheetHead(wb, wi, 'INDICATEURS DE TRAITEMENT', sub, opts.logo);
  const kp: [string, string | number][] = [['Réclamations reçues', s.recues], ['À traiter', s.aTraiter], ['Traitées', s.traitees], ['En retard', s.retard], ['Taux de traitement', fmtTaux(s.taux)], ['Traitées dans le délai', fmtTaux(s.dansDelai)], ['Délai moyen (jours)', fmtJours(s.delaiMoyen)], ['Constats signés', s.recues ? fmtTaux((s.signes / s.recues) * 100) : '—']];
  let r = 4;
  kp.forEach(([k, v]) => { const a = wi.getCell(r, 1), b = wi.getCell(r, 2); a.value = k; a.font = { bold: true }; a.fill = solid(C.light); a.border = BORDER; b.value = v; b.font = { bold: true, size: 12 }; b.alignment = { horizontal: 'center' }; b.border = BORDER; r++; });
  r++;
  const frac = (v: number | null) => (v === null ? '' : v / 100);
  const table = (titre: string, rows: Groupe[], court = false) => {
    const c: Col[] = [{ header: titre, key: 'label', width: 40 }, { header: 'Reçues', key: 'recues', width: 12 }, { header: 'À traiter', key: 'aTraiter', width: 12 }, { header: 'Traitées', key: 'traitees', width: 12 }, { header: 'En retard', key: 'retard', width: 12 },
      ...(court ? [] : [{ header: 'Taux de traitement', key: 'taux', width: 14, fmt: '0%', align: 'center' }, { header: 'Dans le délai', key: 'dd', width: 14, fmt: '0%', align: 'center' }, { header: 'Délai moyen (jours)', key: 'dm', width: 14, fmt: '0.0', align: 'center' }] as Col[])];
    const from = r + 1; r = writeTable(wi, c, rows.map((g) => ({ ...g, taux: frac(g.taux), dd: frac(g.dansDelai), dm: g.delaiMoyen ?? '' })), r, 1, false); wi.getRow(from - 1).height = court ? 22 : 34; if (rows.length) dataBar(wi, 2, from, r - 1, 'FF2B7DE9', 1 + from); r++;
  };
  table('Par zone', [...s.parZone, { ...s, key: 'total', label: 'Total' }]); table('Par service qui agit', s.parService); table('Par type de problème', s.parType);
  const mois = new Map<string, { recues: number; traitees: number }>(), add = (d: string, k: 'recues' | 'traitees') => { const m = monthKeyLabel(d), g = mois.get(m) ?? { recues: 0, traitees: 0 }; g[k]++; mois.set(m, g); };
  s.list.forEach((x) => { add(x.date, 'recues'); if (x.statut === 'traite') add(x.traiteLe || x.date, 'traitees'); });
  r = writeTable(wi, [{ header: 'Par mois', key: 'mois', width: 40 }, { header: 'Reçues', key: 'recues', width: 12 }, { header: 'Traitées', key: 'traitees', width: 12 }], [...mois].sort(([a], [b]) => a.localeCompare(b)).map(([m, g]) => ({ mois: m, ...g })), r, 1, false) + 1;
  table('Par service qui signale', s.parSignale, true); table('Par anomalie', s.parAnomalie);
  const img = (png: string | null, row: number, n: number) => { if (png) wi.addImage(wb.addImage({ base64: png, extension: 'png' }), { tl: { col: 9.3, row }, ext: { width: 560, height: Math.round((96 + n * 34) * 560 / 720) } }); };
  const z = s.parZone, ty = s.parType, top = s.parAnomalie.slice(0, 10), two = (g: Groupe[]) => g.map((x) => ({ label: x.label, a: x.traitees, b: x.aTraiter }));
  img(stackedPNG('Réclamations par zone', two(z), ['Traitées', 'À traiter'], ['#16a34a', '#dc2626']), 3, z.length);
  img(stackedPNG('Réclamations par type de problème', two(ty), ['Traitées', 'À traiter'], ['#16a34a', '#dc2626']), 15, ty.length);
  const bars = barsPNG('Anomalies les plus fréquentes', top.map((x) => ({ label: x.label, value: x.recues })), '#2b7de9');
  if (bars) wi.addImage(wb.addImage({ base64: bars, extension: 'png' }), { tl: { col: 9.3, row: 31 }, ext: { width: 560, height: Math.round((70 + top.length * 32) * 560 / 720) } });

  finishWorkbook(wb);
  return { blob: new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME }), filename: `${reclReportFile(f, t)}.xlsx` };
}

/* ---------- PowerPoint ---------- */
export async function buildReclPresentation(input: Reclamation[], f: Filters, sens: Sens | '' = '', opts: ReclReportOptions = {}): Promise<{ blob: Blob; filename: string }> {
  const t = today(), s = reclStats(input, t), period = describeRange(f, t);
  const d = await createDeck({ title: `${RECL_REPORT} – ${period}`, cover: RECL_REPORT, period, subtitle: sens ? partie(sens) : 'Réclamations entre les agents 5S, le service déchet et la production', footer: `IMACAB Constat anomalie déchet  ·  ${period}`, logo: opts.logo });
  const { header, framedImage, pill } = d;
  const color = (r: Reclamation) => ({ 'Traité': COL.green, 'En retard': COL.red, 'En cours': 'B45309' })[situation(r, t)];

  /* Synthèse */
  {
    const sl = d.slide();
    header(sl, 'Synthèse de la période', `${period}  ·  ${partie(sens)}`);
    d.tiles(sl, [['Réclamations reçues', String(s.recues), COL.navy], ['À traiter', String(s.aTraiter), 'B45309'], ['Traitées', String(s.traitees), COL.green], ['En retard', String(s.retard), s.retard ? COL.red : COL.green], ['Taux de traitement', fmtTaux(s.taux), COL.blue], ['Délai moyen (jours)', fmtJours(s.delaiMoyen), COL.navy]]);
    if (s.recues) d.donut(sl, 'Réclamations par type de problème', s.parType.filter((x) => x.recues).map((x) => ({ name: x.label, count: x.recues, color: x.color }))); else d.empty(sl, 'Aucune réclamation sur cette période');
    const an = s.parAnomalie[0], m = s.parMachine[0], pts = [`${s.recues} réclamation(s) reçue(s), ${s.traitees} traitée(s).`];
    if (an) pts.push(`Anomalie la plus fréquente : ${an.label} (${an.recues}).`);
    if (m) pts.push(`Machine ou zone la plus concernée : ${m.label} (${m.recues}).`);
    for (const g of s.parService.filter((x) => x.aTraiter)) pts.push(`${g.label} : ${g.aTraiter} à traiter${g.retard ? `, dont ${g.retard} en retard` : ''}.`);
    if (s.dansDelai !== null) pts.push(`Traitées dans le délai : ${fmtTaux(s.dansDelai)}.`);
    pts.push(`Constats signés par les deux services : ${s.signes} sur ${s.recues}.`);
    if (s.recues) d.keyPoints(sl, pts.slice(0, 8));
  }
  d.paretoSlide({ items: forPareto(s.parAnomalie), title: 'Pareto des anomalies', unit: 'anomalie(s)', of: 'des réclamations', noun: ' réclamation(s)', axis: 'Nombre de réclamations', column: 'Anomalie' });
  d.paretoSlide({ items: forPareto(s.parMachine), title: 'Pareto des réclamations par machine', unit: 'machine(s)', of: 'des réclamations', noun: ' réclamation(s)', axis: 'Nombre de réclamations', column: 'Machine' });

  /* À traiter */
  const z = (i: number) => (i % 2 ? { fill: { color: COL.bg } } : {}), todo = s.list.filter((r) => r.statut !== 'traite').sort(plusUrgent);
  d.tableSlides({ title: 'Réclamations à traiter', sub: `${todo.length} réclamation(s), dont ${s.retard} en retard`, head: ['N°', 'Date', 'Machine ou zone', 'Anomalie', 'Service qui agit', 'À faire avant', 'Situation'], colW: [1.6, 1.05, 2.55, 3.33, 1.75, 1.0, 0.85],
    rows: todo.map((r, i) => [{ text: r.ref, options: z(i) }, { text: frDate(r.date), options: z(i) }, { text: cut(r.machineId ? lieuOf(r) : `${r.machineName} (${r.zoneName})`, 32), options: { ...z(i), bold: true } }, { text: cut(r.anomalie, 48), options: z(i) }, { text: r.serviceAgit, options: z(i) }, { text: frDate(r.delai), options: z(i) }, { text: situation(r, t), options: { ...z(i), bold: true, color: color(r) } }]),
    more: (n) => `… et ${n} autre(s) réclamation(s) : voir le rapport Excel.` });

  /* Un constat par diapositive : avant / après */
  for (const r of presentes(s.list)) {
    const sl = d.slide(), av = r.photosAvant.slice(0, 2), ap = r.photosApres.slice(0, 2);
    header(sl, cut(r.anomalie, 52), [r.ref, lieuOf(r), r.zoneName, frDate(r.date)].filter(Boolean).join('  ·  '));
    ([['Avant', av], ['Après traitement', ap]] as const).forEach(([titre, l], k) => {
      const x = 0.6 + k * 3.65, w = 3.5; sl.addText(titre, { x, y: 1.4, w, h: 0.3, fontFace: FONT, fontSize: 13, bold: true, color: k ? COL.green : COL.red, align: 'center', margin: 0 } as any);
      const n = Math.max(1, l.length), h = (5.1 - 0.12 * (n - 1)) / n;
      for (let i = 0; i < n; i++) framedImage(sl, l[i] ? opts.photos?.get(l[i]) : undefined, x, 1.75 + i * (h + 0.12), w, h, l[i] ? 'Photo non disponible' : 'Pas de photo');
    });
    const x = 7.95, w = W - 0.6 - x, line = (k: string, v: string) => (v ? [{ text: `${k} : `, options: { bold: true, color: COL.grey } }, { text: v, options: { color: COL.ink, breakLine: true } }] : []);
    pill(sl, situation(r, t), x, 1.45, 1.3, color(r)); pill(sl, `→ ${r.serviceAgit}`, x + 1.45, 1.45, 2.5, COL.navy);
    sl.addText([...(r.description ? [{ text: cut(r.description, 260), options: { color: COL.ink, breakLine: true } }] : []), ...line('Benne', cut(r.benne, 40)), ...line('Signalé par', cut(`${r.signalePar} (${r.serviceSignale})`, 60)), ...line('Action demandée', cut(r.action, 180)), ...line('Impact attendu', cut(r.impact, 90)), ...line('À faire avant le', frDate(r.delai)),
      ...line('Action réalisée', cut(r.actionRealisee, 220) || (r.statut === 'traite' ? '—' : 'en attente')), ...line('Traité par', cut(r.traitePar, 50)), ...line('Traité le', r.traiteLe ? frDate(r.traiteLe) : ''), ...line('Fiche signée', r.signe ? 'oui' : 'non')] as any,
      { x, y: 1.95, w, h: 4.9, fontFace: FONT, fontSize: 12.5, valign: 'top', margin: 0, paraSpaceAfter: 4 } as any);
  }
  return { blob: await d.write(), filename: `${reclReportFile(f, t)}.pptx` };
}
