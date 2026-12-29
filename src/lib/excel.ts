import { APP_NAME, LOGO } from './app';
import type ExcelJSType from 'exceljs';
import type { Category, Deviation, Inspection, Machine, Zone } from '../types';
import { computeStats, describeRange, monthKeyLabel, reportFile, reportTitle, type Filters, type Stats } from './stats';
import { enteredOn, weekKey, type TourKind } from './hebdo';
import { isCritical } from './defaults';
import { statusLabel, SEVERITIES } from './defaults';
import { nowTime, today } from './utils';

export const C = { dark: 'FF2E2A86', blue: 'FF1D64C9', light: 'FFEEF6FF', zebra: 'FFF8FAFC', border: 'FFCBD5E1', white: 'FFFFFFFF', amber: 'FFF59E0B' };
const thin = { style: 'thin' as const, color: { argb: C.border } };
export const BORDER = { top: thin, left: thin, bottom: thin, right: thin };

export type Col = { header: string; key: string; width: number; fmt?: string; align?: 'left' | 'center' | 'right' };

/** Date Excel sans décalage de fuseau */
export const xlDate = (s: string) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const frac = (p: number) => Math.round(p * 10) / 1000; // 25.0 -> 0.25

function styleHeader(row: ExcelJSType.Row) {
  row.height = 22;
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: C.white }, size: 11 };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.dark } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = BORDER;
  });
}

export function writeTable(ws: ExcelJSType.Worksheet, cols: Col[], rows: Record<string, unknown>[], startRow = 1, startCol = 1, autoFilter = true) {
  const header = ws.getRow(startRow);
  cols.forEach((c, i) => {
    header.getCell(startCol + i).value = c.header;
    const col = ws.getColumn(startCol + i);
    if (!col.width || col.width < c.width) col.width = c.width;
  });
  styleHeader(header);
  rows.forEach((r, ri) => {
    const row = ws.getRow(startRow + 1 + ri);
    cols.forEach((c, i) => {
      const cell = row.getCell(startCol + i);
      cell.value = (r[c.key] ?? '') as ExcelJSType.CellValue;
      if (c.fmt) cell.numFmt = c.fmt;
      cell.border = BORDER;
      cell.alignment = { vertical: 'top', horizontal: c.align ?? (typeof r[c.key] === 'number' ? 'center' : 'left'), wrapText: true };
      if (ri % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.zebra } };
    });
  });
  if (autoFilter && cols.length) {
    ws.autoFilter = { from: { row: startRow, column: startCol }, to: { row: startRow + Math.max(rows.length, 1), column: startCol + cols.length - 1 } };
  }
  return startRow + rows.length + 1;
}

export const colLetter = (n: number) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

export function dataBar(ws: ExcelJSType.Worksheet, col: number, from: number, to: number, color: string, priority: number) {
  if (to < from) return;
  ws.addConditionalFormatting({
    ref: `${colLetter(col)}${from}:${colLetter(col)}${to}`,
    rules: [{ type: 'dataBar', priority, cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: color }, gradient: false } as any]
  });
}

/* ---------- Graphiques (images PNG dessinées sur canvas, insérées dans la feuille) ---------- */
function canvasAvailable() { return typeof document !== 'undefined' && !!document.createElement('canvas').getContext; }

export function donutPNG(title: string, rows: { name: string; count: number; pct: number; color: string }[], total: number, unit: string): string | null {
  const sum = rows.reduce((a, x) => a + x.count, 0);
  if (!canvasAvailable() || !sum) return null;
  const W = 720, H = 400, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0f172a'; g.font = 'bold 22px sans-serif'; g.fillText(title, 20, 34);
  const cats = rows.filter((x) => x.count > 0);
  let a = -Math.PI / 2; const cx = 190, cy = 220, R = 140, r = 80;
  for (const k of cats) {
    const s = (k.count / sum) * Math.PI * 2;
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, a, a + s); g.closePath(); g.fillStyle = k.color; g.fill(); a += s;
  }
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  g.fillStyle = '#0f172a'; g.textAlign = 'center'; g.font = 'bold 34px sans-serif'; g.fillText(String(total), cx, cy + 8);
  g.font = '15px sans-serif'; g.fillText(unit, cx, cy + 30); g.textAlign = 'left';
  cats.forEach((k, i) => {
    const y = 80 + i * 32; g.fillStyle = k.color; g.fillRect(370, y - 14, 18, 18);
    g.fillStyle = '#0f172a'; g.font = '16px sans-serif';
    g.fillText(`${k.name} — ${k.count} (${k.pct.toFixed(1).replace('.', ',')} %)`, 398, y);
  });
  return c.toDataURL('image/png');
}

export function barsPNG(title: string, items: { label: string; value: number; text?: string }[], color: string): string | null {
  if (!canvasAvailable() || !items.length || items.every((i) => i.value === 0)) return null;
  const W = 720, rowH = 32, H = 70 + items.length * rowH, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0f172a'; g.font = 'bold 22px sans-serif'; g.fillText(title, 20, 34);
  const max = Math.max(...items.map((i) => i.value), 1);
  items.forEach((it, i) => {
    const y = 60 + i * rowH;
    g.fillStyle = '#334155'; g.font = '15px sans-serif';
    const label = it.label.length > 24 ? it.label.slice(0, 23) + '…' : it.label;
    g.fillText(label, 20, y + 18);
    const w = ((W - 300) * it.value) / max;
    g.fillStyle = color; g.fillRect(230, y + 4, Math.max(w, 2), 20);
    g.fillStyle = '#0f172a'; g.font = 'bold 15px sans-serif'; g.fillText(it.text ?? String(it.value), 238 + w, y + 19);
  });
  return c.toDataURL('image/png');
}

/** Barres empilées à deux séries (ex. traitées / à traiter) */
export function stackedPNG(title: string, items: { label: string; a: number; b: number }[], names: [string, string], colors: [string, string]): string | null {
  if (!canvasAvailable() || !items.length || items.every((i) => !(i.a + i.b))) return null;
  const W = 720, rowH = 34, H = 96 + items.length * rowH, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0f172a'; g.font = 'bold 22px sans-serif'; g.fillText(title, 20, 34);
  names.forEach((n, i) => { const x = 20 + i * 130; g.fillStyle = colors[i]; g.fillRect(x, 50, 14, 14); g.fillStyle = '#334155'; g.font = '14px sans-serif'; g.fillText(n, x + 20, 62); });
  const max = Math.max(...items.map((i) => i.a + i.b));
  items.forEach((it, i) => {
    const y = 82 + i * rowH, k = (W - 350) / max; let x = 280;
    g.fillStyle = '#334155'; g.font = '15px sans-serif'; g.fillText(it.label.length > 32 ? it.label.slice(0, 31) + '…' : it.label, 20, y + 17);
    [it.a, it.b].forEach((v, j) => { if (!v) return; g.fillStyle = colors[j]; g.fillRect(x, y + 3, Math.max(v * k - 2, 2), 20); x += v * k; });
    g.fillStyle = '#0f172a'; g.font = 'bold 15px sans-serif'; g.fillText(String(it.a + it.b), x + 6, y + 18);
  });
  return c.toDataURL('image/png');
}

export interface ExportInput {
  deviations: Deviation[]; inspections: Inspection[]; machines: Machine[]; categories: Category[]; zones: Zone[];
}
/** Vignette d'une photo d'écart (JPEG réduit) et ses dimensions */
export interface Thumb { dataUrl: string; w: number; h: number; }
export interface ExportOptions { photos?: Map<string, Thumb>; logo?: Thumb | null; /** Suivi journalier (défaut) ou Gemba Walk de la semaine */ kind?: TourKind; }

/** Réduit une image (dataURL) pour l'insérer dans Excel sans alourdir le fichier */
export async function makeThumb(dataUrl: string, max = 360): Promise<Thumb | null> {
  if (typeof document === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return { dataUrl: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height };
  } catch { return null; }
}
export async function loadLogo(): Promise<Thumb | null> {
  try {
    const blob = await (await fetch(LOGO)).blob();
    const dataUrl = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
    return { dataUrl, w: img.width, h: img.height };
  } catch { return null; }
}

/** En-tête de la première feuille : logo, titre et période */
export function sheetHead(wb: ExcelJSType.Workbook, ws: ExcelJSType.Worksheet, title: string, sub: string, logo?: Thumb | null) {
  // En-tête : logo IMACAB + titre
  ws.mergeCells('B1:I1');
  const t = ws.getCell('B1'); t.value = title;
  t.font = { bold: true, size: 18, color: { argb: C.dark } };
  t.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }; ws.getRow(1).height = 54;
  for (let c = 1; c <= 9; c++) ws.getRow(1).getCell(c).border = { bottom: { style: 'thick', color: { argb: 'FFD7141A' } } };
  if (logo) {
    const lh = 58, lw = Math.round((logo.w / logo.h) * lh);
    ws.addImage(wb.addImage({ base64: logo.dataUrl, extension: 'png' }), { tl: { col: 0.08, row: 0.08 }, ext: { width: lw, height: lh } });
  } else ws.getCell('A1').value = 'IMACAB';
  ws.mergeCells('A2:I2');
  const st = ws.getCell('A2'); st.value = `${sub}   •   Généré le ${today().split('-').reverse().join('/')} à ${nowTime()}`;
  st.font = { italic: true, color: { argb: 'FF475569' } };
}
/** Pose une vignette au centre d'une cellule (elle suit sa ligne lors du filtrage), proportions conservées */
export function placeThumb(wb: ExcelJSType.Workbook, ws: ExcelJSType.Worksheet, th: Thumb, row: number, col: number) {
  // colonne de 24 caractères ≈ 173 px ; ligne de 120 px ; 1 px = 9525 EMU
  const CELL_W = 173, CELL_H = 120, PAD = 6, EMU = 9525;
  ws.getRow(row + 1).height = CELL_H * 0.75;
  const k = Math.min((CELL_W - PAD * 2) / th.w, (CELL_H - PAD * 2) / th.h), w = th.w * k, h = th.h * k, x = (CELL_W - w) / 2, y = (CELL_H - h) / 2;
  ws.addImage(wb.addImage({ base64: th.dataUrl, extension: 'jpeg' }), {
    tl: { nativeCol: col, nativeColOff: Math.round(x * EMU), nativeRow: row, nativeRowOff: Math.round(y * EMU) },
    br: { nativeCol: col, nativeColOff: Math.round((x + w) * EMU), nativeRow: row, nativeRowOff: Math.round((y + h) * EMU) },
    editAs: 'twoCell'
  } as any);
}
/** Impression : paysage, ajustée à la largeur d'une page */
export function finishWorkbook(wb: ExcelJSType.Workbook) {
  wb.worksheets.forEach((w) => { w.pageSetup = { ...w.pageSetup, orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } }; });
}
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function buildWorkbook(input: ExportInput, filters: Filters, scopeLabel: string, opts: ExportOptions = {}): Promise<{ blob: Blob; filename: string; stats: Stats }> {
  const ExcelJS = (await import('exceljs')).default;
  const todayStr = today();
  const stats = computeStats(input, filters, todayStr);
  // Gemba Walk : une fiche porte la date du lundi ; colonnes « Semaine du », « Semaine » et « Saisi le »
  const hebdo = opts.kind === 'hebdo';
  const groupKey = hebdo ? weekKey : monthKeyLabel;
  const groupName = hebdo ? 'Semaine' : 'Mois';
  const dateName = hebdo ? 'Semaine du' : 'Date';
  const enteredCol: Col[] = hebdo ? [{ header: 'Saisi le', key: 'entered', width: 12, fmt: 'dd/mm/yyyy' }] : [];
  const wb = new ExcelJS.Workbook();
  wb.creator = APP_NAME;
  wb.created = new Date();
  const zoneName = (id: string | null) => input.zones.find((z) => z.id === id)?.name ?? '';

  /* ===== 1. DASHBOARD ===== */
  const ws = wb.addWorksheet('DASHBOARD', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.blue } } });
  ws.columns = [{ width: 40 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 3 }];
  sheetHead(wb, ws, reportTitle(filters, todayStr, opts.kind).toUpperCase(), `Période : ${describeRange(filters, todayStr)}${scopeLabel ? `   •   Périmètre : ${scopeLabel}` : ''}`, opts.logo);

  let r = 4;
  const section = (title: string) => {
    ws.mergeCells(`A${r}:I${r}`);
    const c = ws.getCell(`A${r}`); c.value = title; c.font = { bold: true, size: 13, color: { argb: C.blue } };
    c.border = { bottom: { style: 'medium', color: { argb: C.blue } } }; r += 1;
  };
  section('INDICATEURS CLÉS');
  const kpis: [string, number, string?][] = [
    ['Total machines (actives)', stats.totalMachines],
    ['Machines inspectées', stats.inspectedMachines],
    ["Taux de réalisation de l'inspection", frac(stats.completion), '0.0%'],
    ['Inspections réalisées', stats.inspectionsCount],
    ['Inspections conformes (sans écart)', stats.compliantInspections],
    ['Total écarts', stats.totalDeviations],
    ['Écarts en cours (non soldés)', stats.openDeviations],
    ['Écarts critiques (sévérité ≥ 75 %)', stats.criticalDeviations],
    ['Sévérité moyenne', stats.totalDeviations ? stats.devs.reduce((a, d) => a + Number(d.severity), 0) / stats.totalDeviations / 100 : 0, '0%'],
    ['Écarts soldés', stats.totalDeviations - stats.openDeviations]
  ];
  for (const [label, val, fmt] of kpis) {
    const a = ws.getCell(`A${r}`), b = ws.getCell(`B${r}`);
    a.value = label; a.font = { bold: true }; a.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.light } }; a.border = BORDER;
    b.value = val; b.border = BORDER; b.font = { bold: true, size: 12 }; b.alignment = { horizontal: 'center' };
    if (fmt) b.numFmt = fmt;
    r++;
  }
  const top = stats.byMachine.find((m) => m.total > 0);
  ws.getCell(`A${r}`).value = 'Machine la plus concernée'; ws.getCell(`A${r}`).font = { bold: true };
  ws.getCell(`A${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.light } }; ws.getCell(`A${r}`).border = BORDER;
  ws.mergeCells(`B${r}:D${r}`); ws.getCell(`B${r}`).value = top ? `${top.name} (${top.total} écarts)` : '—'; ws.getCell(`B${r}`).border = BORDER;
  r += 2;

  const imgDonut = donutPNG('Répartition des écarts par catégorie', stats.byCategory, stats.totalDeviations, 'écarts');
  const imgBars = barsPNG('Machines – nombre d\'écarts', stats.byMachine.filter((m) => m.total > 0).slice(0, 10).map((m) => ({ label: m.name, value: m.total })), '#1d64c9');
  if (imgDonut) ws.addImage(wb.addImage({ base64: imgDonut, extension: 'png' }), { tl: { col: 3.15, row: 3.4 }, ext: { width: 450, height: 250 } });

  section('RÉPARTITION PAR CATÉGORIE');
  const catStart = r + 1;
  r = writeTable(ws, [
    { header: 'Catégorie', key: 'name', width: 30 }, { header: 'Écarts', key: 'count', width: 12 },
    { header: '%', key: 'pct', width: 12, fmt: '0.0%' }, { header: 'En cours', key: 'open', width: 12 },
    { header: 'Soldés', key: 'resolved', width: 12 }, { header: 'Critiques', key: 'critical', width: 12 }
  ], stats.byCategory.map((c) => ({ ...c, pct: frac(c.pct) })), r, 1, false);
  dataBar(ws, 3, catStart, r - 1, 'FF2B7DE9', 1);
  r += 1;

  section('RÉPARTITION PAR SÉVÉRITÉ');
  const sevStart = r + 1;
  r = writeTable(ws, [
    { header: 'Sévérité', key: 'label', width: 30 }, { header: 'Écarts', key: 'count', width: 12 }, { header: '%', key: 'pct', width: 12, fmt: '0.0%' }
  ], stats.bySeverity.map((x) => ({ label: SEVERITIES.find((s) => s.id === x.id)!.label, count: x.count, pct: frac(x.pct) })), r, 1, false);
  dataBar(ws, 3, sevStart, r - 1, 'FFF97316', 4);
  r += 1;

  section('CLASSEMENT DES MACHINES (par nombre d\'écarts)');
  const mStart = r + 1;
  r = writeTable(ws, [
    { header: 'Machine', key: 'name', width: 30 }, { header: 'Inspections', key: 'inspections', width: 16 }, { header: 'Total', key: 'total', width: 12 },
    { header: '5S', key: 's5', width: 12 }, { header: 'Prod. NC', key: 'nc', width: 12 }, { header: 'Déchets', key: 'dechets', width: 12 },
    { header: 'Sécurité', key: 'securite', width: 12 }, { header: 'Autres', key: 'autres', width: 12 }, { header: '% du total', key: 'pct', width: 12, fmt: '0.0%' }
  ], stats.byMachine.slice(0, 20).map((m) => ({ ...m, pct: frac(m.pct) })), r, 1, false);
  dataBar(ws, 3, mStart, r - 1, 'FFF59E0B', 2);
  r += 1;
  if (imgBars) {
    const n = Math.min(10, stats.byMachine.filter((m) => m.total > 0).length);
    ws.addImage(wb.addImage({ base64: imgBars, extension: 'png' }), { tl: { col: 0, row: r - 1 }, ext: { width: 600, height: Math.round((70 + n * 32) * 600 / 720) } });
    r += Math.ceil((70 + n * 32) * 600 / 720 / 20) + 1;
  }

  ws.mergeCells(`A${r}:I${r + 1}`);
  const note = ws.getCell(`A${r}`);
  note.value = "Note : les pourcentages représentent la part des écarts enregistrés sur la période, et non un taux de productivité ou de qualité. Comparer les machines en tenant compte du nombre d'inspections.";
  note.alignment = { wrapText: true, vertical: 'top' }; note.font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
  ws.getRow(r).height = 24; ws.getRow(r + 1).height = 24;

  /* ===== 2. ECARTS ===== */
  const we = wb.addWorksheet('ECARTS', { views: [{ state: 'frozen', ySplit: 1 }] });
  const devs = [...stats.devs].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const eCols: Col[] = [
    { header: 'ID', key: 'ref', width: 18 }, { header: dateName, key: 'date', width: 12, fmt: 'dd/mm/yyyy' }, { header: groupName, key: 'mois', width: 17 }, { header: 'Heure', key: 'time', width: 8 },
    ...enteredCol, { header: 'Machine', key: 'machine', width: 24 }, { header: 'Zone', key: 'zoneName', width: 16 },
    { header: 'Catégorie', key: 'categoryName', width: 20 }, { header: 'Titre', key: 'title', width: 28 },
    { header: 'Description', key: 'description', width: 40 }, { header: 'Sévérité', key: 'sev', width: 11, fmt: '0%', align: 'center' }, { header: 'Statut', key: 'st', width: 11 },
    { header: 'Action corrective', key: 'correctiveAction', width: 36 }, { header: 'Responsable', key: 'responsible', width: 18 },
    { header: 'Soldé le', key: 'resolutionDate', width: 14, fmt: 'dd/mm/yyyy' },
    { header: 'Image écart', key: 'img', width: 24, align: 'center' },
    { header: 'Image après', key: 'imgAfter', width: 24, align: 'center' }
  ];
  const eIdx = (key: string) => eCols.findIndex((c) => c.key === key);
  const eEnd = writeTable(we, eCols, devs.map((d) => ({
    ...d, date: xlDate(d.date), entered: xlDate(enteredOn(d)), mois: groupKey(d.date), resolutionDate: xlDate(d.resolutionDate), sev: Number(d.severity) / 100, st: statusLabel(d.status),
    machine: d.machineCode ? `${d.machineCode} – ${d.machineName}` : d.machineName,
    img: d.photoId ? (opts.photos?.get(d.photoId) ? '' : 'Photo non disponible') : '—',
    imgAfter: d.afterPhotoId ? (opts.photos?.get(d.afterPhotoId) ? '' : 'Photo non disponible') : '—'
  })));
  devs.forEach((d, i) => ([[d.photoId, 'img'], [d.afterPhotoId, 'imgAfter']] as const).forEach(([pid, key]) => { const th = pid ? opts.photos?.get(pid) : undefined; if (th) placeThumb(wb, we, th, i + 1, eIdx(key)); }));
  if (devs.length) {
    const fill = (argb: string) => ({ fill: { type: 'pattern', pattern: 'solid', bgColor: { argb } } as any });
    // Sévérité : échelle de couleur vert (0 %) → jaune (50 %) → rouge (100 %)
    we.addConditionalFormatting({ ref: `${colLetter(eIdx('sev') + 1)}2:${colLetter(eIdx('sev') + 1)}${eEnd - 1}`, rules: [
      { type: 'colorScale', priority: 1, cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 0.5 }, { type: 'num', value: 1 }],
        color: [{ argb: 'FFBBF7D0' }, { argb: 'FFFDE68A' }, { argb: 'FFFCA5A5' }] } as any
    ] });
    we.addConditionalFormatting({ ref: `${colLetter(eIdx('st') + 1)}2:${colLetter(eIdx('st') + 1)}${eEnd - 1}`, rules: [
      { type: 'containsText', operator: 'containsText', text: 'Soldé', priority: 4, style: { ...fill('FFDCFCE7'), font: { color: { argb: 'FF166534' } } } } as any,
      { type: 'containsText', operator: 'containsText', text: 'En cours', priority: 6, style: fill('FFFEF3C7') } as any
    ] });
  }

  /* ===== 3. MACHINES ===== */
  const wm = wb.addWorksheet('MACHINES', { views: [{ state: 'frozen', ySplit: 1 }] });
  const mStats = new Map(stats.byMachine.map((m) => [m.machineId, m]));
  const machinesRows = input.machines
    .filter((m) => (!filters.machineId || m.id === filters.machineId) && (!filters.zoneId || m.zoneId === filters.zoneId))
    .map((m) => {
      const s = mStats.get(m.id);
      return { code: m.code, name: m.name, zone: zoneName(m.zoneId), type: m.type, etat: m.active ? 'Active' : 'Inactive', inspections: s?.inspections ?? 0,
        total: s?.total ?? 0, s5: s?.s5 ?? 0, nc: s?.nc ?? 0, dechets: s?.dechets ?? 0, securite: s?.securite ?? 0, autres: s?.autres ?? 0,
        critical: s?.critical ?? 0, pct: frac(s?.pct ?? 0) };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const mEnd = writeTable(wm, [
    { header: 'ID machine', key: 'code', width: 14 }, { header: 'Machine', key: 'name', width: 26 }, { header: 'Zone', key: 'zone', width: 18 },
    { header: 'Type', key: 'type', width: 16 }, { header: 'État', key: 'etat', width: 10 }, { header: 'Inspections', key: 'inspections', width: 12 },
    { header: 'Total écarts', key: 'total', width: 12 }, { header: '5S', key: 's5', width: 8 }, { header: 'Production NC', key: 'nc', width: 14 },
    { header: 'Déchets', key: 'dechets', width: 10 }, { header: 'Sécurité', key: 'securite', width: 10 }, { header: 'Autres écarts', key: 'autres', width: 12 },
    { header: 'Critiques', key: 'critical', width: 10 }, { header: '% du total des écarts', key: 'pct', width: 16, fmt: '0.0%' }
  ], machinesRows);
  dataBar(wm, 14, 2, mEnd - 1, 'FFF59E0B', 1);

  /* ===== 4. STATISTIQUES ===== */
  const ws5 = wb.addWorksheet('STATISTIQUES', { views: [{ state: 'frozen', ySplit: 1 }] });
  const sEnd = writeTable(ws5, [
    { header: 'Catégorie', key: 'name', width: 26 }, { header: 'Total écarts', key: 'count', width: 13 }, { header: 'Pourcentage', key: 'pct', width: 13, fmt: '0.0%' },
    { header: 'Écarts en cours', key: 'open', width: 14 }, { header: 'Écarts soldés', key: 'resolved', width: 14 }, { header: 'Écarts critiques', key: 'critical', width: 15 }
  ], stats.byCategory.map((c) => ({ ...c, pct: frac(c.pct) })));
  const tr = ws5.getRow(sEnd);
  tr.values = ['TOTAL', stats.totalDeviations, stats.totalDeviations ? 1 : 0, stats.openDeviations, stats.totalDeviations - stats.openDeviations, stats.criticalDeviations];
  tr.eachCell((c) => { c.font = { bold: true }; c.border = BORDER; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.light } }; c.alignment = { horizontal: 'center' }; });
  tr.getCell(1).alignment = { horizontal: 'left' }; tr.getCell(3).numFmt = '0.0%';
  dataBar(ws5, 3, 2, sEnd - 1, 'FF2B7DE9', 1);

  /* ===== 5. PAR MOIS (ou PAR SEMAINE) ===== */
  const wmo = wb.addWorksheet(hebdo ? 'PAR SEMAINE' : 'PAR MOIS', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  type MRow = { inspections: number; machines: Set<string>; conformes: number; total: number; open: number; critical: number; sev: number; cats: Map<string, number> };
  const months = new Map<string, MRow>();
  const mrow = (date: string) => {
    const k = groupKey(date);
    let r = months.get(k);
    if (!r) { r = { inspections: 0, machines: new Set(), conformes: 0, total: 0, open: 0, critical: 0, sev: 0, cats: new Map() }; months.set(k, r); }
    return r;
  };
  stats.insps.filter((i) => i.status !== 'en_cours').forEach((i) => { const r = mrow(i.date); r.inspections++; r.machines.add(i.machineId); if (i.status === 'conforme') r.conformes++; });
  stats.devs.forEach((d) => {
    const r = mrow(d.date); r.total++; r.sev += Number(d.severity);
    if (d.status !== 'resolu') r.open++;
    if (isCritical(d.severity)) r.critical++;
    r.cats.set(d.categoryId, (r.cats.get(d.categoryId) ?? 0) + 1);
  });
  const catCols = stats.byCategory.filter((c) => c.count > 0);
  const mKeys = [...months.keys()].sort();
  const moEnd = writeTable(wmo, [
    { header: groupName, key: 'mois', width: 18, align: 'left' }, { header: 'Inspections réalisées', key: 'inspections', width: 13 }, { header: 'Machines inspectées', key: 'machines', width: 13 },
    { header: 'Inspections conformes', key: 'conformes', width: 13 }, { header: 'Total écarts', key: 'total', width: 11 }, { header: 'Écarts en cours', key: 'open', width: 11 },
    { header: 'Écarts soldés', key: 'resolved', width: 11 }, { header: 'Critiques (≥ 75 %)', key: 'critical', width: 12 }, { header: 'Sévérité moyenne', key: 'sev', width: 11, fmt: '0%' },
    ...catCols.map((c) => ({ header: c.name, key: 'c_' + c.id, width: 13 }))
  ], mKeys.map((k) => {
    const r = months.get(k)!;
    return { mois: k, inspections: r.inspections, machines: r.machines.size, conformes: r.conformes, total: r.total, open: r.open, resolved: r.total - r.open,
      critical: r.critical, sev: r.total ? r.sev / r.total / 100 : 0, ...Object.fromEntries(catCols.map((c) => ['c_' + c.id, r.cats.get(c.id) ?? 0])) };
  }));
  if (mKeys.length) {
    const tot = wmo.getRow(moEnd);
    tot.values = ['TOTAL', stats.inspectionsCount, stats.inspectedMachines, stats.compliantInspections, stats.totalDeviations, stats.openDeviations, stats.totalDeviations - stats.openDeviations, stats.criticalDeviations,
      stats.totalDeviations ? stats.devs.reduce((a, d) => a + Number(d.severity), 0) / stats.totalDeviations / 100 : 0, ...catCols.map((c) => c.count)];
    tot.eachCell({ includeEmpty: true }, (c) => { c.font = { bold: true }; c.border = BORDER; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.light } }; c.alignment = { horizontal: 'center' }; });
    tot.getCell(1).alignment = { horizontal: 'left' }; tot.getCell(9).numFmt = '0%';
    dataBar(wmo, 5, 2, moEnd - 1, 'FFF59E0B', 1);
  }

  /* ===== 6. INSPECTIONS ===== */
  const wi = wb.addWorksheet('INSPECTIONS', { views: [{ state: 'frozen', ySplit: 1 }] });
  const devCount = new Map<string, number>();
  input.deviations.forEach((d) => devCount.set(d.inspectionId, (devCount.get(d.inspectionId) ?? 0) + 1));
  const insps = [...stats.insps].sort((a, b) => a.date.localeCompare(b.date) || a.machineName.localeCompare(b.machineName));
  const iCols: Col[] = [
    { header: 'ID inspection', key: 'ref', width: 18 }, { header: dateName, key: 'date', width: 12, fmt: 'dd/mm/yyyy' }, { header: groupName, key: 'mois', width: 17 }, ...enteredCol,
    { header: 'Machine', key: 'machine', width: 26 }, { header: 'Zone', key: 'zoneName', width: 16 },
    { header: "Statut d'inspection", key: 'st', width: 18 }, { header: "Nombre d'écarts", key: 'n', width: 14 },
    { header: 'Participants', key: 'participantsTxt', width: 40 }
  ];
  const iSt = colLetter(iCols.findIndex((c) => c.key === 'st') + 1);
  const iEnd = writeTable(wi, iCols, insps.map((i) => ({
    ...i, date: xlDate(i.date), entered: xlDate(enteredOn(i)), mois: groupKey(i.date), machine: i.machineCode ? `${i.machineCode} – ${i.machineName}` : i.machineName,
    st: i.status === 'conforme' ? 'Conforme' : i.status === 'ecarts' ? 'Avec écarts' : 'En cours', n: devCount.get(i.id) ?? 0,
    participantsTxt: (i.participants ?? []).join(', ')
  })));
  if (insps.length) wi.addConditionalFormatting({ ref: `${iSt}2:${iSt}${iEnd - 1}`, rules: [
    { type: 'containsText', operator: 'containsText', text: 'Conforme', priority: 1, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } } } } as any,
    { type: 'containsText', operator: 'containsText', text: 'Avec écarts', priority: 2, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEF3C7' } } } } as any
  ] });

  finishWorkbook(wb);
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: XLSX_MIME });
  return { blob, filename: `${reportFile(filters, todayStr, opts.kind)}.xlsx`, stats };
}
