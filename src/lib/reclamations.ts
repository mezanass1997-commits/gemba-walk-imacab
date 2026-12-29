import type { Profile, Reclamation, Sens, StatutRecl } from '../types';
import { resolveRange, type Filters } from './stats';
import { norm, parseISODate, today } from './utils';

/* Constat anomalie déchet : mêmes rubriques que le classeur « Suivi des réclamations déchets ».
   Deux parties : l'agent 5S réclame au service déchet, et le service déchet réclame à la production. */
export const VALORISATION = 'Valorisation déchets', PRODUCTION = 'Production', METHODES = 'Méthodes et 5S';
/** Services qui peuvent être chargés de l'action */
export const SERVICES = [VALORISATION, 'Agent 5S', PRODUCTION, 'Chaudronnerie', 'Maintenance', 'Direction'];
export const PARTIES: Record<Sens, { titre: string; detail: string; signale: string; vers: string; signatures: [string, string] }> = {
  vers_dechet: { titre: 'Partie Production', detail: 'L’agent 5S réclame au service déchet', signale: METHODES, vers: 'Service déchet', signatures: ['Agent 5S', 'Valorisation des déchets'] },
  vers_prod: { titre: 'Partie Service déchet', detail: 'Le service déchet réclame à la production', signale: VALORISATION, vers: 'Production', signatures: ['Valorisation des déchets', 'Production'] }
};
export const SENS = Object.keys(PARTIES) as Sens[];
export const ZONE_DECHETS = 'Zone déchets';
export const MAX_PHOTOS = 4;

/* ---------- anomalies proposées ---------- */
export const TYPES_PROBLEME = [
  { id: 'ramassage', label: 'Ramassage et vidage', color: '#2b7de9' }, { id: 'tri', label: 'Tri et mélange', color: '#d97706' }, { id: 'sol', label: 'Propreté du sol', color: '#0d9488' },
  { id: 'place', label: 'Place et nom des bennes', color: '#9333ea' }, { id: 'bennes', label: 'Bennes et bacs à fournir ou réparer', color: '#db2777' }, { id: 'souslongueurs', label: 'Sous-longueurs', color: '#4d7c0f' },
  { id: 'autre', label: 'Autre', color: '#64748b' }
];
export const typeLabel = (id: string) => TYPES_PROBLEME.find((t) => t.id === id)?.label ?? 'Autre';
export interface Anomalie { nom: string; type: string; action: string; impact: string; service: string; }
export const AUTRE = 'Autre';
/** Clé du réglage partagé qui remplace la liste ci-dessous une fois modifiée par l'administrateur */
export const ANOMALIES_KEY = 'anomaliesDechet';
const a = (type: string, nom: string, action: string, impact: string, service: string): Anomalie => ({ nom, type, action, impact, service });
export const ANOMALIES: Anomalie[] = [
  a('ramassage', 'Benne non vidée', 'Vider la benne chaque jour.', 'Pas de débordement', VALORISATION),
  a('ramassage', 'Benne vidée à moitié, déchets tassés au fond', 'Retourner ou basculer toute la benne dans celle du collecteur.', 'Benne libérée, moins de balayage', VALORISATION),
  a('ramassage', 'Ramassage sans heure fixe', 'Fixer une plage horaire de ramassage.', 'Collecte fluide, sans débordement', VALORISATION),
  a('ramassage', 'Déchets non évacués', 'Évacuer tous les déchets le jour même.', 'Atelier dégagé', VALORISATION),
  a('ramassage', 'Grand bac plein, non évacué', 'Remplir la feuille Mise en déchet (PS-10/FO-17) et suivre la procédure normale.', 'Bac libéré, sortie tracée', VALORISATION),
  a('ramassage', 'Sacs sans point de regroupement', 'Ramasser les sacs chaque jour, en même temps que les bennes de purge.', 'Évacuation régulière, atelier moins encombré', VALORISATION),
  a('tri', 'Déchets mélangés', 'Séparer cuivre, aluminium, câbles gainés, papier et plastique.', 'Déchets valorisables, moins de tri à refaire', PRODUCTION),
  a('tri', 'Déchets mélangés rangés au sol', 'Les mettre dans le grand bac. Bac plein : feuille Mise en déchet (PS-10/FO-17).', 'Sol dégagé, déchets regroupés', VALORISATION),
  a('tri', 'Granulés mélangés (PVC, PE, talc)', 'Mettre chaque matière dans son sac.', 'Pas de confusion avec les matières recyclables', PRODUCTION),
  a('tri', 'Benne à moitié pleine au changement de matière', 'Règle des 2 bennes : retirer tout de suite celle qui ne sert pas, même à moitié remplie.', 'Zéro mélange de purges, espace libéré au poste', VALORISATION),
  a('tri', 'Déchets non coupés', 'Couper les chutes avant de les mettre dans la benne.', 'Benne mieux remplie', PRODUCTION),
  a('sol', 'Chutes de fils au sol', 'Basculer la benne au lieu de transférer à la main, et ramasser les chutes aussitôt.', 'Sol propre', VALORISATION),
  a('sol', 'Déchets au sol ou débordement', 'Évacuer le trop-plein et nettoyer la zone.', 'Zone propre et sûre', VALORISATION),
  a('place', 'Benne pas à son emplacement', 'Remettre la benne à sa place après le vidage.', 'Benne disponible au poste', VALORISATION),
  a('place', 'Benne sans nom', 'Lui donner son nom : filière, machine et N°.', 'Benne suivie dans le fichier', 'Agent 5S'),
  a('bennes', 'Benne manquante', 'Demander une benne. Priorité aux services qui n’en ont jamais reçu.', 'Une benne à chaque poste', 'Chaudronnerie'),
  a('bennes', 'Benne abîmée ou mal adaptée', 'Demander la réparation ou le remplacement.', 'Benne sûre et facile à vider', 'Chaudronnerie'),
  a('bennes', 'Pas de bac pour les petits câbles', 'Créer un bac dédié aux petits câbles.', 'Sol propre, petits câbles récupérés', 'Chaudronnerie'),
  a('bennes', 'Pas de grand bac pour les déchets mélangés', 'Créer un grand bac pour les déchets mélangés.', 'Sol dégagé, déchets regroupés', 'Chaudronnerie'),
  a('bennes', 'Pas de sac ou de contenant au poste', 'Donner des sacs et des contenants étiquetés.', 'Rien au sol autour du poste', VALORISATION),
  a('souslongueurs', 'Palettes de sous-longueurs dispersées', 'Les regrouper dans une zone tampon marquée au sol.', 'Allées et postes dégagés', PRODUCTION),
  a('souslongueurs', 'Bon de mise en déchet signé en retard', 'Fixer un créneau de signature chaque semaine.', 'Évacuation débloquée', 'Direction'),
  a('souslongueurs', 'Fiche de palette illisible', 'Imprimer l’étiquette standard depuis Gprod.', 'Palettes identifiées et inventoriées', PRODUCTION)
];
/** Service chargé de l'action : celui de l'anomalie, sans jamais renvoyer la réclamation à celui qui la fait */
export function serviceFor(sens: Sens, anomalie?: Pick<Anomalie, 'service'>): string {
  const s = anomalie?.service ?? '';
  return sens === 'vers_dechet' ? (!s || s === PRODUCTION ? VALORISATION : s) : !s || s === VALORISATION ? PRODUCTION : s;
}

/* ---------- contrôle des données reçues ou importées ---------- */
const str = (v: unknown, n = 2000) => (typeof v === 'string' ? v.slice(0, n) : '');
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_PHOTOS) : []);
export function sanitizeAnomalies(v: unknown): Anomalie[] {
  if (!Array.isArray(v)) return ANOMALIES;
  return v.filter((x) => x && typeof x === 'object' && str(x.nom).trim() && norm(str(x.nom)) !== norm(AUTRE)).slice(0, 200)
    .map((x) => ({ nom: str(x.nom, 200).trim(), type: TYPES_PROBLEME.some((t) => t.id === x.type) ? x.type : 'autre', action: str(x.action), impact: str(x.impact, 500), service: SERVICES.includes(x.service) ? x.service : VALORISATION }));
}
export function sanitizeReclamation(r: any): Reclamation | null {
  if (!r || typeof r.id !== 'string' || !day(r.date) || typeof r.anomalie !== 'string' || !(r.sens in PARTIES)) return null;
  return {
    id: r.id, ref: str(r.ref, 60), sens: r.sens, date: day(r.date), delai: day(r.delai),
    zoneId: typeof r.zoneId === 'string' ? r.zoneId : null, zoneName: str(r.zoneName, 200), machineId: typeof r.machineId === 'string' ? r.machineId : null, machineCode: str(r.machineCode, 60), machineName: str(r.machineName, 200),
    benne: str(r.benne, 120), anomalie: str(r.anomalie, 200), typeProbleme: TYPES_PROBLEME.some((t) => t.id === r.typeProbleme) ? r.typeProbleme : 'autre', description: str(r.description),
    signalePar: str(r.signalePar, 120), serviceSignale: str(r.serviceSignale, 120), serviceAgit: str(r.serviceAgit, 120), action: str(r.action), impact: str(r.impact, 500), photosAvant: ids(r.photosAvant),
    statut: r.statut === 'traite' ? 'traite' : 'en_cours', actionRealisee: str(r.actionRealisee), traitePar: str(r.traitePar, 200), traiteLe: day(r.traiteLe), photosApres: ids(r.photosApres), signe: r.signe === true,
    createdBy: typeof r.createdBy === 'string' ? r.createdBy : null, createdByName: str(r.createdByName, 200), createdAt: str(r.createdAt, 40),
    updatedBy: typeof r.updatedBy === 'string' ? r.updatedBy : null, updatedByName: str(r.updatedByName, 200), updatedAt: str(r.updatedAt, 40)
  };
}

/* ---------- lecture ---------- */
export const STATUTS: { id: StatutRecl; label: string }[] = [{ id: 'en_cours', label: 'En cours' }, { id: 'traite', label: 'Traité' }];
export type Situation = 'En cours' | 'En retard' | 'Traité';
export function situation(r: Pick<Reclamation, 'statut' | 'delai'>, t = today()): Situation {
  if (r.statut === 'traite') return 'Traité';
  return r.delai && r.delai < t ? 'En retard' : 'En cours';
}
/** Le service qui agit a-t-il déjà rempli quelque chose ? */
export const commence = (r: Reclamation) => r.statut === 'traite' || !!(r.actionRealisee || r.traitePar || r.photosApres.length);
/** Jours entre le constat et son traitement (ou aujourd'hui) */
export const jours = (r: Pick<Reclamation, 'date' | 'traiteLe' | 'statut'>, t = today()) => Math.max(0, Math.round((parseISODate(r.statut === 'traite' && r.traiteLe ? r.traiteLe : t).getTime() - parseISODate(r.date).getTime()) / 864e5));
export const lieuOf = (r: Pick<Reclamation, 'machineCode' | 'machineName'>) => (r.machineCode ? `${r.machineCode} – ${r.machineName}` : r.machineName);
export const plusRecent = (x: Reclamation, y: Reclamation) => (y.date + y.createdAt).localeCompare(x.date + x.createdAt);
/** À traiter : les délais les plus proches d'abord */
export const plusUrgent = (x: Reclamation, y: Reclamation) => (x.delai || '9').localeCompare(y.delai || '9') || plusRecent(x, y);
/** « CENTRALE PVC » → « CPVC », « EXT » → « EXT » : code de la zone dans le N° du constat */
export function zoneCode(name: string): string {
  const w = norm(name).toUpperCase().replace(/[^A-Z0-9 -]/g, '').split(/\s+/).filter(Boolean);
  const joined = w.join('');
  return (joined.length <= 8 ? joined : w.length > 1 ? w.slice(0, -1).map((x) => x[0]).join('') + w[w.length - 1] : joined).slice(0, 8) || 'ZONE';
}
/** N° du constat : suite de numéros par zone, pour que deux agents de zones différentes n'aient jamais le même */
export function nextNumero(zoneName: string, deLaZone: Pick<Reclamation, 'ref'>[]): string {
  const max = deLaZone.reduce((m, r) => Math.max(m, parseInt(/(\d+)$/.exec(r.ref)?.[1] ?? '0', 10)), 0);
  return `R-${zoneCode(zoneName)}-${String(max + 1).padStart(3, '0')}`;
}

/* ---------- droits (les mêmes que dans firestore.rules) ---------- */
const adm = (p: Profile | null) => !p || p.role === 'admin';
/** L'agent 5S saisit la partie Production, le service déchet la sienne, l'administrateur les deux */
export const canCreate = (sens: Sens, p: Profile | null) => adm(p) || (p!.role === 'dechet' ? 'vers_prod' : 'vers_dechet') === sens;
/** Partie « réclamation » : auteur (tant que ce n'est pas traité) ou administrateur. La partie « traitement » est ouverte aux deux services. */
export const canEdit = (r: Reclamation, p: Profile | null) => adm(p) || (r.statut !== 'traite' && !!r.createdBy && r.createdBy === p!.uid);

/* ---------- filtres et indicateurs ---------- */
export function filterReclamations(list: Reclamation[], f: Filters, t = today(), sens: Sens | '' = ''): Reclamation[] {
  const r = resolveRange(f, t);
  return list.filter((c) => (!r.from || c.date >= r.from) && (!r.to || c.date <= r.to) && (!f.machineId || c.machineId === f.machineId) && (!f.zoneId || c.zoneId === f.zoneId) && (!sens || c.sens === sens));
}
export interface Groupe { key: string; label: string; recues: number; aTraiter: number; traitees: number; retard: number; /** % ; null sans réclamation */ taux: number | null; /** % des traitées ; null si aucune */ dansDelai: number | null; delaiMoyen: number | null; }
export interface ReclStats extends Groupe { list: Reclamation[]; signes: number; parZone: Groupe[]; parService: Groupe[]; parType: (Groupe & { color: string })[]; parSignale: Groupe[]; parAnomalie: Groupe[]; parMachine: Groupe[]; }
function groupe(key: string, label: string, l: Reclamation[], t: string): Groupe {
  const ok = l.filter((r) => r.statut === 'traite'), dates = ok.filter((r) => r.traiteLe && r.delai);
  return { key, label, recues: l.length, aTraiter: l.length - ok.length, traitees: ok.length, retard: l.filter((r) => situation(r, t) === 'En retard').length, taux: l.length ? (ok.length / l.length) * 100 : null,
    dansDelai: ok.length ? (dates.filter((r) => r.traiteLe <= r.delai).length / ok.length) * 100 : null, delaiMoyen: ok.length ? ok.reduce((s, r) => s + jours(r, t), 0) / ok.length : null };
}
export function reclStats(input: Reclamation[], t = today()): ReclStats {
  const list = [...input].sort(plusRecent);
  const by = (key: (r: Reclamation) => string, label: (r: Reclamation) => string, base: [string, string][] = []) => {
    const m = new Map<string, { label: string; l: Reclamation[] }>(base.map(([k, x]) => [k, { label: x, l: [] }]));
    for (const r of list) { const k = key(r), g = m.get(k) ?? { label: label(r), l: [] }; g.l.push(r); m.set(k, g); }
    return [...m].map(([k, g]) => groupe(k, g.label, g.l, t));
  };
  const desc = (g: Groupe[]) => g.sort((x, y) => y.recues - x.recues || x.label.localeCompare(y.label, 'fr'));
  return {
    ...groupe('total', 'Total', list, t), list, signes: list.filter((r) => r.signe).length,
    parZone: by((r) => r.zoneId ?? r.zoneName, (r) => r.zoneName || 'Sans zone').sort((x, y) => x.label.localeCompare(y.label, 'fr')),
    parService: by((r) => r.serviceAgit, (r) => r.serviceAgit || '—', SERVICES.map((s) => [s, s])),
    parType: by((r) => r.typeProbleme, (r) => typeLabel(r.typeProbleme), TYPES_PROBLEME.map((x) => [x.id, x.label])).map((g) => ({ ...g, color: TYPES_PROBLEME.find((x) => x.id === g.key)?.color ?? '#64748b' })),
    parSignale: by((r) => r.serviceSignale, (r) => r.serviceSignale || '—', [[METHODES, METHODES], [VALORISATION, VALORISATION]]),
    parAnomalie: desc(by((r) => norm(r.anomalie), (r) => r.anomalie)),
    parMachine: desc(by((r) => r.machineId ?? `lieu:${r.zoneId}:${norm(r.machineName)}`, (r) => (r.machineId ? lieuOf(r) : `${r.machineName} (${r.zoneName})`)))
  };
}
/** Source des Pareto */
export const forPareto = (g: Groupe[]) => g.map((x) => ({ key: x.key, label: x.label, full: x.label, count: x.recues }));
export const fmtTaux = (v: number | null) => (v === null ? '—' : `${Math.round(v)} %`);
export const fmtJours = (v: number | null) => (v === null ? '—' : v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));
