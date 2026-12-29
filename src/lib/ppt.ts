import type { Deviation } from '../types';
import { computeStats, describeRange, reportFile, reportTitle, resolveRange, type Filters } from './stats';
import { enteredOn, weekKey, weekShort, type TourKind } from './hebdo';
import { SEVERITIES, isCritical, statusLabel } from './defaults';
import { frDate, today } from './utils';
import { machineIndicatorRows, paretoItems } from './indicators';
import { COL, createDeck, cut, FONT, hex, pct, W } from './deck';
import { participantsText } from './participants';
import type { ExportInput, Thumb } from './excel';

/** Rapport PowerPoint (.pptx) généré sur l'appareil, à partir des mêmes filtres que le rapport Excel */

const STATUS_COLOR: Record<string, string> = { ouvert: COL.amber, en_cours: COL.amber, resolu: COL.green };
const MAX_TABLE_ROWS = 66, ROWS_PER_SLIDE = 11, MAX_PAIRS = 40, MAX_OPEN_PHOTOS = 24;

export interface PptOptions { photos?: Map<string, Thumb>; logo?: Thumb | null; /** Suivi journalier (défaut) ou Gemba Walk de la semaine */ kind?: TourKind; }

const sevColor = (s: string) => hex(SEVERITIES.find((x) => x.id === s)?.color ?? '#64748b');
const machineLabel = (d: Deviation) => (d.machineCode ? `${d.machineCode} – ${d.machineName}` : d.machineName);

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
  const todayStr = today();
  const stats = computeStats(input, filters, todayStr);
  const devs = stats.devs;
  const hebdo = opts.kind === 'hebdo';
  const report = reportTitle(filters, todayStr, opts.kind);
  const byWeek = hebdo && filters.period === 'weekpick';
  const period = describeRange(filters, todayStr);
  /** Période + périmètre, sans répéter « Toutes les données » */
  const scopeInfo = period === scopeLabel || !scopeLabel ? period : `${period}  ·  ${scopeLabel}`;
  const photos = opts.photos ?? new Map<string, Thumb>();

  const range = resolveRange(filters, todayStr);
  const { pptx, header, empty, framedImage, pill, paretoSlide, tiles, donut, keyPoints, write } = await createDeck({
    title: hebdo ? report : `${report} – ${period}`, cover: report, period: byWeek ? `Du ${frDate(range.from)} au ${frDate(range.to)}` : period,
    subtitle: 'Écarts constatés sur les machines, actions et résultats', participants: participantsText(stats.insps),
    footer: `IMACAB ${hebdo ? 'Gemba Walk' : 'Suivi journalier'}  ·  ${scopeInfo}`, logo: opts.logo
  });

  /* ===== 2. Synthèse ===== */
  const resolved = stats.byStatus.find((x) => x.id === 'resolu')?.count ?? 0;
  {
    const s = pptx.addSlide({ masterName: 'GW' });
    header(s, byWeek ? 'Synthèse de la semaine' : 'Synthèse de la période', `${period}  ·  ${stats.inspectedMachines} machine(s) inspectée(s) sur ${stats.totalMachines}`);
    tiles(s, [
      ['Écarts relevés', String(stats.totalDeviations), COL.navy],
      ['Non soldés', String(stats.openDeviations), COL.red],
      ['Soldés', String(resolved), COL.green],
      ['Critiques (≥ 75 %)', String(stats.criticalDeviations), COL.amber],
      ['Inspections', String(stats.inspectionsCount), COL.blue],
      ['Réalisation', pct(stats.completion), COL.blue]
    ]);

    const cats = stats.byCategory.filter((c) => c.count > 0);
    if (cats.length) donut(s, 'Répartition des écarts par catégorie', cats);
    else empty(s, 'Aucun écart enregistré sur cette période');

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
    keyPoints(s, pts);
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
  const ecarts = { of: 'des écarts', noun: ' écart(s)', axis: "Nombre d'écarts" };
  paretoSlide({ ...ecarts, items: paretoItems(stats, 'machines'), title: 'Pareto des écarts par machine', unit: 'machine(s)', column: 'Machine' });
  paretoSlide({ ...ecarts, items: paretoItems(stats, 'categories'), title: 'Pareto des écarts par catégorie', unit: 'catégorie(s)', column: 'Catégorie' });
  paretoSlide({ ...ecarts, items: paretoItems(stats, 'types'), title: "Pareto des écarts par type d'écart", unit: "type(s) d'écart", column: "Type d'écart" });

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
      `${machineLabel(d)}${d.zoneName ? ' · ' + d.zoneName : ''}  ·  ${d.categoryName}  ·  ${hebdo ? `${weekShort(d.date)}, constaté le ${frDate(enteredOn(d))}` : `constaté le ${frDate(d.date)}`}`);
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
      { text: 'Soldé le : ', options: { bold: true, color: COL.grey } }, { text: frDate(d.resolutionDate) || '—', options: { color: COL.ink } }
    ], { x: 0.8, y: 6.0, w: W - 1.6, h: 0.85, fontFace: FONT, fontSize: 13, valign: 'middle', margin: 0 });
  });

  /* ===== 7. Photos des écarts à solder (4 par diapositive) ===== */
  const ph = openPhotosOf(devs);
  for (let p = 0; p < ph.length; p += 4) {
    const s = pptx.addSlide({ masterName: 'GW' });
    const n = Math.ceil(ph.length / 4);
    header(s, `Écarts à solder en images${n > 1 ? ` (${p / 4 + 1}/${n})` : ''}`, 'Constats photographiés sur les machines, encore en cours (non soldés)');
    ph.slice(p, p + 4).forEach((d, i) => {
      const cw = 5.95, chh = 2.62, x = i % 2 ? W - 0.6 - cw : 0.6, y = i < 2 ? 1.45 : 4.25;
      s.addShape('roundRect', { x, y, w: cw, h: chh, rectRadius: 0.06, fill: { color: COL.white }, line: { color: COL.line, width: 0.75 } });
      framedImage(s, d.photoId ? photos.get(d.photoId) : undefined, x + 0.1, y + 0.1, 3.1, chh - 0.2);
      const tx = x + 3.35, tw = cw - 3.5;
      s.addText(cut(d.title, 60), { x: tx, y: y + 0.12, w: tw, h: 0.62, fontFace: FONT, fontSize: 14, bold: true, color: COL.ink, valign: 'top', margin: 0 });
      s.addText([
        { text: cut(machineLabel(d), 34), options: { breakLine: true } },
        { text: d.categoryName, options: { breakLine: true } },
        { text: hebdo ? `${weekShort(d.date)} · ${frDate(enteredOn(d))}` : `${frDate(d.date)} ${d.time}` }
      ], { x: tx, y: y + 0.78, w: tw, h: 1.15, fontFace: FONT, fontSize: 11, color: COL.grey, valign: 'top', margin: 0 });
      pill(s, `${d.severity}\u00a0%`, tx, y + chh - 0.5, 0.95, sevColor(d.severity), 0.34, 11);
      pill(s, statusLabel(d.status), tx + 1.05, y + chh - 0.5, 1.1, STATUS_COLOR[d.status], 0.34, 11);
    });
  }

  return { blob: await write(), filename: `${reportFile(filters, todayStr, opts.kind)}.pptx` };
}
