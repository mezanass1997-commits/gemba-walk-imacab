import type { Constat, ConstatStatus, Profile, WasteAction } from '../types';
import { today } from './utils';

/* Page « Constat anomalie déchet » : mêmes rubriques que la fiche papier « Fiche de traitement des déchets de production ». */
export const WASTE_TYPES = ['Cuivre', 'Aluminium', 'PVC', 'PR / PE', 'Câble'];
export const OTHER_TYPE = 'Autre';
export const DECISIONS = ['Recycler', 'Réutiliser', 'Vendre', 'Éliminer'];
export const MAX_PHOTOS = 8;
/** Limite des règles Firestore, par liste d'actions */
export const MAX_ACTIONS = 60;
export const constatStatusLabel = (s: ConstatStatus) => (s === 'solde' ? 'Soldé' : 'En cours');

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
/** « 12,5 » ou « 12.5 » → 12.5 ; null si vide, NaN si illisible */
export function parseKg(s: string): number | null {
  const t = s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').replace(/kg$/i, '');
  if (!t) return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
export const decided = (c: Pick<Constat, 'decision'>) => c.decision.length > 0;
export const isLate = (a: WasteAction, t = today()) => a.etat !== 'solde' && !!a.delai && a.delai < t;

export type ActionKind = 'actions' | 'finales';
export interface ActionRow { constat: Constat; kind: ActionKind; a: WasteAction; late: boolean; }
/** Toutes les actions (plan d'action et actions finales) : en retard d'abord, puis par délai, les soldées à la fin */
export function actionRows(list: Constat[], t = today()): ActionRow[] {
  const rows = list.flatMap((constat) => (['actions', 'finales'] as const).flatMap((kind) => constat[kind].map((a) => ({ constat, kind, a, late: isLate(a, t) }))));
  const rank = (r: ActionRow) => (r.a.etat === 'solde' ? 2 : r.a.delai ? 0 : 1);
  return rows.sort((x, y) => rank(x) - rank(y) || (rank(x) === 2 ? y.a.soldeLe.localeCompare(x.a.soldeLe) : x.a.delai.localeCompare(y.a.delai)) || y.constat.date.localeCompare(x.constat.date));
}
export function constatProgress(c: Constat, t = today()) {
  const all = [...c.actions, ...c.finales];
  return { total: all.length, done: all.filter((a) => a.etat === 'solde').length, late: all.filter((a) => isLate(a, t)).length };
}

/* ---------- droits (les mêmes que dans firestore.rules) ---------- */
const adm = (p: Profile | null) => !p || p.role === 'admin';
/** Informations du constat : auteur ou administrateur ; un constat soldé n'est plus modifié que par l'administrateur */
export const canEditConstat = (c: Constat, p: Profile | null) => adm(p) || (c.status !== 'solde' && !!c.createdBy && c.createdBy === p!.uid);
/** Actions, résultats, photos : tout agent de la zone tant que le constat n'est pas soldé */
export const canFollowConstat = (c: Constat, p: Profile | null) => adm(p) || c.status !== 'solde';
/** Décision et validation (Responsable Production, Directeur Production) : saisies par l'administrateur */
export const canDecide = (p: Profile | null) => adm(p);
export const canDeleteConstat = (c: Constat, p: Profile | null) => adm(p) || (canEditConstat(c, p) && !decided(c));
