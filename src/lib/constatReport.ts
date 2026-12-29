import { APP_NAME } from './app';
import type { Constat, WasteAction } from '../types';
import { constatProgress, constatStatusLabel, decided, isLate, machineOf, typesText } from './constats';
import { byCount, byKg, constatStats, filterConstats, fmtKg, type ConstatStats } from './constatStats';
import { barsPNG, BORDER, C, colLetter, dataBar, donutPNG, finishWorkbook, frac, placeThumb, sheetHead, writeTable, xlDate, XLSX_MIME, type Col, type Thumb } from './excel';
import { COL, createDeck, cut, FONT, W } from './deck';
import { describeRange, monthKeyLabel, resolveRange, type Filters } from './stats';
import { frDate, pct as share, today } from './utils';

/* Rapports Excel et PowerPoint des constats d'anomalie, générés sur l'appareil. */
export const CONSTAT_REPORT = 'Rapport Constat anomalie déchet';
export interface ConstatReportOptions { photos?: Map<string, Thumb>; logo?: Thumb | null; }
export function constatReportFile(f: Filters, todayStr = today()): string {
  const from = resolveRange(f, todayStr).from;
  return `IMACAB_Constat_anomalie_dechet_${f.period === 'monthpick' && from ? from.slice(0, 7) : todayStr}`;
}
const MAX_XL_PHOTOS = 3, MAX_SLIDES = 30, SLIDE_PHOTOS = 4;
/** Constats présentés avec leurs photos : en cours d'abord */
const withPhotos = (s: ConstatStats) => [...s.list].filter((c) => c.photoIds.length).sort((a, b) => Number(a.status === 'solde') - Number(b.status === 'solde')).slice(0, MAX_SLIDES);
/** Photos à charger pour un format */
export function constatPhotoIds(list: Constat[], format: 'xlsx' | 'pptx'): { id: string; zoneId: string | null }[] {
  const src = format === 'pptx' ? withPhotos(constatStats(list)) : list, n = format === 'pptx' ? SLIDE_PHOTOS : MAX_XL_PHOTOS;
  return src.flatMap((c) => c.photoIds.slice(0, n).map((id) => ({ id, zoneId: c.zoneId })));
}
const etat = (a: WasteAction, t: string) => (a.etat === 'solde' ? 'Soldé' : isLate(a, t) ? 'En retard' : 'En cours');
const typeShare = (s: ConstatStats) => s.byType.filter((t) => t.constats > 0).map((t) => ({ name: t.label, count: t.constats, pct: share(t.constats, s.total), color: t.color }));

/* ---------- Excel ---------- */
export async function buildConstatWorkbook(constats: Constat[], f: Filters, opts: ConstatReportOptions = {}): Promise<{ blob: Blob; filename: string }> {
  const ExcelJS = (await import('exceljs')).default;
  const t = today(), s = constatStats(filterConstats(constats, f, t), t);
  const wb = new ExcelJS.Workbook(); wb.creator = APP_NAME; wb.created = new Date();

  /* 1. SYNTHESE */
  const ws = wb.addWorksheet('SYNTHESE', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.amber } } });
  ws.columns = [{ width: 40 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }];
  sheetHead(wb, ws, CONSTAT_REPORT.toUpperCase(), `Période : ${describeRange(f, t)}`, opts.logo);
  let r = 4;
  const section = (title: string) => {
    ws.mergeCells(`A${r}:I${r}`); const c = ws.getCell(`A${r}`); c.value = title; c.font = { bold: true, size: 13, color: { argb: C.blue } };
    c.border = { bottom: { style: 'medium', color: { argb: C.blue } } }; r += 1;
  };
  section('INDICATEURS CLÉS');
  for (const [label, value, fmt] of [['Constats', s.total], ['Déchet constaté (kg)', s.kg, '#,##0.##'], ['Constats en cours', s.open], ['Constats soldés', s.solved], ['Décisions à prendre', s.waiting],
    ['Actions', s.actions.total], ['Actions soldées', s.actions.done], ['Actions en retard', s.actions.late], ['Constats sans quantité', s.withoutKg]] as [string, number, string?][]) {
    const a = ws.getCell(`A${r}`), b = ws.getCell(`B${r}`);
    a.value = label; a.font = { bold: true }; a.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.light } }; a.border = BORDER;
    b.value = value; b.border = BORDER; b.font = { bold: true, size: 12 }; b.alignment = { horizontal: 'center' }; if (fmt) b.numFmt = fmt; r++;
  }
  const donut = donutPNG('Constats par type de déchet', typeShare(s), s.total, 'constats');
  if (donut) ws.addImage(wb.addImage({ base64: donut, extension: 'png' }), { tl: { col: 3.15, row: 3.4 }, ext: { width: 400, height: 222 } });
  r = Math.max(r + 1, 17);
  section('PAR TYPE DE DÉCHET');
  const typeRow = r + 1;
  r = writeTable(ws, [{ header: 'Type', key: 'label', width: 40 }, { header: 'Constats', key: 'constats', width: 12 }, { header: '% des constats', key: 'part', width: 14, fmt: '0.0%' }, { header: 'Déchet (kg)', key: 'kg', width: 14, fmt: '#,##0.##' }, { header: 'En cours', key: 'open', width: 12 }],
    s.byType.map((x) => ({ ...x, part: frac(share(x.constats, s.total)) })), r, 1, false);
  dataBar(ws, 2, typeRow, r - 1, 'FF2B7DE9', 1);
  ws.mergeCells(`A${r}:I${r}`); ws.getCell(`A${r}`).value = 'Un constat à plusieurs types compte dans chacun, avec toute sa quantité.'; ws.getCell(`A${r}`).font = { italic: true, size: 9, color: { argb: 'FF64748B' } }; r += 2;
  section('DÉCISIONS DE LA PRODUCTION');
  r = writeTable(ws, [{ header: 'Décision', key: 'label', width: 40 }, { header: 'Constats', key: 'constats', width: 12 }, { header: 'À traiter (kg)', key: 'kg', width: 14, fmt: '#,##0.##' }], s.byDecision, r, 1, false) + 1;
  const top = (s.kg > 0 ? s.byMachine.filter((m) => m.kg > 0) : s.byMachine).slice(0, 10);
  const bars = barsPNG(s.kg > 0 ? 'Machines – déchet constaté (kg)' : 'Machines – nombre de constats', top.map((m) => (s.kg > 0 ? { label: m.full, value: m.kg, text: fmtKg(m.kg) } : { label: m.full, value: m.constats })), '#d97706');
  if (bars) ws.addImage(wb.addImage({ base64: bars, extension: 'png' }), { tl: { col: 0, row: r }, ext: { width: 600, height: Math.round((70 + top.length * 32) * 600 / 720) } });

  /* 2. CONSTATS */
  const wc = wb.addWorksheet('CONSTATS', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  const nPhotos = Math.min(MAX_XL_PHOTOS, Math.max(1, ...s.list.map((c) => c.photoIds.length)));
  const cols: Col[] = [
    { header: 'N° constat', key: 'ref', width: 18 }, { header: 'Date', key: 'date', width: 12, fmt: 'dd/mm/yyyy' }, { header: 'Mois', key: 'mois', width: 17 }, { header: 'Heure', key: 'time', width: 8 },
    { header: 'Machine / Emplacement', key: 'machine', width: 26 }, { header: 'Zone', key: 'zoneName', width: 14 }, { header: 'Type de déchet', key: 'types', width: 18 }, { header: 'Quantité (kg)', key: 'quantite', width: 12, fmt: '#,##0.##', align: 'center' },
    { header: 'Statut', key: 'st', width: 11 }, { header: 'Soldé le', key: 'soldeLe', width: 12, fmt: 'dd/mm/yyyy' }, { header: 'Description', key: 'description', width: 40 }, { header: 'Article / Spécification', key: 'article', width: 20 }, { header: 'N° OF / lot', key: 'lot', width: 14 },
    { header: 'N° contenaire', key: 'contenaire', width: 14 }, { header: 'Décision', key: 'decision', width: 18 }, { header: 'Quantité à traiter (kg)', key: 'qteTraiter', width: 13, fmt: '#,##0.##', align: 'center' }, { header: 'Description de la décision', key: 'decisionNote', width: 32 },
    { header: 'Responsable Production', key: 'resp', width: 24 }, { header: 'Directeur Production', key: 'dir', width: 24 }, { header: 'Actions soldées', key: 'act', width: 12, align: 'center' }, { header: 'Résultats', key: 'resultats', width: 32 }, { header: 'Objectif / Norme', key: 'objectif', width: 22 },
    { header: 'Validation', key: 'valid', width: 28 }, { header: 'Saisi par', key: 'createdByName', width: 18 },
    ...Array.from({ length: nPhotos }, (_, i): Col => ({ header: nPhotos > 1 ? `Photo ${i + 1}` : 'Photo', key: `photo${i}`, width: 24, align: 'center' }))
  ];
  const who = (n: string, d: string) => (n ? `${n}${d ? ` (${frDate(d)})` : ''}` : '');
  const end = writeTable(wc, cols, s.list.map((c) => {
    const p = constatProgress(c, t);
    return { ...c, date: xlDate(c.date), mois: monthKeyLabel(c.date), machine: machineOf(c), types: typesText(c), st: constatStatusLabel(c.status), soldeLe: xlDate(c.soldeLe), decision: decided(c) ? c.decision.join(', ') : 'À prendre',
      resp: who(c.decRespNom, c.decRespDate), dir: who(c.decDirNom, c.decDirDate), act: p.total ? `${p.done} / ${p.total}` : '—', valid: [who(c.valRespNom, c.valRespDate), who(c.valDirNom, c.valDirDate)].filter(Boolean).join(' ; '),
      ...Object.fromEntries(Array.from({ length: nPhotos }, (_, i) => [`photo${i}`, c.photoIds[i] ? (opts.photos?.has(c.photoIds[i]) ? '' : 'Photo non disponible') : i ? '' : '—'])) };
  }));
  const idx = (key: string) => cols.findIndex((c) => c.key === key);
  s.list.forEach((c, i) => c.photoIds.slice(0, nPhotos).forEach((id, k) => { const th = opts.photos?.get(id); if (th) placeThumb(wb, wc, th, i + 1, idx('photo0') + k); }));
  const fill = (argb: string) => ({ fill: { type: 'pattern', pattern: 'solid', bgColor: { argb } } as any });
  const rule = (w: typeof wc, col: number, last: number, text: string, color: string, priority: number) => { if (last >= 2) w.addConditionalFormatting({ ref: `${colLetter(col)}2:${colLetter(col)}${last}`, rules: [{ type: 'containsText', operator: 'containsText', text, priority, style: fill(color) } as any] }); };
  rule(wc, idx('st') + 1, end - 1, 'Soldé', 'FFDCFCE7', 1); rule(wc, idx('st') + 1, end - 1, 'En cours', 'FFFEF3C7', 2); rule(wc, idx('decision') + 1, end - 1, 'À prendre', 'FFFEF3C7', 3);

  /* 3. ACTIONS */
  const wa = wb.addWorksheet('ACTIONS', { views: [{ state: 'frozen', ySplit: 1 }] });
  const aEnd = writeTable(wa, [
    { header: 'N° constat', key: 'ref', width: 18 }, { header: 'Machine / Emplacement', key: 'machine', width: 26 }, { header: 'Plan', key: 'plan', width: 15 }, { header: 'Cause', key: 'cause', width: 30 }, { header: 'Action', key: 'action', width: 42 },
    { header: 'Responsable', key: 'responsable', width: 20 }, { header: 'Délai', key: 'delai', width: 12, fmt: 'dd/mm/yyyy' }, { header: 'État', key: 'etat', width: 12 }, { header: 'Soldée le', key: 'soldeLe', width: 12, fmt: 'dd/mm/yyyy' }
  ], s.actions.rows.map(({ constat: c, kind, a }) => ({ ref: c.ref, machine: machineOf(c), plan: kind === 'finales' ? 'Action finale' : 'Plan d’action', cause: a.cause, action: a.action, responsable: a.responsable, delai: xlDate(a.delai), etat: etat(a, t), soldeLe: xlDate(a.soldeLe) })));
  rule(wa, 8, aEnd - 1, 'Soldé', 'FFDCFCE7', 1); rule(wa, 8, aEnd - 1, 'En retard', 'FFFECACA', 2); rule(wa, 8, aEnd - 1, 'En cours', 'FFFEF3C7', 3);

  /* 4. MACHINES */
  const wm = wb.addWorksheet('MACHINES', { views: [{ state: 'frozen', ySplit: 1 }] });
  const mEnd = writeTable(wm, [{ header: 'Machine / Emplacement', key: 'full', width: 34 }, { header: 'Constats', key: 'constats', width: 12 }, { header: 'Déchet (kg)', key: 'kg', width: 14, fmt: '#,##0.##' }, { header: '% du déchet', key: 'part', width: 13, fmt: '0.0%' }, { header: 'En cours', key: 'open', width: 12 }],
    s.byMachine.map((m) => ({ ...m, part: frac(share(m.kg, s.kg)) })));
  dataBar(wm, 3, 2, mEnd - 1, 'FFD97706', 1);

  /* 5. PAR MOIS */
  const wo = wb.addWorksheet('PAR MOIS', { views: [{ state: 'frozen', ySplit: 1 }] });
  const months = new Map<string, Constat[]>(); s.list.forEach((c) => { const k = monthKeyLabel(c.date); months.set(k, [...(months.get(k) ?? []), c]); });
  writeTable(wo, [{ header: 'Mois', key: 'mois', width: 20, align: 'left' }, { header: 'Constats', key: 'n', width: 12 }, { header: 'Déchet (kg)', key: 'kg', width: 14, fmt: '#,##0.##' }, { header: 'En cours', key: 'open', width: 12 }, { header: 'Soldés', key: 'solved', width: 12 }, { header: 'Actions', key: 'actions', width: 12 }, { header: 'Actions soldées', key: 'done', width: 12 }],
    [...months.keys()].sort().map((k) => { const m = constatStats(months.get(k)!, t); return { mois: k, n: m.total, kg: m.kg, open: m.open, solved: m.solved, actions: m.actions.total, done: m.actions.done }; }));

  finishWorkbook(wb);
  return { blob: new Blob([await wb.xlsx.writeBuffer()], { type: XLSX_MIME }), filename: `${constatReportFile(f, t)}.xlsx` };
}

/* ---------- PowerPoint ---------- */
export async function buildConstatPresentation(constats: Constat[], f: Filters, opts: ConstatReportOptions = {}): Promise<{ blob: Blob; filename: string }> {
  const t = today(), s = constatStats(filterConstats(constats, f, t), t), period = describeRange(f, t);
  const d = await createDeck({ title: `${CONSTAT_REPORT} – ${period}`, cover: CONSTAT_REPORT, period, subtitle: 'Déchets de production : constats, décisions et actions', footer: `IMACAB Constat anomalie déchet  ·  ${period}`, logo: opts.logo });
  const { header, framedImage, pill } = d;
  const lateColor = (v: string) => (v === 'En retard' ? COL.red : v === 'Soldé' ? COL.green : 'B45309');

  /* Synthèse */
  {
    const sl = d.slide();
    header(sl, 'Synthèse de la période', `${period}  ·  ${s.total} constat(s)`);
    d.tiles(sl, [['Constats', String(s.total), COL.navy], ['Déchet constaté', fmtKg(s.kg), 'B45309'], ['En cours', String(s.open), COL.blue], ['Soldés', String(s.solved), COL.green], ['Décisions à prendre', String(s.waiting), s.waiting ? 'B45309' : COL.green], ['Actions en retard', String(s.actions.late), s.actions.late ? COL.red : COL.green]]);
    if (s.total) d.donut(sl, 'Constats par type de déchet', typeShare(s)); else d.empty(sl, 'Aucun constat sur cette période');
    const type = [...s.byType].sort((a, b) => b.constats - a.constats)[0], m = s.byMachine[0], pts = [`${s.total} constat(s), ${fmtKg(s.kg)} de déchet.`];
    if (type?.constats) pts.push(`Type le plus fréquent : ${type.label} (${type.constats} constat(s)).`);
    if (m) pts.push(`Machine la plus concernée : ${m.full} (${m.kg > 0 ? fmtKg(m.kg) : `${m.constats} constat(s)`}).`);
    const dec = s.byDecision.filter((x) => x.constats); if (dec.length) pts.push(`Décisions : ${dec.map((x) => `${x.label} (${x.constats})`).join(', ')}.`);
    if (s.waiting) pts.push(`${s.waiting} constat(s) en attente de décision.`);
    if (s.actions.total) pts.push(`Actions soldées : ${s.actions.done} sur ${s.actions.total}${s.actions.late ? `, dont ${s.actions.late} en retard à relancer` : ''}.`);
    if (s.withoutKg) pts.push(`${s.withoutKg} constat(s) sans quantité saisie.`);
    if (s.total) d.keyPoints(sl, pts);
  }
  /* Pareto */
  if (s.kg > 0) d.paretoSlide({ items: byKg(s.byMachine), title: 'Pareto du déchet par machine', unit: 'machine(s)', of: 'du déchet', noun: ' de déchet', axis: 'Déchet (kg)', column: 'Machine', value: 'kg', fmt: fmtKg });
  else d.paretoSlide({ items: byCount(s.byMachine), title: 'Pareto des constats par machine', unit: 'machine(s)', of: 'des constats', noun: ' constat(s)', axis: 'Nombre de constats', column: 'Machine' });
  d.paretoSlide({ items: byCount(s.byType), title: 'Pareto des constats par type de déchet', unit: 'type(s)', of: 'des constats', noun: ' constat(s), un constat à plusieurs types comptant dans chacun', axis: 'Nombre de constats', column: 'Type' });

  const z = (i: number) => (i % 2 ? { fill: { color: COL.bg } } : {});
  /* Constats */
  d.tableSlides({ title: 'Constats de la période', sub: `${s.total} constat(s), du plus récent au plus ancien`, head: ['N°', 'Date', 'Machine', 'Type', 'Quantité', 'Décision', 'Actions', 'Statut'], colW: [1.75, 1.05, 2.6, 1.75, 1.15, 1.95, 0.85, 1.03],
    rows: s.list.map((c, i) => { const p = constatProgress(c, t); return [{ text: c.ref, options: z(i) }, { text: frDate(c.date), options: z(i) }, { text: cut(machineOf(c), 30), options: { ...z(i), bold: true } }, { text: cut(typesText(c), 24), options: z(i) }, { text: c.quantite === null ? '—' : fmtKg(c.quantite), options: z(i) },
      { text: decided(c) ? cut(c.decision.join(', '), 26) : 'À prendre', options: { ...z(i), ...(decided(c) ? {} : { bold: true, color: 'B45309' }) } }, { text: p.total ? `${p.done}/${p.total}` : '—', options: { ...z(i), align: 'center' } }, { text: constatStatusLabel(c.status), options: { ...z(i), bold: true, color: c.status === 'solde' ? COL.green : 'B45309' } }]; }),
    more: (n) => `… et ${n} autre(s) constat(s) : voir le rapport Excel (feuille CONSTATS).` });
  /* Actions */
  const todo = s.actions.rows.filter((x) => x.a.etat !== 'solde');
  d.tableSlides({ title: 'Actions à solder', sub: `${todo.length} action(s) en cours, dont ${s.actions.late} en retard`, head: ['Action', 'Machine', 'N° constat', 'Responsable', 'Délai', 'État'], colW: [4.6, 2.45, 1.75, 1.55, 1.05, 0.73],
    rows: todo.map(({ constat: c, a }, i) => { const e = etat(a, t); return [{ text: cut(a.action || `Cause : ${a.cause}`, 90), options: { ...z(i), bold: true } }, { text: cut(machineOf(c), 28), options: z(i) }, { text: c.ref, options: z(i) }, { text: cut(a.responsable || '—', 20), options: z(i) }, { text: frDate(a.delai) || '—', options: z(i) }, { text: e === 'En retard' ? 'Retard' : e, options: { ...z(i), bold: true, color: lateColor(e) } }]; }),
    more: (n) => `… et ${n} autre(s) action(s) : voir le rapport Excel (feuille ACTIONS).` });
  /* Un constat par diapositive, avec ses photos */
  for (const c of withPhotos(s)) {
    const sl = d.slide(), ph = c.photoIds.slice(0, SLIDE_PHOTOS), p = constatProgress(c, t);
    header(sl, cut(`${machineOf(c)} – ${typesText(c) || 'déchet'}`, 58), [c.ref, `${frDate(c.date)}${c.time ? ` à ${c.time}` : ''}`, c.zoneName].filter(Boolean).join('  ·  '));
    const X = 0.6, Y = 1.45, BW = 7.1, BH = 5.4, G = 0.12, cols = ph.length > 1 ? 2 : 1, lines = ph.length > 2 ? 2 : 1;
    ph.forEach((id, i) => { const w = (BW - G * (cols - 1)) / cols, h = (BH - G * (lines - 1)) / lines; framedImage(sl, opts.photos?.get(id), X + (i % cols) * (w + G), Y + Math.floor(i / cols) * (h + G), w, h, 'Photo non disponible'); });
    const x = 7.95, w = W - 0.6 - x;
    pill(sl, constatStatusLabel(c.status), x, 1.45, 1.2, c.status === 'solde' ? COL.green : 'B45309');
    pill(sl, c.quantite === null ? 'Quantité non saisie' : fmtKg(c.quantite), x + 1.35, 1.45, 2.0, COL.navy);
    const line = (k: string, v: string) => (v ? [{ text: `${k} : `, options: { bold: true, color: COL.grey } }, { text: v, options: { color: COL.ink, breakLine: true } }] : []);
    const open = [...c.actions, ...c.finales].filter((a) => a.etat !== 'solde');
    sl.addText([
      { text: cut(c.description || 'Pas de description.', 320), options: { color: COL.ink, breakLine: true } }, { text: ' ', options: { fontSize: 6, breakLine: true } },
      ...line('Article', cut(c.article, 40)), ...line('N° OF / lot', cut(c.lot, 40)),
      ...line('Décision', decided(c) ? `${c.decision.join(', ')}${c.qteTraiter !== null ? ` (${fmtKg(c.qteTraiter)})` : ''}` : 'à prendre'), ...line('Responsable Production', cut(c.decRespNom, 40)), ...line('Directeur Production', cut(c.decDirNom, 40)),
      ...line('Actions soldées', p.total ? `${p.done} sur ${p.total}` : 'aucune action'),
      ...open.slice(0, 5).map((a) => ({ text: cut(`${a.action || a.cause}${a.responsable ? ` – ${a.responsable}` : ''}${a.delai ? ` (${frDate(a.delai)})` : ''}`, 95), options: { bullet: { code: '25A0' }, color: isLate(a, t) ? COL.red : COL.ink } })),
      ...line('Résultats', cut(c.resultats, 160))
    ] as any, { x, y: 1.95, w, h: 4.9, fontFace: FONT, fontSize: 12.5, valign: 'top', margin: 0, paraSpaceAfter: 4 } as any);
  }
  return { blob: await d.write(), filename: `${constatReportFile(f, t)}.pptx` };
}
