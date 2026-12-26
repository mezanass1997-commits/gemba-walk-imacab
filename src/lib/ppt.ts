import type { Deviation } from '../types';
import { computeStats, describeRange, fileStamp, reportTitle, resolveRange, type Filters } from './stats';
import { enteredOn, weekKey, weekShort, type TourKind } from './hebdo';
import { SEVERITIES, isCritical, statusLabel } from './defaults';
import { frDate, nowTime, today } from './utils';
import { machineIndicatorRows, paretoItems, type ParetoKind } from './indicators';
import { pareto } from './pareto';
import { participantsText } from './participants';
import type { ExportInput, Thumb } from './excel';

/** Rapport PowerPoint (.pptx) généré sur l'appareil, à partir des mêmes filtres que le rapport Excel */

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const COL = { navy: '2E2A86', blue: '1D64C9', light: 'EEF6FF', ink: '0F172A', grey: '64748B', line: 'CBD5E1', red: 'DC2626', green: '16A34A', amber: 'F59E0B', white: 'FFFFFF', bg: 'F8FAFC' };
const STATUS_COLOR: Record<string, string> = { ouvert: COL.amber, en_cours: COL.amber, resolu: COL.green };
const FONT = 'Calibri';
const W = 13.333; // LAYOUT_WIDE : 13,33 × 7,5 pouces
const MAX_TABLE_ROWS = 66, ROWS_PER_SLIDE = 11, MAX_PAIRS = 40, MAX_OPEN_PHOTOS = 24;

export interface PptOptions { photos?: Map<string, Thumb>; logo?: Thumb | null; /** tour présentée : journalière (défaut) ou hebdomadaire */ kind?: TourKind; }

const hex = (c: string) => c.replace('#', '').toUpperCase();
const sevColor = (s: string) => hex(SEVERITIES.find((x) => x.id === s)?.color ?? '#64748b');
const pct = (v: number, d = 0) => `${v.toFixed(d).replace('.', ',')}\u00a0%`;
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const machineLabel = (d: Deviation) => (d.machineCode ? `${d.machineCode} – ${d.machineName}` : d.machineName);
const imgData = (dataUrl: string) => dataUrl.replace(/^data:/, '');

/** Écarts soldés avec photo « état après » (diapositives Avant / Après) */
const pairsOf = (devs: Deviation[]) => devs
  .filter((d) => d.status === 'resolu' && d.afterPhotoId)
  .sort((a, b) => (a.resolutionDate || a.date).localeCompare(b.resolutionDate || b.date) || a.ref.localeCompare(b.ref))
  .slice(0, MAX_PAIRS);
/** Écarts non soldés avec photo (planches photos) */
const openPhotosOf = (devs: Deviation[]) => devs
  .filter((d) => d.status !== 'resolu' && d.photoId)
  .sort((a, b) => Number(b.severity) - Number(a.severity) || (b.date + b.time).localeCompare(a.date + a.time))
  .slice(0, MAX_OPEN_PHOTOS);

/** Identifiants des photos à charger pour la présentation */
export function pptPhotoIds(devs: Deviation[]): string[] {
  const ids = [...pairsOf(devs).flatMap((d) => [d.photoId, d.afterPhotoId]), ...openPhotosOf(devs).map((d) => d.photoId)];
  return [...new Set(ids.filter(Boolean) as string[])];
}

export async function buildPresentation(input: ExportInput, filters: Filters, scopeLabel: string, opts: PptOptions = {}): Promise<{ blob: Blob; filename: string }> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const todayStr = today();
  const stats = computeStats(input, filters, todayStr);
  const devs = stats.devs;
  const hebdo = opts.kind === 'hebdo';
  const report = reportTitle(filters, todayStr, opts.kind);
  const byWeek = hebdo && filters.period === 'weekpick';
  const period = describeRange(filters, todayStr);
  const generated = `Généré le ${frDate(todayStr)} à ${nowTime()}`;
  /** Période + périmètre, sans répéter « Toutes les données » */
  const scopeInfo = period === scopeLabel || !scopeLabel ? period : `${period}  ·  ${scopeLabel}`;
  const photos = opts.photos ?? new Map<string, Thumb>();
  const logo = opts.logo ?? null;

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'IMACAB Gemba Walk';
  pptx.company = 'IMACAB';
  pptx.title = hebdo ? report : `${report} – ${period}`;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  // Gabarit des diapositives de contenu : bandeau, logo, pied de page, numéro
  const masterObjects: any[] = [
    { rect: { x: 0, y: 0, w: W, h: 0.09, fill: { color: COL.blue } } },
    { rect: { x: 0, y: 7.08, w: W, h: 0.42, fill: { color: COL.bg } } },
    { text: { text: `IMACAB Gemba Walk  ·  ${scopeInfo}`, options: { x: 0.6, y: 7.1, w: 9, h: 0.38, fontFace: FONT, fontSize: 10, color: COL.grey } } }
  ];
  if (logo) {
    const h = 0.55, w = Math.min(1.9, (logo.w / logo.h) * h);
    masterObjects.push({ image: { x: W - 0.6 - w, y: 0.3, w, h, data: imgData(logo.dataUrl) } });
  }
  pptx.defineSlideMaster({ title: 'GW', background: { color: COL.white }, objects: masterObjects, slideNumber: { x: W - 1.1, y: 7.12, w: 0.6, h: 0.32, fontFace: FONT, fontSize: 10, color: COL.grey, align: 'right' } });

  const header = (s: any, title: string, sub?: string) => {
    s.addText(title, { x: 0.6, y: 0.3, w: 10, h: 0.6, fontFace: FONT, fontSize: 26, bold: true, color: COL.navy, margin: 0 });
    if (sub) s.addText(sub, { x: 0.6, y: 0.88, w: 10.2, h: 0.38, fontFace: FONT, fontSize: 13, color: COL.grey, margin: 0 });
  };
  const empty = (s: any, msg: string) => s.addText(msg, { x: 0.6, y: 3.2, w: W - 1.2, h: 1, align: 'center', fontFace: FONT, fontSize: 18, color: COL.grey });
  /** Image « contenue » dans un cadre, proportions conservées */
  const framedImage = (s: any, th: Thumb | undefined, x: number, y: number, w: number, h: number, missing = 'Pas de photo') => {
    s.addShape('rect', { x, y, w, h, fill: { color: COL.bg }, line: { color: COL.line, width: 0.75 } });
    if (!th) { s.addText(missing, { x, y, w, h, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 13, color: COL.grey }); return; }
    const pad = 0.06, k = Math.min((w - 2 * pad) / th.w, (h - 2 * pad) / th.h);
    const iw = th.w * k, ih = th.h * k;
    s.addImage({ data: imgData(th.dataUrl), x: x + (w - iw) / 2, y: y + (h - ih) / 2, w: iw, h: ih });
  };
  const pill = (s: any, text: string, x: number, y: number, w: number, color: string, h = 0.34, fontSize = 12) =>
    s.addText(text, { x, y, w, h, shape: 'roundRect', rectRadius: 0.08, fill: { color }, color: COL.white, bold: true, fontFace: FONT, fontSize, align: 'center', valign: 'middle', margin: 0 });

  /* ===== 1. Couverture ===== */
  {
    const s = pptx.addSlide();
    s.background = { color: COL.navy };
    s.addShape('rect', { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: COL.blue } });
    if (logo) {
      const h = 1.0, w = Math.min(3.4, (logo.w / logo.h) * h);
      s.addShape('roundRect', { x: 0.9, y: 0.8, w: w + 0.5, h: h + 0.4, rectRadius: 0.12, fill: { color: COL.white }, line: { color: COL.white } });
      s.addImage({ data: imgData(logo.dataUrl), x: 1.15, y: 1.0, w, h });
    }
    s.addText(report, { x: 0.9, y: 2.75, w: 11.5, h: 1.0, fontFace: FONT, fontSize: report.length > 34 ? 32 : 46, bold: true, color: COL.white, margin: 0 });
    const range = resolveRange(filters, todayStr);
    s.addText(byWeek ? `Du ${frDate(range.from)} au ${frDate(range.to)}` : period, { x: 0.9, y: 3.75, w: 11.5, h: 0.7, fontFace: FONT, fontSize: 28, color: 'C7D2FE', margin: 0 });
    s.addText('Tour de ligne – écarts constatés, actions et résultats', { x: 0.9, y: 4.55, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 16, color: 'E0E7FF', margin: 0 });
    const who = participantsText(stats.insps);
    if (who) s.addText([{ text: 'Participants : ', options: { bold: true, color: COL.white } }, { text: who, options: { color: 'E0E7FF' } }],
      { x: 0.9, y: 5.2, w: 11.5, h: 1.2, fontFace: FONT, fontSize: 15, valign: 'top', margin: 0 });
    s.addText(generated, { x: 0.9, y: 6.6, w: 8, h: 0.4, fontFace: FONT, fontSize: 12, color: 'A5B4FC', margin: 0 });
  }

  /* ===== 2. Synthèse ===== */
  const resolved = stats.byStatus.find((x) => x.id === 'resolu')?.count ?? 0;
  {
    const s = pptx.addSlide({ masterName: 'GW' });
    header(s, byWeek ? 'Synthèse de la semaine' : 'Synthèse de la période', `${period}  ·  ${stats.inspectedMachines} machine(s) inspectée(s) sur ${stats.totalMachines}`);
    const tiles: [string, string, string][] = [
      ['Écarts relevés', String(stats.totalDeviations), COL.navy],
      ['Non soldés', String(stats.openDeviations), COL.red],
      ['Soldés', String(resolved), COL.green],
      ['Critiques (≥ 75 %)', String(stats.criticalDeviations), COL.amber],
      ['Inspections', String(stats.inspectionsCount), COL.blue],
      ['Réalisation', pct(stats.completion), COL.blue]
    ];
    const tw = 1.9, gap = 0.146;
    tiles.forEach(([label, value, color], i) => {
      const x = 0.6 + i * (tw + gap);
      s.addShape('roundRect', { x, y: 1.4, w: tw, h: 1.2, rectRadius: 0.08, fill: { color: COL.bg }, line: { color: COL.line, width: 0.75 } });
      s.addShape('rect', { x, y: 1.4, w: 0.07, h: 1.2, fill: { color }, line: { color } });
      s.addText(value, { x: x + 0.1, y: 1.47, w: tw - 0.15, h: 0.65, fontFace: FONT, fontSize: 30, bold: true, color, align: 'center', margin: 0 });
      s.addText(label, { x: x + 0.1, y: 2.1, w: tw - 0.15, h: 0.4, fontFace: FONT, fontSize: 11.5, color: COL.grey, align: 'center', margin: 0 });
    });

    const cats = stats.byCategory.filter((c) => c.count > 0);
    if (cats.length) {
      s.addChart(pptx.ChartType.doughnut, [{ name: 'Écarts', labels: cats.map((c) => c.name), values: cats.map((c) => c.count) }], {
        x: 0.6, y: 2.85, w: 6.3, h: 4.1, holeSize: 55, chartColors: cats.map((c) => hex(c.color)),
        showTitle: true, title: 'Répartition des écarts par catégorie', titleFontSize: 14, titleColor: COL.ink, titleFontFace: FONT,
        showLegend: true, legendPos: 'r', legendFontSize: 11, legendFontFace: FONT,
        showPercent: true, showValue: false, dataLabelColor: COL.white, dataLabelFontSize: 10
      } as any);
    } else empty(s, 'Aucun écart enregistré sur cette période');

    // Points clés calculés automatiquement
    const pts: string[] = [];
    pts.push(`${stats.totalDeviations} écart(s) relevé(s) sur ${stats.inspectionsCount} inspection(s).`);
    if (cats[0]) pts.push(`Catégorie principale : ${cats[0].name} (${cats[0].count} écart(s), ${pct(cats[0].pct)}).`);
    const topM = stats.byMachine.filter((m) => m.total > 0)[0];
    if (topM) pts.push(`Machine la plus concernée : ${topM.code ? topM.code + ' – ' : ''}${topM.name} (${topM.total} écart(s)).`);
    if (stats.totalDeviations) pts.push(`Écarts soldés : ${pct((resolved / stats.totalDeviations) * 100)} (${resolved} sur ${stats.totalDeviations}).`);
    if (stats.openDeviations) pts.push(`${stats.openDeviations} écart(s) restent à solder, dont ${devs.filter((d) => d.status !== 'resolu' && isCritical(d.severity)).length} critique(s).`);
    const withAfter = devs.filter((d) => d.status === 'resolu' && d.afterPhotoId).length;
    if (withAfter) pts.push(`${withAfter} action(s) soldée(s) documentée(s) par une photo avant / après.`);
    s.addShape('roundRect', { x: 7.15, y: 2.85, w: 5.58, h: 4.05, rectRadius: 0.08, fill: { color: COL.light }, line: { color: 'BFDBFE', width: 0.75 } });
    s.addText('Points clés', { x: 7.4, y: 2.98, w: 5.1, h: 0.45, fontFace: FONT, fontSize: 16, bold: true, color: COL.navy, margin: 0 });
    s.addText(pts.map((t) => ({ text: t, options: { bullet: { code: '25A0' }, paraSpaceAfter: 6 } })), {
      x: 7.4, y: 3.45, w: 5.15, h: 3.35, fontFace: FONT, fontSize: 13.5, color: COL.ink, valign: 'top', margin: 0
    });
  }

  /* ===== 3. Indicateurs par machine (tableau, toutes les machines du périmètre) ===== */
  const zoneName = (id: string | null) => input.zones.find((z) => z.id === id)?.name ?? '';
  const ind = machineIndicatorRows(stats, input.machines, filters, zoneName);
  if (ind.length) {
    const per = 12;
    const pages = Math.ceil(ind.length / per);
    const maxTotal = Math.max(...ind.map((r) => r.total), 1);
    const hcell = (t: string, align: 'left' | 'right' | 'center' = 'center') => ({ text: t, options: { bold: true, color: COL.white, fill: { color: COL.navy }, align } });
    const solvedColor = (v: number | null) => (v === null ? COL.grey : v >= 80 ? COL.green : v >= 50 ? 'D97706' : COL.red);
    for (let pg = 0; pg < pages; pg++) {
      const sl = pptx.addSlide({ masterName: 'GW' });
      header(sl, `Indicateurs par machine${pages > 1 ? ` (${pg + 1}/${pages})` : ''}`, `${ind.length} machine(s) · ${stats.totalDeviations} écart(s) · ${stats.inspectionsCount} inspection(s) — de la machine la plus concernée à la moins concernée`);
      const rows: any[] = [[hcell('Machine', 'left'), hcell('Zone', 'left'), hcell('Inspections'), hcell('Écarts'), hcell('En cours'), hcell('Critiques'), hcell('% soldés'), hcell('Part du total')]];
      ind.slice(pg * per, (pg + 1) * per).forEach((r, i) => {
        const z = i % 2 ? { fill: { color: COL.bg } } : {};
        const hot = r.total > 0 && r.total === maxTotal;
        rows.push([
          { text: cut(r.code ? `${r.code} – ${r.name}` : r.name, 34), options: { ...z, bold: true } },
          { text: cut(r.zone || '—', 18), options: z },
          { text: String(r.inspections), options: { ...z, align: 'center' } },
          { text: String(r.total), options: { ...z, align: 'center', bold: true, ...(hot ? { color: COL.white, fill: { color: COL.red } } : {}) } },
          { text: String(r.open), options: { ...z, align: 'center', bold: !!r.open, color: r.open ? 'D97706' : COL.grey } },
          { text: String(r.critical), options: { ...z, align: 'center', bold: !!r.critical, color: r.critical ? COL.red : COL.grey } },
          { text: r.solved === null ? '—' : pct(r.solved), options: { ...z, align: 'center', bold: true, color: solvedColor(r.solved) } },
          { text: r.total ? pct(r.pct, 1) : '—', options: { ...z, align: 'center', color: COL.grey } }
        ]);
      });
      sl.addTable(rows, {
        x: 0.6, y: 1.45, w: W - 1.2, colW: [3.7, 1.9, 1.15, 1.0, 1.0, 1.05, 1.15, 1.18],
        fontFace: FONT, fontSize: 11.5, color: COL.ink, rowH: 0.4, valign: 'middle', margin: [2, 6, 2, 6],
        border: { type: 'solid', pt: 0.5, color: COL.line }
      } as any);
      if (pg === pages - 1) sl.addText('% soldés : part des écarts de la machine qui sont soldés (vert ≥ 80 %, orange ≥ 50 %, rouge en dessous). Part du total : part des écarts de la période.',
        { x: 0.6, y: 6.62, w: W - 1.2, h: 0.35, fontFace: FONT, fontSize: 10, italic: true, color: COL.grey, margin: 0 });
    }
  }

  /* ===== 4. Pareto des écarts : machines, catégories, types d'écart ===== */
  const paretoSlide = (kind: ParetoKind, title: string, unit: string) => {
    const items = paretoItems(stats, kind);
    const fullOf = new Map(items.map((i) => [i.key, i.full]));
    const pa = pareto(items, 10);
    if (!pa.total) return;
    const sl = pptx.addSlide({ masterName: 'GW' });
    header(sl, title, `${pa.total} écart(s) · règle des 80/20 : en rouge, ${unit} qui font l'essentiel des écarts`);
    const vital = new Set(pa.vitalFew.map((r) => r.key));
    const labels = pa.rows.map((r) => cut(r.label, 16));
    sl.addChart([
      { type: pptx.ChartType.bar, data: [
        { name: 'À traiter en priorité', labels, values: pa.rows.map((r) => (vital.has(r.key) ? r.count : 0)) },
        { name: 'Autres', labels, values: pa.rows.map((r) => (vital.has(r.key) ? 0 : r.count)) }
      ], options: { barGrouping: 'stacked', chartColors: [COL.red, '2B7DE9'], barGapWidthPct: 45 } },
      { type: pptx.ChartType.line, data: [{ name: 'Cumul (%)', labels, values: pa.rows.map((r) => Math.round(r.cum * 10) / 10) }],
        options: { chartColors: [COL.amber], lineSize: 3, lineDataSymbol: 'circle', lineDataSymbolSize: 8, secondaryValAxis: true, secondaryCatAxis: true } },
      { type: pptx.ChartType.line, data: [{ name: 'Seuil 80 %', labels, values: pa.rows.map(() => 80) }],
        options: { chartColors: [COL.grey], lineSize: 1.5, lineDash: 'dash', lineDataSymbol: 'none', secondaryValAxis: true, secondaryCatAxis: true } }
    ] as any, {
      x: 0.5, y: 1.4, w: 7.9, h: 5.55, fontFace: FONT,
      valAxes: [
        { showValAxisTitle: true, valAxisTitle: "Nombre d'écarts", valAxisTitleFontSize: 11, valAxisMinVal: 0, valAxisLabelFontSize: 11, valAxisLabelFormatCode: '0',
          ...(pa.rows[0].count <= 10 ? { valAxisMajorUnit: 1, valAxisMaxVal: pa.rows[0].count + 1 } : {}), valGridLine: { color: 'E2E8F0', size: 0.5 } },
        { showValAxisTitle: true, valAxisTitle: 'Cumul (%)', valAxisTitleFontSize: 11, valAxisMinVal: 0, valAxisMaxVal: 100, valAxisMajorUnit: 20, valAxisLabelFontSize: 11, valGridLine: { style: 'none' } }
      ],
      catAxes: [{ catAxisLabelFontSize: 10, catAxisLabelRotate: labels.length > 5 ? -40 : 0 }, { catAxisHidden: true }],
      showLegend: true, legendPos: 'b', legendFontSize: 11, legendFontFace: FONT
    } as any);
    // À droite : priorités et classement
    const px = 8.65, pw = W - 0.6 - px;
    sl.addShape('roundRect', { x: px, y: 1.4, w: pw, h: 1.35, rectRadius: 0.06, fill: { color: 'FEF2F2' }, line: { color: 'FECACA', width: 0.75 } });
    sl.addText([
      { text: 'À traiter en priorité', options: { bold: true, color: COL.red, breakLine: true } },
      { text: `${pa.vitalFew.length} ${unit} = ${pct(pa.vitalFew[pa.vitalFew.length - 1]?.cum ?? 0)} des écarts`, options: { color: COL.ink, breakLine: true } },
      { text: cut(pa.vitalFew.map((r) => fullOf.get(r.key) ?? r.label).join(', '), 110), options: { color: COL.grey, fontSize: 11 } }
    ], { x: px + 0.15, y: 1.45, w: pw - 0.3, h: 1.25, fontFace: FONT, fontSize: 13, valign: 'middle', margin: 0 });
    const rows: any[] = [[
      { text: '#', options: { bold: true, color: COL.white, fill: { color: COL.navy }, align: 'center' } },
      { text: kind === 'machines' ? 'Machine' : kind === 'categories' ? 'Catégorie' : "Type d'écart", options: { bold: true, color: COL.white, fill: { color: COL.navy } } },
      { text: 'Nb', options: { bold: true, color: COL.white, fill: { color: COL.navy }, align: 'center' } },
      { text: 'Cumul', options: { bold: true, color: COL.white, fill: { color: COL.navy }, align: 'center' } }
    ]];
    pa.rows.forEach((r, i) => {
      const v = vital.has(r.key);
      rows.push([
        { text: String(i + 1), options: { align: 'center', bold: true, color: v ? COL.white : COL.grey, fill: { color: v ? COL.red : COL.bg } } },
        { text: cut(fullOf.get(r.key) ?? r.label, 30), options: { bold: v } },
        { text: String(r.count), options: { align: 'center', bold: true } },
        { text: pct(r.cum), options: { align: 'center', color: 'B45309' } }
      ]);
    });
    sl.addTable(rows, { x: px, y: 2.9, w: pw, colW: [0.4, pw - 0.4 - 0.55 - 0.8, 0.55, 0.8], fontFace: FONT, fontSize: 10.5, color: COL.ink, rowH: 0.34, valign: 'middle', margin: [1, 4, 1, 4], border: { type: 'solid', pt: 0.5, color: COL.line } } as any);
  };
  paretoSlide('machines', 'Pareto des écarts par machine', 'machine(s)');
  paretoSlide('categories', 'Pareto des écarts par catégorie', 'catégorie(s)');
  paretoSlide('types', "Pareto des écarts par type d'écart", "type(s) d'écart");

  /* ===== 5. Écarts à solder (tableau) ===== */
  const open = devs.filter((d) => d.status !== 'resolu')
    .sort((a, b) => Number(b.severity) - Number(a.severity) || (a.date + a.time).localeCompare(b.date + b.time));
  if (open.length) {
    const shown = open.slice(0, MAX_TABLE_ROWS);
    const pages = Math.ceil(shown.length / ROWS_PER_SLIDE);
    const hcell = (t: string) => ({ text: t, options: { bold: true, color: COL.white, fill: { color: COL.navy } } });
    for (let p = 0; p < pages; p++) {
      const s = pptx.addSlide({ masterName: 'GW' });
      header(s, `Écarts à solder${pages > 1 ? ` (${p + 1}/${pages})` : ''}`, `${open.length} écart(s) en cours (non soldés), du plus sévère au moins sévère`);
      const rows: any[] = [[hcell(hebdo ? 'Semaine' : 'Date'), hcell('Machine'), hcell('Catégorie'), hcell('Écart'), hcell('Sévérité'), hcell('Statut'), hcell('Responsable')]];
      shown.slice(p * ROWS_PER_SLIDE, (p + 1) * ROWS_PER_SLIDE).forEach((d, i) => {
        const zebra = i % 2 ? { fill: { color: COL.bg } } : {};
        rows.push([
          { text: hebdo ? weekKey(d.date) : frDate(d.date), options: zebra },
          { text: cut(machineLabel(d), 30), options: zebra },
          { text: cut(d.categoryName, 20), options: zebra },
          { text: cut(d.title + (d.description ? ` – ${d.description}` : ''), 70), options: zebra },
          { text: `${d.severity}\u00a0%`, options: { bold: true, color: COL.white, fill: { color: sevColor(d.severity) }, align: 'center' } },
          { text: statusLabel(d.status), options: { ...zebra, bold: true, color: STATUS_COLOR[d.status] } },
          { text: cut(d.responsible || '—', 18), options: zebra }
        ]);
      });
      s.addTable(rows, {
        x: 0.6, y: 1.45, w: W - 1.2, colW: [1.05, 2.45, 1.65, 3.85, 0.95, 1.0, 1.18],
        fontFace: FONT, fontSize: 11, color: COL.ink, rowH: 0.42, valign: 'middle', margin: [2, 5, 2, 5],
        border: { type: 'solid', pt: 0.5, color: COL.line }
      } as any);
      if (p === pages - 1 && open.length > shown.length)
        s.addText(`… et ${open.length - shown.length} autre(s) écart(s) : voir le rapport Excel (feuille ECARTS).`, { x: 0.6, y: 6.6, w: 10, h: 0.35, fontFace: FONT, fontSize: 11, italic: true, color: COL.grey, margin: 0 });
    }
  }

  /* ===== 6. Avant / Après ===== */
  const pairs = pairsOf(devs);
  pairs.forEach((d, i) => {
    const s = pptx.addSlide({ masterName: 'GW' });
    header(s, `Avant / Après${pairs.length > 1 ? ` (${i + 1}/${pairs.length})` : ''} – ${cut(d.title, 48)}`,
      `${machineLabel(d)}${d.zoneName ? ' · ' + d.zoneName : ''}  ·  ${d.categoryName}  ·  ${hebdo ? `${weekShort(d.date)}, constaté le ${frDate(enteredOn(d))}` : `constaté le ${frDate(d.date)} (${d.shiftName})`}`);
    const by = 1.5, bh = 4.25, bw = 5.95, x1 = 0.6, x2 = W - 0.6 - bw;
    framedImage(s, d.photoId ? photos.get(d.photoId) : undefined, x1, by, bw, bh, 'Pas de photo avant');
    framedImage(s, d.afterPhotoId ? photos.get(d.afterPhotoId) : undefined, x2, by, bw, bh, 'Photo non disponible');
    pill(s, 'AVANT', x1 + 0.15, by + 0.15, 1.2, COL.red);
    pill(s, 'APRÈS', x2 + 0.15, by + 0.15, 1.2, COL.green);
    pill(s, `Sévérité ${d.severity}\u00a0%`, x1 + bw - 1.85, by + 0.15, 1.7, sevColor(d.severity), 0.34, 11);
    s.addText('➜', { x: x1 + bw, y: by + bh / 2 - 0.3, w: x2 - x1 - bw, h: 0.6, align: 'center', valign: 'middle', fontSize: 22, bold: true, color: COL.green, margin: 0 });
    s.addShape('roundRect', { x: 0.6, y: 5.95, w: W - 1.2, h: 0.95, rectRadius: 0.06, fill: { color: 'F0FDF4' }, line: { color: 'BBF7D0', width: 0.75 } });
    s.addText([
      { text: 'Action réalisée : ', options: { bold: true, color: COL.green } },
      { text: cut(d.correctiveAction || 'non renseignée', 150), options: { color: COL.ink, breakLine: true } },
      { text: 'Responsable : ', options: { bold: true, color: COL.grey } }, { text: (d.responsible || '—') + '     ', options: { color: COL.ink } },
      { text: 'Soldé le : ', options: { bold: true, color: COL.grey } }, { text: frDate(d.resolutionDate) || '—', options: { color: COL.ink } },
      ...(d.operatorName ? [{ text: '     Opérateur : ', options: { bold: true, color: COL.grey } }, { text: d.operatorName, options: { color: COL.ink } }] : [])
    ], { x: 0.8, y: 6.0, w: W - 1.6, h: 0.85, fontFace: FONT, fontSize: 13, valign: 'middle', margin: 0 });
  });

  /* ===== 7. Photos des écarts à solder (4 par diapositive) ===== */
  const ph = openPhotosOf(devs);
  for (let p = 0; p < ph.length; p += 4) {
    const s = pptx.addSlide({ masterName: 'GW' });
    const n = Math.ceil(ph.length / 4);
    header(s, `Écarts à solder en images${n > 1 ? ` (${p / 4 + 1}/${n})` : ''}`, 'Constats photographiés lors du tour de ligne, encore en cours (non soldés)');
    ph.slice(p, p + 4).forEach((d, i) => {
      const cw = 5.95, chh = 2.62, x = i % 2 ? W - 0.6 - cw : 0.6, y = i < 2 ? 1.45 : 4.25;
      s.addShape('roundRect', { x, y, w: cw, h: chh, rectRadius: 0.06, fill: { color: COL.white }, line: { color: COL.line, width: 0.75 } });
      framedImage(s, d.photoId ? photos.get(d.photoId) : undefined, x + 0.1, y + 0.1, 3.1, chh - 0.2);
      const tx = x + 3.35, tw = cw - 3.5;
      s.addText(cut(d.title, 60), { x: tx, y: y + 0.12, w: tw, h: 0.62, fontFace: FONT, fontSize: 14, bold: true, color: COL.ink, valign: 'top', margin: 0 });
      s.addText([
        { text: cut(machineLabel(d), 34), options: { breakLine: true } },
        { text: d.categoryName, options: { breakLine: true } },
        { text: hebdo ? `${weekShort(d.date)} · ${frDate(enteredOn(d))}` : `${frDate(d.date)} ${d.time} · ${d.shiftName}`, options: { breakLine: true } },
        { text: d.operatorName ? cut(d.operatorName, 30) : '' }
      ], { x: tx, y: y + 0.78, w: tw, h: 1.15, fontFace: FONT, fontSize: 11, color: COL.grey, valign: 'top', margin: 0 });
      pill(s, `${d.severity}\u00a0%`, tx, y + chh - 0.5, 0.95, sevColor(d.severity), 0.34, 11);
      pill(s, statusLabel(d.status), tx + 1.05, y + chh - 0.5, 1.1, STATUS_COLOR[d.status], 0.34, 11);
    });
  }

  const out = (await pptx.write({ outputType: 'blob' })) as Blob;
  const blob = new Blob([out], { type: PPTX_MIME });
  return { blob, filename: `IMACAB_Gemba_Walk_${fileStamp(filters, todayStr, opts.kind)}.pptx` };
}
