import type { Constat, WasteAction } from '../types';
import { DECISIONS, OTHER_TYPE, WASTE_TYPES } from './constats';
import { frDate } from './utils';

/* Fiche Word « Fiche de traitement des déchets de production » : le modèle src/assets/fiche-dechets.docx
   garde la mise en page de la fiche papier et contient des repères {{champ}} remplacés ici.
   Un champ vide garde ses pointillés, pour être complété à la main après impression. */
export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const dots = (n: number) => '…'.repeat(n);
const DATE = '…./…./…….';
const LINE = 63;                     // points de suspension par ligne pleine (11 pt)
const FULL = [1, 2].map(() => dots(LINE)).join('\n');

const esc = (s: string) => s
  // caractères interdits en XML
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
const fill = (xml: string, v: Record<string, string>) => xml.replace(/\{\{([^}]+)\}\}/g, (_, k: string) => esc(v[k] ?? ''));

/** Répète la ligne de tableau qui contient le repère, au moins `min` fois (lignes vides à compléter) */
function repeatRow(xml: string, token: string, rows: Record<string, string>[], min: number): string {
  const at = xml.indexOf(`{{${token}}}`);
  if (at < 0) throw new Error(`Modèle de fiche : repère ${token} absent`);
  const start = xml.lastIndexOf('<w:tr>', at), end = xml.indexOf('</w:tr>', at) + 7;
  const model = xml.slice(start, end);
  const all = [...rows, ...Array.from({ length: Math.max(0, min - rows.length) }, () => ({}))];
  return xml.slice(0, start) + all.map((r) => fill(model, r)).join('') + xml.slice(end);
}

export interface FichePhoto { bytes: Uint8Array; ext: 'jpeg' | 'png'; w: number; h: number; }
/** Lit une photo « data:image/… » : octets, format et dimensions (JPEG et PNG) */
export function readPhoto(dataUrl: string): FichePhoto | null {
  const m = /^data:image\/(jpeg|jpg|png);base64,(.+)$/s.exec(dataUrl);
  if (!m) return null;
  let bin: string;
  try { bin = atob(m[2]); } catch { return null; }
  const b = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  if (b[0] === 0x89 && b[1] === 0x50 && b.length > 24) return { bytes: b, ext: 'png', w: (u16(16) << 16) | u16(18), h: (u16(20) << 16) | u16(22) };
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const k = b[i + 1];
    if (k >= 0xc0 && k <= 0xcf && k !== 0xc4 && k !== 0xc8 && k !== 0xcc) return { bytes: b, ext: 'jpeg', w: u16(i + 7), h: u16(i + 5) };
    i += 2 + u16(i + 2);
  }
  return null;
}

const EMU_CM = 360000;
const rp = (sz: number, b = false) => `<w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Arial"/>${b ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr>`;
/** Annexe : photos de l'anomalie, deux par ligne, sur une nouvelle page */
function annex(photos: FichePhoto[], ref: string): string {
  if (!photos.length) return '';
  const cell = (p: FichePhoto | undefined, i: number) => {
    if (!p) return '<w:tc><w:tcPr><w:tcW w:w="5457" w:type="dxa"/></w:tcPr><w:p/></w:tc>';
    const k = Math.min(8.9 / p.w, 9.6 / p.h);
    const cx = Math.round(p.w * k * EMU_CM), cy = Math.round(p.h * k * EMU_CM);
    return `<w:tc><w:tcPr><w:tcW w:w="5457" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${1000 + i}" name="Photo ${i + 1}" descr="Photo ${i + 1} de l'anomalie"/>`
      + `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${1000 + i}" name="Photo ${i + 1}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPhoto${i + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
      + `<w:p><w:pPr><w:spacing w:before="0" w:after="60"/><w:jc w:val="center"/></w:pPr><w:r>${rp(20)}<w:t>Photo ${i + 1}</w:t></w:r></w:p></w:tc>`;
  };
  let rows = '';
  for (let i = 0; i < photos.length; i += 2) rows += `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cell(photos[i], i)}${cell(photos[i + 1], i + 1)}</w:tr>`;
  return `<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="0" w:after="120"/><w:jc w:val="center"/></w:pPr><w:r>${rp(28, true)}<w:t xml:space="preserve">Photos de l’anomalie – ${esc(ref)}</w:t></w:r></w:p>`
    + `<w:tbl><w:tblPr><w:tblW w:w="10914" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="5457"/><w:gridCol w:w="5457"/></w:tblGrid>${rows}</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>`;
}

const box = (on: boolean) => (on ? '☒' : '☐');
const etat = (a: WasteAction) => (a.etat === 'solde' ? `Soldé${a.soldeLe ? `\n${frDate(a.soldeLe)}` : ''}` : 'En cours');
const nb = (v: number | null, n: number) => (v === null ? dots(n) : v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }));

/** Contenu de word/document.xml rempli avec le constat */
export function fillFiche(xml: string, c: Constat, photos: FichePhoto[] = []): string {
  const v: Record<string, string> = {
    date: frDate(c.date), heure: c.time || dots(4), ref: c.ref,
    article: c.article || dots(12), lot: c.lot || dots(9), contenaire: c.contenaire || dots(4), quantite: nb(c.quantite, 4),
    machine: c.machineCode ? `${c.machineCode} – ${c.machineName}` : c.machineName, operateur: c.operatorNames.join(', ') || dots(15),
    ...Object.fromEntries([0, 1, 2].flatMap((i) => [[`num${i}`, c.posNum[i] ?? ''], [`spec${i}`, c.posSpec[i] ?? '']])),
    ...Object.fromEntries([...WASTE_TYPES, OTHER_TYPE].map((t, i) => [`t${i}`, box(c.types.includes(t))])),
    autre: c.types.includes(OTHER_TYPE) && c.typeAutre ? `: ${c.typeAutre}` : `: ${dots(8)}`,
    description: c.description || dots(LINE),
    qteTraiter: c.qteTraiter === null ? dots(12) : `${nb(c.qteTraiter, 0)} kg`,
    ...Object.fromEntries(DECISIONS.map((d, i) => [`d${i}`, box(c.decision.includes(d))])),
    decisionNote: c.decisionNote || `${dots(LINE - 9)}\n${dots(LINE)}`,
    decRespNom: c.decRespNom, decRespDate: c.decRespDate ? frDate(c.decRespDate) : DATE, decDirNom: c.decDirNom, decDirDate: c.decDirDate ? frDate(c.decDirDate) : DATE,
    resultats: c.resultats || FULL.split('\n').map(() => dots(37)).join('\n'), objectif: c.objectif || FULL.split('\n').map(() => dots(24)).join('\n'),
    valRespNom: c.valRespNom, valRespDate: c.valRespDate ? frDate(c.valRespDate) : DATE, valDirNom: c.valDirNom, valDirDate: c.valDirDate ? frDate(c.valDirDate) : DATE
  };
  let out = repeatRow(xml, 'a.cause', c.actions.map((a) => ({ 'a.cause': a.cause, 'a.action': a.action, 'a.resp': a.responsable, 'a.delai': a.delai ? frDate(a.delai) : '', 'a.etat': etat(a) })), 3);
  // actions déjà placées : leurs textes ne doivent pas être relus comme des repères
  const cut = out.lastIndexOf('</w:tr>', out.indexOf('{{qteTraiter}}'));
  const head = out.slice(0, out.indexOf('{{description}}') + 15), mid = out.slice(head.length, cut); out = out.slice(cut);
  out = repeatRow(out, 'f.action', c.finales.map((a) => ({ 'f.action': a.action, 'f.resp': a.responsable, 'f.delai': a.delai ? frDate(a.delai) : '', 'f.etat': etat(a) })), 3);
  const last = out.indexOf('{{valRespNom}}'), first = out.indexOf('{{objectif}}') + 12;
  out = fill(head, v) + mid + fill(out.slice(0, first), v) + out.slice(first, last) + fill(out.slice(last), v);
  const end = out.lastIndexOf('<w:sectPr');
  return out.slice(0, end) + annex(photos, c.ref) + out.slice(end);
}

/** Assemble le fichier Word à partir du modèle */
export async function makeFiche(template: ArrayBuffer | Uint8Array, c: Constat, photos: FichePhoto[]): Promise<Uint8Array> {
  const JSZip = (await import('jszip')).default;
  const keep = { createFolders: false };   // pas d'entrée « dossier » dans le ZIP : Word en ligne peut refuser le fichier
  const zip = await JSZip.loadAsync(template);
  const doc = zip.file('word/document.xml')!, rels = zip.file('word/_rels/document.xml.rels')!;
  zip.file('word/document.xml', fillFiche(await doc.async('string'), c, photos), keep);
  photos.forEach((p, i) => zip.file(`word/media/photo${i + 1}.${p.ext}`, p.bytes, { compression: 'STORE', createFolders: false }));
  zip.file('word/_rels/document.xml.rels', (await rels.async('string')).replace('</Relationships>',
    photos.map((p, i) => `<Relationship Id="rIdPhoto${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/photo${i + 1}.${p.ext}"/>`).join('') + '</Relationships>'), keep);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/** Fiche Word d'un constat, avec ses photos ; `missing` = photos pas encore reçues (hors réseau) */
export async function buildFiche(c: Constat): Promise<{ blob: Blob; filename: string; missing: number }> {
  const [{ default: url }, { getPhoto }] = await Promise.all([import('../assets/fiche-dechets.docx?url'), import('./sync')]);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Modèle de fiche introuvable');
  const [tpl, urls] = await Promise.all([res.arrayBuffer(), Promise.all(c.photoIds.map((id) => getPhoto(id, c.zoneId)))]);
  const photos = urls.map((u) => (u ? readPhoto(u) : null)).filter((p): p is FichePhoto => !!p);
  const bytes = await makeFiche(tpl, c, photos);
  return { blob: new Blob([bytes as BlobPart], { type: DOCX_MIME }), filename: `Constat_anomalie_${c.ref}.docx`, missing: c.photoIds.length - photos.length };
}
