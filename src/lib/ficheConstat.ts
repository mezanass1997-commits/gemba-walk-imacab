import type { Reclamation } from '../types';
import { LOGO } from './app';
import { A4, jpegPdf } from './pdf';
import { lieuOf, PARTIES, situation } from './reclamations';
import { getPhoto } from './sync';
import { frDate } from './utils';

/* Fiche « Constat d'anomalie déchet » à télécharger, imprimer et signer : mêmes cases que la feuille « Fiche constat » du classeur.
   Le PDF a deux pages identiques, un exemplaire par service. */
const SCALE = 3, FONT = 'Arial, Helvetica, sans-serif';
const NAVY = '#0b1f4d', LABEL = '#f1f4f9', LINE = '#b9c3d3', INK = '#111827', GREY = '#64748b', RED = '#c00000';
const M = 32, W = A4.w - 2 * M;
type Photo = HTMLImageElement | null;

const loadImage = (src: string) => new Promise<Photo>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

function page(r: Reclamation, avant: Photo[], apres: Photo[], logo: Photo, copie: 0 | 1): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = Math.round(A4.w * SCALE); c.height = Math.round(A4.h * SCALE);
  const g = c.getContext('2d')!; g.scale(SCALE, SCALE); g.fillStyle = '#fff'; g.fillRect(0, 0, A4.w, A4.h); g.textBaseline = 'alphabetic';
  const p = PARTIES[r.sens];
  const font = (size: number, bold = false, italic = false) => { g.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px ${FONT}`; };
  const box = (x: number, y: number, w: number, h: number, fill = '#fff') => { g.fillStyle = fill; g.fillRect(x, y, w, h); g.strokeStyle = LINE; g.lineWidth = 0.7; g.strokeRect(x, y, w, h); };
  /** Retour à la ligne par mot ; un mot plus long que la case est coupé */
  const wrap = (text: string, w: number) => text.split('\n').flatMap((para) => {
    const out: string[] = []; let cur = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (g.measureText(word).width > w) { let n = word.length - 1; while (n > 1 && g.measureText(word.slice(0, n)).width > w) n--; if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, n)); word = word.slice(n); }
      const next = cur ? `${cur} ${word}` : word;
      if (g.measureText(next).width > w) { out.push(cur); cur = word; } else cur = next;
    }
    out.push(cur); return out;
  });
  /** Texte dans une case : plus petit s'il est long, terminé par « … » s'il ne tient vraiment pas */
  const fit = (text: string, x: number, y: number, w: number, h: number, o: { size?: number; bold?: boolean; color?: string; top?: boolean } = {}) => {
    if (!text) return;
    let size = o.size ?? 9.5, lines: string[] = [];
    for (; ; size -= 0.5) { font(size, o.bold); lines = wrap(text, w - 10); if (lines.length * size * 1.22 <= h - 4 || size <= 6) break; }
    const lh = size * 1.22, max = Math.max(1, Math.floor((h - 4) / lh));
    if (lines.length > max) { lines = lines.slice(0, max); lines[max - 1] = lines[max - 1].replace(/.{2}$/, '') + '…'; }
    g.fillStyle = o.color ?? INK;
    const top = o.top ? y + 4 : y + (h - lines.length * lh) / 2;
    lines.forEach((l, i) => g.fillText(l, x + 5, top + lh * i + size * 0.95));
  };
  let y = 26;
  const band = (t: string) => { g.fillStyle = NAVY; g.fillRect(M, y, W, 15); font(9.5, true); g.fillStyle = '#fff'; g.fillText(t, M + 6, y + 10.9); y += 15; };
  const label = (t: string, x: number, w: number, h: number) => { box(x, y, w, h, LABEL); fit(t, x, y, w, h, { size: 8.5, bold: true, color: NAVY }); };
  const L = 92, half = W / 2;
  const one = (t: string, v: string, h: number, o: { bold?: boolean; color?: string; top?: boolean } = {}) => { label(t, M, L, h); box(M + L, y, W - L, h); fit(v, M + L, y, W - L, h, o); y += h; };
  const two = (t1: string, v1: string, t2: string, v2: string, h: number) => {
    label(t1, M, L, h); box(M + L, y, half - L, h); fit(v1, M + L, y, half - L, h);
    label(t2, M + half, L - 8, h); box(M + half + L - 8, y, half - L + 8, h); fit(v2, M + half + L - 8, y, half - L + 8, h); y += h;
  };

  /* En-tête */
  if (logo) { const h = 54, w = Math.min(104, (logo.naturalWidth / logo.naturalHeight) * h); g.drawImage(logo, M, y, w, w * (logo.naturalHeight / logo.naturalWidth)); }
  g.textAlign = 'center'; const mid = M + 108 + (W - 108 - 168) / 2;
  font(14.5, true); g.fillStyle = NAVY; g.fillText('CONSTAT D’ANOMALIE', mid, y + 17); g.fillText('DÉCHET', mid, y + 34);
  font(8.5); g.fillStyle = GREY; g.fillText(`${p.signale} → ${p.vers}`, mid, y + 47); g.textAlign = 'left';
  const bx = M + W - 160; box(bx, y, 42, 21, LABEL); fit('N°', bx, y, 42, 21, { size: 8.5, bold: true, color: NAVY }); box(bx + 42, y, 118, 21); fit(r.ref, bx + 42, y, 118, 21, { bold: true, size: 10.5 });
  box(bx, y + 21, 42, 21, LABEL); fit('Date', bx, y + 21, 42, 21, { size: 8.5, bold: true, color: NAVY }); box(bx + 42, y + 21, 118, 21); fit(frDate(r.date), bx + 42, y + 21, 118, 21);
  g.textAlign = 'right'; font(7.5, false, true); g.fillStyle = GREY; g.fillText(`À signer en 2 exemplaires · exemplaire ${copie + 1} : ${p.signatures[copie]}`, M + W, y + 54); g.textAlign = 'left';
  y += 62;

  band('Localisation');
  two('Zone', r.zoneName, 'Machine ou zone', lieuOf(r), 22);
  two('Nom de la benne', r.benne, 'Signalé par', `${r.signalePar}${r.serviceSignale ? ` (${r.serviceSignale})` : ''}`, 22);
  band('Anomalie constatée');
  one('Anomalie', r.anomalie, 20, { bold: true, color: RED });
  one('Description', r.description, 52, { top: true });
  band('Photos');
  const PH = 258;
  ([['Avant', avant, r.photosAvant.length], ['Après traitement', apres, r.photosApres.length]] as const).forEach(([t, list, n], k) => {
    const x = M + k * half; box(x, y, half, 14, LABEL); g.textAlign = 'center'; font(8, true); g.fillStyle = GREY; g.fillText(t, x + half / 2, y + 9.8); g.textAlign = 'left'; box(x, y + 14, half, PH);
    // deux photos : côte à côte ou l'une sous l'autre, selon ce qui les montre en plus grand
    const cadre = (c2: number) => { const rw = Math.ceil(n / c2), cw = (half - 8) / c2, ch = (PH - 8) / rw; return { cols: c2, w: cw, h: ch, aire: list.reduce((s, im) => s + (im ? Math.min((cw - 6) / im.naturalWidth, (ch - 6) / im.naturalHeight) ** 2 * im.naturalWidth * im.naturalHeight : 0), 0) }; };
    const { cols, w, h } = n > 1 ? [cadre(1), cadre(2)].sort((p1, p2) => p2.aire - p1.aire)[0] : cadre(1);
    list.forEach((im, i) => {
      const cx = x + 4 + (i % cols) * w, cy = y + 18 + Math.floor(i / cols) * h;
      if (!im) { fit('Photo non disponible', cx, cy, w, h, { size: 8, color: GREY }); return; }
      const s = Math.min((w - 6) / im.naturalWidth, (h - 6) / im.naturalHeight), iw = im.naturalWidth * s, ih = im.naturalHeight * s;
      g.drawImage(im, cx + (w - iw) / 2, cy + (h - ih) / 2, iw, ih);
    });
  });
  y += 14 + PH;
  band('Action demandée');
  one('Action', r.action, 34);
  one('Impact attendu', r.impact, 20);
  two('Service qui agit', r.serviceAgit, 'À faire avant le', frDate(r.delai), 20);
  band('Traitement');
  two('Situation', situation(r), 'Traité le', r.traiteLe ? frDate(r.traiteLe) : '', 20);
  one('Action réalisée', r.actionRealisee, 38, { top: true });
  one('Traité par', r.traitePar, 20);
  band('Signatures');
  p.signatures.forEach((s, k) => { const x = M + k * half; box(x, y, half, 17, LABEL); fit(s, x, y, half, 17, { size: 9, bold: true, color: NAVY }); box(x, y + 17, half, 70); font(7.5); g.fillStyle = GREY; g.fillText('Nom, date et signature', x + 5, y + 27); });
  y += 87;
  g.textAlign = 'center'; font(7.5, false, true); g.fillStyle = GREY; g.fillText(`Un exemplaire pour chaque service (${p.signatures.join(', ')}). Partager le constat signé dans le groupe WhatsApp.`, A4.w / 2, y + 12); g.textAlign = 'left';
  return c;
}

const bytes = (c: HTMLCanvasElement) => { const b = atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out; };
export const ficheNom = (r: Reclamation) => `Constat_anomalie_dechet_${r.ref}.pdf`;
/** PDF prêt à imprimer (2 pages : un exemplaire par service) ; manquantes = photos pas encore reçues sur cet appareil */
export async function buildFicheConstat(r: Reclamation): Promise<{ blob: Blob; filename: string; manquantes: number }> {
  const get = (ids: string[]) => Promise.all(ids.map(async (id) => { const u = await getPhoto(id, r.zoneId); return u ? loadImage(u) : null; }));
  const [avant, apres, logo] = await Promise.all([get(r.photosAvant), get(r.photosApres), loadImage(LOGO)]);
  const pages = ([0, 1] as const).map((k) => { const c = page(r, avant, apres, logo, k); return { jpeg: bytes(c), w: c.width, h: c.height }; });
  return { blob: new Blob([jpegPdf(pages, `Constat d’anomalie déchet ${r.ref}`) as BlobPart], { type: 'application/pdf' }), filename: ficheNom(r), manquantes: [...avant, ...apres].filter((x) => !x).length };
}
