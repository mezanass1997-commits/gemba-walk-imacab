import type { Constat, WasteAction } from '../types';

/* Anciennes fiches « traitement des déchets de production » : encore lisibles et téléchargeables, plus créées. */
export const WASTE_TYPES = ['Cuivre', 'Aluminium', 'PVC', 'PR / PE', 'Câble'];
export const OTHER_TYPE = 'Autre';
export const DECISIONS = ['Recycler', 'Réutiliser', 'Vendre', 'Éliminer'];
const MAX_PHOTOS = 8;

/* ---------- contrôle des données reçues ou importées ---------- */
const str = (v: unknown, n = 5000) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const strs = (v: unknown, max = 60) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : []);
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const three = (v: unknown) => { const a = Array.isArray(v) ? v : []; return [0, 1, 2].map((i) => str(a[i], 200)); };
const actions = (v: unknown): WasteAction[] => (Array.isArray(v) ? v : []).filter((a) => a && typeof a === 'object').slice(0, 60)
  .map((a: any, i) => ({ id: str(a.id, 60) || `a${i}`, cause: str(a.cause), action: str(a.action), responsable: str(a.responsable, 200), delai: day(a.delai), etat: a.etat === 'solde' ? 'solde' : 'en_cours', soldeLe: day(a.soldeLe) }));

export function sanitizeConstat(r: any): Constat | null {
  if (!r || typeof r.id !== 'string' || !day(r.date) || typeof r.machineName !== 'string') return null;
  return {
    id: r.id, ref: str(r.ref, 60), date: day(r.date), time: str(r.time, 5),
    machineId: typeof r.machineId === 'string' ? r.machineId : null, machineCode: str(r.machineCode, 60), machineName: str(r.machineName, 200),
    zoneId: typeof r.zoneId === 'string' ? r.zoneId : null, zoneName: str(r.zoneName, 200),
    operatorIds: strs(r.operatorIds), operatorNames: strs(r.operatorNames),
    article: str(r.article, 200), lot: str(r.lot, 200), contenaire: str(r.contenaire, 200), quantite: num(r.quantite),
    types: strs(r.types, 12), typeAutre: str(r.typeAutre, 200), posNum: three(r.posNum), posSpec: three(r.posSpec),
    description: str(r.description), photoIds: strs(r.photoIds, MAX_PHOTOS), actions: actions(r.actions),
    qteTraiter: num(r.qteTraiter), decision: strs(r.decision, 8), decisionNote: str(r.decisionNote),
    decRespNom: str(r.decRespNom, 200), decRespDate: day(r.decRespDate), decDirNom: str(r.decDirNom, 200), decDirDate: day(r.decDirDate),
    resultats: str(r.resultats), objectif: str(r.objectif), finales: actions(r.finales),
    valRespNom: str(r.valRespNom, 200), valRespDate: day(r.valRespDate), valDirNom: str(r.valDirNom, 200), valDirDate: day(r.valDirDate),
    status: r.status === 'solde' ? 'solde' : 'en_cours', soldeLe: day(r.soldeLe),
    createdBy: typeof r.createdBy === 'string' ? r.createdBy : null, createdByName: str(r.createdByName, 200), createdAt: str(r.createdAt, 40),
    updatedBy: typeof r.updatedBy === 'string' ? r.updatedBy : null, updatedByName: str(r.updatedByName, 200), updatedAt: str(r.updatedAt, 40)
  };
}

/* ---------- lecture ---------- */
export const machineOf = (c: Pick<Constat, 'machineCode' | 'machineName'>) => (c.machineCode ? `${c.machineCode} – ${c.machineName}` : c.machineName);
export const typesText = (c: Pick<Constat, 'types' | 'typeAutre'>) => c.types.map((t) => (t === OTHER_TYPE && c.typeAutre ? c.typeAutre : t)).join(', ');
export const kg = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}\u00a0kg`);
