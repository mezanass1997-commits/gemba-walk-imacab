import { APP_NAME } from './app';
import { frDate, nowTime, today } from './utils';
import { pareto } from './pareto';
import type { Thumb } from './excel';

/* Présentation PowerPoint : gabarit et diapositives communes aux rapports (suivi journalier, Gemba Walk, constats). */
export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const COL = { navy: '2E2A86', blue: '1D64C9', light: 'EEF6FF', ink: '0F172A', grey: '64748B', line: 'CBD5E1', red: 'DC2626', green: '16A34A', amber: 'F59E0B', white: 'FFFFFF', bg: 'F8FAFC' };
export const FONT = 'Calibri';
export const W = 13.333; // LAYOUT_WIDE : 13,33 × 7,5 pouces
export const hex = (c: string) => c.replace('#', '').toUpperCase();
export const pct = (v: number, d = 0) => `${v.toFixed(d).replace('.', ',')}\u00a0%`;
export const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const imgData = (dataUrl: string) => dataUrl.replace(/^data:/, '');

export interface DeckOptions { title: string; /** titre de la couverture */ cover: string; period: string; subtitle: string; participants?: string; footer: string; logo?: Thumb | null; }
export interface ParetoSlide { items: { key: string; label: string; full: string; count: number }[]; title: string; /** « machine(s) » */ unit: string; /** « des écarts » */ of: string; /** après le total : « écart(s) » */ noun: string; axis: string; column: string; value?: string; fmt?: (v: number) => string; }

export async function createDeck(o: DeckOptions) {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const logo = o.logo ?? null;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = APP_NAME;
  pptx.company = 'IMACAB';
  pptx.title = o.title;
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  // Gabarit des diapositives de contenu : bandeau, logo, pied de page, numéro
  const masterObjects: any[] = [
    { rect: { x: 0, y: 0, w: W, h: 0.09, fill: { color: COL.blue } } },
    { rect: { x: 0, y: 7.08, w: W, h: 0.42, fill: { color: COL.bg } } },
    { text: { text: o.footer, options: { x: 0.6, y: 7.1, w: 9, h: 0.38, fontFace: FONT, fontSize: 10, color: COL.grey } } }
  ];
  if (logo) {
    const h = 0.8, w = Math.min(1.9, (logo.w / logo.h) * h);
    masterObjects.push({ image: { x: W - 0.5 - w, y: 0.2, w, h, data: imgData(logo.dataUrl) } });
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

  /* ----- Couverture ----- */
  {
    const s = pptx.addSlide();
    s.background = { color: COL.navy };
    s.addShape('rect', { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: COL.blue } });
    if (logo) {
      const h = 1.5, w = Math.min(3.4, (logo.w / logo.h) * h);
      s.addShape('roundRect', { x: 0.9, y: 0.55, w: w + 0.5, h: h + 0.4, rectRadius: 0.12, fill: { color: COL.white }, line: { color: COL.white } });
      s.addImage({ data: imgData(logo.dataUrl), x: 1.15, y: 0.75, w, h });
    }
    s.addText(o.cover, { x: 0.9, y: 2.75, w: 11.5, h: 1.0, fontFace: FONT, fontSize: o.cover.length > 34 ? 32 : 46, bold: true, color: COL.white, margin: 0 });
    s.addText(o.period, { x: 0.9, y: 3.75, w: 11.5, h: 0.7, fontFace: FONT, fontSize: 28, color: 'C7D2FE', margin: 0 });
    s.addText(o.subtitle, { x: 0.9, y: 4.55, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 16, color: 'E0E7FF', margin: 0 });
    if (o.participants) s.addText([{ text: 'Participants : ', options: { bold: true, color: COL.white } }, { text: o.participants, options: { color: 'E0E7FF' } }],
      { x: 0.9, y: 5.2, w: 11.5, h: 1.2, fontFace: FONT, fontSize: 15, valign: 'top', margin: 0 });
    s.addText(`Généré le ${frDate(today())} à ${nowTime()}`, { x: 0.9, y: 6.6, w: 8, h: 0.4, fontFace: FONT, fontSize: 12, color: 'A5B4FC', margin: 0 });
  }

  /** Pareto (règle des 80/20) : graphique et classement ; pas de diapositive s'il n'y a rien à compter */
  const paretoSlide = (p: ParetoSlide) => {
    const { items, title, unit } = p, fmt = p.fmt ?? String;
    const fullOf = new Map(items.map((i) => [i.key, i.full]));
    const pa = pareto(items, 10);
    if (!pa.total) return;
    const sl = pptx.addSlide({ masterName: 'GW' });
    header(sl, title, `${fmt(pa.total)}${p.noun} · règle des 80/20 : en rouge, ${unit} qui font l'essentiel ${p.of}`);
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
        { showValAxisTitle: true, valAxisTitle: p.axis, valAxisTitleFontSize: 11, valAxisMinVal: 0, valAxisLabelFontSize: 11, valAxisLabelFormatCode: '0',
          ...(!p.fmt && pa.rows[0].count <= 10 ? { valAxisMajorUnit: 1, valAxisMaxVal: pa.rows[0].count + 1 } : {}), valGridLine: { color: 'E2E8F0', size: 0.5 } },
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
      { text: `${pa.vitalFew.length} ${unit} = ${pct(pa.vitalFew[pa.vitalFew.length - 1]?.cum ?? 0)} ${p.of}`, options: { color: COL.ink, breakLine: true } },
      { text: cut(pa.vitalFew.map((r) => fullOf.get(r.key) ?? r.label).join(', '), 110), options: { color: COL.grey, fontSize: 11 } }
    ], { x: px + 0.15, y: 1.45, w: pw - 0.3, h: 1.25, fontFace: FONT, fontSize: 13, valign: 'middle', margin: 0 });
    const rows: any[] = [[
      { text: '#', options: { bold: true, color: COL.white, fill: { color: COL.navy }, align: 'center' } },
      { text: p.column, options: { bold: true, color: COL.white, fill: { color: COL.navy } } },
      { text: p.value ?? 'Nb', options: { bold: true, color: COL.white, fill: { color: COL.navy }, align: 'center' } },
      { text: 'Cumul', options: { bold: true, color: COL.white, fill: { color: COL.navy }, align: 'center' } }
    ]];
    pa.rows.forEach((r, i) => {
      const v = vital.has(r.key);
      rows.push([
        { text: String(i + 1), options: { align: 'center', bold: true, color: v ? COL.white : COL.grey, fill: { color: v ? COL.red : COL.bg } } },
        { text: cut(fullOf.get(r.key) ?? r.label, 30), options: { bold: v } },
        { text: fmt(r.count), options: { align: 'center', bold: true } },
        { text: pct(r.cum), options: { align: 'center', color: 'B45309' } }
      ]);
    });
    sl.addTable(rows, { x: px, y: 2.9, w: pw, colW: p.fmt ? [0.4, pw - 0.4 - 0.95 - 0.7, 0.95, 0.7] : [0.4, pw - 0.4 - 0.55 - 0.8, 0.55, 0.8], fontFace: FONT, fontSize: 10.5, color: COL.ink, rowH: 0.34, valign: 'middle', margin: [1, 4, 1, 4], border: { type: 'solid', pt: 0.5, color: COL.line } } as any);
  };

  /** Rangée d'indicateurs (six au plus) */
  const tiles = (s: any, list: [string, string, string][]) => {
    const tw = 1.9, gap = 0.146;
    list.forEach(([label, value, color], i) => {
      const x = 0.6 + i * (tw + gap);
      s.addShape('roundRect', { x, y: 1.4, w: tw, h: 1.2, rectRadius: 0.08, fill: { color: COL.bg }, line: { color: COL.line, width: 0.75 } });
      s.addShape('rect', { x, y: 1.4, w: 0.07, h: 1.2, fill: { color }, line: { color } });
      s.addText(value, { x: x + 0.1, y: 1.47, w: tw - 0.15, h: 0.65, fontFace: FONT, fontSize: value.length > 8 ? 20 : 30, bold: true, color, align: 'center', margin: 0 });
      s.addText(label, { x: x + 0.1, y: 2.1, w: tw - 0.15, h: 0.4, fontFace: FONT, fontSize: 11.5, color: COL.grey, align: 'center', margin: 0 });
    });
  };
  const donut = (s: any, title: string, rows: { name: string; count: number; color: string }[]) => s.addChart(pptx.ChartType.doughnut, [{ name: title, labels: rows.map((c) => c.name), values: rows.map((c) => c.count) }], {
    x: 0.6, y: 2.85, w: 6.3, h: 4.1, holeSize: 55, chartColors: rows.map((c) => hex(c.color)),
    showTitle: true, title, titleFontSize: 14, titleColor: COL.ink, titleFontFace: FONT,
    showLegend: true, legendPos: 'r', legendFontSize: 11, legendFontFace: FONT,
    showPercent: true, showValue: false, dataLabelColor: COL.white, dataLabelFontSize: 10
  } as any);
  const keyPoints = (s: any, pts: string[]) => {
    s.addShape('roundRect', { x: 7.15, y: 2.85, w: 5.58, h: 4.05, rectRadius: 0.08, fill: { color: COL.light }, line: { color: 'BFDBFE', width: 0.75 } });
    s.addText('Points clés', { x: 7.4, y: 2.98, w: 5.1, h: 0.45, fontFace: FONT, fontSize: 16, bold: true, color: COL.navy, margin: 0 });
    s.addText(pts.map((t) => ({ text: t, options: { bullet: { code: '25A0' }, paraSpaceAfter: 6 } })), {
      x: 7.4, y: 3.45, w: 5.15, h: 3.35, fontFace: FONT, fontSize: 13.5, color: COL.ink, valign: 'top', margin: 0
    });
  };
  /** Tableau paginé : la dernière diapositive signale les lignes non reprises */
  const tableSlides = (t: { title: string; sub: string; head: string[]; colW: number[]; rows: any[][]; per?: number; max?: number; more?: (n: number) => string }) => {
    const per = t.per ?? 11, shown = t.rows.slice(0, t.max ?? 66), pages = Math.ceil(shown.length / per);
    for (let p = 0; p < pages; p++) {
      const s = pptx.addSlide({ masterName: 'GW' });
      header(s, `${t.title}${pages > 1 ? ` (${p + 1}/${pages})` : ''}`, t.sub);
      s.addTable([t.head.map((x) => ({ text: x, options: { bold: true, color: COL.white, fill: { color: COL.navy } } })), ...shown.slice(p * per, (p + 1) * per)] as any, {
        x: 0.6, y: 1.45, w: W - 1.2, colW: t.colW, fontFace: FONT, fontSize: 11, color: COL.ink, rowH: 0.42, valign: 'middle', margin: [2, 5, 2, 5], border: { type: 'solid', pt: 0.5, color: COL.line }
      } as any);
      if (p === pages - 1 && t.rows.length > shown.length && t.more) s.addText(t.more(t.rows.length - shown.length), { x: 0.6, y: 6.6, w: 10, h: 0.35, fontFace: FONT, fontSize: 11, italic: true, color: COL.grey, margin: 0 });
    }
  };
  const write = async () => new Blob([(await pptx.write({ outputType: 'blob' })) as Blob], { type: PPTX_MIME });

  return { pptx, slide: () => pptx.addSlide({ masterName: 'GW' }), header, empty, framedImage, pill, paretoSlide, tiles, donut, keyPoints, tableSlides, write };
}
