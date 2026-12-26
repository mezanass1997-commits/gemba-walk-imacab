import type { Category, Deviation, Inspection, Machine, Operator, Severity, DevStatus, CategoryKey } from '../types';
import { pad, pct, addDays, parseISODate, toISODate } from './utils';
import { isCritical } from './defaults';
import { opIdsOf, opsOf } from './operators';
import { isoWeek, mondayOf, weekLabel, weekShort, type TourKind } from './hebdo';

export type Period = 'today' | 'yesterday' | 'week' | 'month' | 'monthpick' | 'weekpick' | 'custom' | 'all';

export interface Filters {
  period: Period;
  month: string;      // AAAA-MM, utilisé avec period = 'monthpick'
  week: string;       // lundi (AAAA-MM-JJ), utilisé avec period = 'weekpick' ; vide = semaine en cours
  from: string;
  to: string;
  machineId: string;
  zoneId: string;
  operatorId: string;
  shiftId: string;
  categoryId: string;
  severity: '' | Severity;
  status: '' | DevStatus | 'non_resolu';
}

export const EMPTY_FILTERS: Filters = {
  period: 'today', month: '', week: '', from: '', to: '', machineId: '', zoneId: '', operatorId: '', shiftId: '', categoryId: '', severity: '', status: ''
};

export const PERIOD_LABELS: Record<Period, string> = {
  today: "Aujourd'hui", yesterday: 'Hier', week: 'Cette semaine', month: 'Ce mois', monthpick: 'Mois…', weekpick: 'Semaine…', custom: 'Personnalisée', all: 'Tout'
};

/** Résout la période en bornes AAAA-MM-JJ incluses (null = pas de borne) */
export function resolveRange(f: Pick<Filters, 'period' | 'from' | 'to'> & { month?: string; week?: string }, todayStr: string): { from: string | null; to: string | null } {
  switch (f.period) {
    case 'today': return { from: todayStr, to: todayStr };
    case 'yesterday': { const y = addDays(todayStr, -1); return { from: y, to: y }; }
    case 'week': {
      const d = parseISODate(todayStr);
      const dow = (d.getDay() + 6) % 7; // lundi = 0
      return { from: addDays(todayStr, -dow), to: todayStr };
    }
    case 'month': { const d = parseISODate(todayStr); return { from: toISODate(new Date(d.getFullYear(), d.getMonth(), 1)), to: todayStr }; }
    case 'monthpick': {
      const m = /^(\d{4})-(\d{2})$/.test(f.month ?? '') ? f.month! : todayStr.slice(0, 7);
      const [y, mo] = m.split('-').map(Number);
      return { from: `${m}-01`, to: toISODate(new Date(y, mo, 0)) };   // dernier jour du mois
    }
    case 'weekpick': { const m = mondayOf(f.week || todayStr); return { from: m, to: addDays(m, 6) }; }
    case 'custom': return { from: f.from || null, to: f.to || null };
    default: return { from: null, to: null };
  }
}

const inRange = (date: string, r: { from: string | null; to: string | null }) =>
  (!r.from || date >= r.from) && (!r.to || date <= r.to);

export function filterInspections(list: Inspection[], f: Filters, todayStr: string): Inspection[] {
  const r = resolveRange(f, todayStr);
  return list.filter((i) =>
    inRange(i.date, r) &&
    (!f.machineId || i.machineId === f.machineId) &&
    (!f.zoneId || i.zoneId === f.zoneId) &&
    (!f.operatorId || opIdsOf(i).includes(f.operatorId)) &&
    (!f.shiftId || i.shiftId === f.shiftId));
}

export function filterDeviations(list: Deviation[], f: Filters, todayStr: string): Deviation[] {
  const r = resolveRange(f, todayStr);
  return list.filter((d) =>
    inRange(d.date, r) &&
    (!f.machineId || d.machineId === f.machineId) &&
    (!f.zoneId || d.zoneId === f.zoneId) &&
    (!f.operatorId || opIdsOf(d).includes(f.operatorId)) &&
    (!f.shiftId || d.shiftId === f.shiftId) &&
    (!f.categoryId || d.categoryId === f.categoryId) &&
    (!f.severity || d.severity === f.severity) &&
    (!f.status || (f.status === 'non_resolu' || f.status === 'en_cours' || f.status === 'ouvert' ? d.status !== 'resolu' : d.status === f.status)));
}

export type FixedBucket = 's5' | 'nc' | 'dechets' | 'securite' | 'autres';
export function bucketOf(key: CategoryKey): FixedBucket {
  switch (key) {
    case '5s': return 's5';
    case 'nc': return 'nc';
    case 'dechets': return 'dechets';
    case 'securite': return 'securite';
    default: return 'autres';
  }
}
export interface Buckets { s5: number; nc: number; dechets: number; securite: number; autres: number; }
const emptyBuckets = (): Buckets => ({ s5: 0, nc: 0, dechets: 0, securite: 0, autres: 0 });

export interface CategoryStat { id: string; name: string; color: string; count: number; pct: number; open: number; resolved: number; critical: number; }
export interface MachineStat extends Buckets {
  machineId: string; code: string; name: string; zoneName: string; type: string;
  operators: string[]; inspections: number; total: number; pct: number; open: number; critical: number;
}
export interface OperatorStat extends Buckets {
  operatorId: string; name: string; matricule: string; machines: string[];
  inspections: number; total: number; pct: number; open: number; critical: number;
}
export interface Stats {
  devs: Deviation[];
  insps: Inspection[];
  totalMachines: number;
  inspectedMachines: number;
  completion: number;
  totalDeviations: number;
  openDeviations: number;
  criticalDeviations: number;
  operatorsInvolved: number;
  inspectionsCount: number;
  compliantInspections: number;
  byCategory: CategoryStat[];
  byMachine: MachineStat[];
  byOperator: OperatorStat[];
  bySeverity: { id: Severity; count: number; pct: number }[];
  byStatus: { id: DevStatus; count: number; pct: number }[];
  byDay: { date: string; count: number }[];
  topTitles: { title: string; count: number }[];
}

export interface StatsInput {
  deviations: Deviation[];
  inspections: Inspection[];
  machines: Machine[];
  operators: Operator[];
  categories: Category[];
}

export function computeStats(input: StatsInput, f: Filters, todayStr: string): Stats {
  const devs = filterDeviations(input.deviations, f, todayStr);
  const insps = filterInspections(input.inspections, f, todayStr);
  const total = devs.length;

  // Parc machines actif dans le périmètre filtré
  const scopeMachines = input.machines.filter((m) => m.active &&
    (!f.machineId || m.id === f.machineId) && (!f.zoneId || m.zoneId === f.zoneId));
  const scopeIds = new Set(scopeMachines.map((m) => m.id));
  // Une inspection « en cours » (fiche ouverte sans constat) n'est pas comptée comme réalisée
  const done = insps.filter((i) => i.status !== 'en_cours');
  const inspectedIds = new Set(done.map((i) => i.machineId).filter((id) => scopeIds.has(id)));
  const totalMachines = scopeMachines.length;
  const inspectedMachines = inspectedIds.size;

  const operatorIds = new Set<string>();
  done.forEach((i) => opIdsOf(i).forEach((id) => operatorIds.add(id)));
  devs.forEach((d) => opIdsOf(d).forEach((id) => operatorIds.add(id)));

  // Catégories
  const catMap = new Map<string, CategoryStat>();
  [...input.categories].sort((a, b) => a.order - b.order).forEach((c) => {
    if (c.active || devs.some((d) => d.categoryId === c.id))
      catMap.set(c.id, { id: c.id, name: c.name, color: c.color, count: 0, pct: 0, open: 0, resolved: 0, critical: 0 });
  });
  for (const d of devs) {
    let s = catMap.get(d.categoryId);
    if (!s) { s = { id: d.categoryId, name: d.categoryName || 'Catégorie supprimée', color: '#94a3b8', count: 0, pct: 0, open: 0, resolved: 0, critical: 0 }; catMap.set(d.categoryId, s); }
    s.count++;
    if (d.status === 'resolu') s.resolved++; else s.open++;
    if (isCritical(d.severity)) s.critical++;
  }
  const byCategory = [...catMap.values()].map((c) => ({ ...c, pct: pct(c.count, total) }));

  // Machines
  const mMap = new Map<string, MachineStat>();
  const machineById = new Map(input.machines.map((m) => [m.id, m]));
  const zoneOf = (i: { zoneName: string }) => i.zoneName;
  const ensureM = (id: string, code: string, name: string, zoneName: string) => {
    let s = mMap.get(id);
    if (!s) {
      const m = machineById.get(id);
      s = { machineId: id, code: m?.code ?? code, name: m?.name ?? name, zoneName, type: m?.type ?? '', operators: [], inspections: 0, total: 0, pct: 0, open: 0, critical: 0, ...emptyBuckets() };
      mMap.set(id, s);
    }
    return s;
  };
  for (const i of done) {
    const s = ensureM(i.machineId, i.machineCode, i.machineName, zoneOf(i));
    s.inspections++;
    for (const o of opsOf(i)) if (o.name && !s.operators.includes(o.name)) s.operators.push(o.name);
  }
  for (const d of devs) {
    const s = ensureM(d.machineId, d.machineCode, d.machineName, d.zoneName);
    s.total++; s[bucketOf(d.categoryKey)]++;
    if (d.status !== 'resolu') s.open++;
    if (isCritical(d.severity)) s.critical++;
    for (const o of opsOf(d)) if (o.name && !s.operators.includes(o.name)) s.operators.push(o.name);
  }
  const byMachine = [...mMap.values()].map((m) => ({ ...m, pct: pct(m.total, total) }))
    .sort((a, b) => b.total - a.total || b.critical - a.critical || a.name.localeCompare(b.name));

  // Opérateurs
  const oMap = new Map<string, OperatorStat>();
  const opById = new Map(input.operators.map((o) => [o.id, o]));
  const ensureO = (id: string | null, name: string) => {
    const key = id ?? '__none__';
    let s = oMap.get(key);
    if (!s) {
      const o = id ? opById.get(id) : undefined;
      s = { operatorId: key, name: o?.name ?? (name || 'Non renseigné'), matricule: o?.matricule ?? '', machines: [], inspections: 0, total: 0, pct: 0, open: 0, critical: 0, ...emptyBuckets() };
      oMap.set(key, s);
    }
    return s;
  };
  // Plusieurs opérateurs sur la machine : l'inspection et l'écart comptent pour chacun
  const refs = (r: Inspection | Deviation) => { const l = opsOf(r); return l.length ? l : [{ id: null, name: '' }]; };
  for (const i of done) for (const o of refs(i)) {
    const s = ensureO(o.id, o.name);
    s.inspections++;
    if (!s.machines.includes(i.machineName)) s.machines.push(i.machineName);
  }
  for (const d of devs) for (const o of refs(d)) {
    const s = ensureO(o.id, o.name);
    s.total++; s[bucketOf(d.categoryKey)]++;
    if (d.status !== 'resolu') s.open++;
    if (isCritical(d.severity)) s.critical++;
    if (!s.machines.includes(d.machineName)) s.machines.push(d.machineName);
  }
  const byOperator = [...oMap.values()].map((o) => ({ ...o, pct: pct(o.total, total) }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  const sevs: Severity[] = ['0', '25', '50', '75', '100'];
  const bySeverity = sevs.map((id) => { const c = devs.filter((d) => d.severity === id).length; return { id, count: c, pct: pct(c, total) }; });
  const sts: DevStatus[] = ['en_cours', 'resolu'];
  // l'ancien statut « ouvert » compte comme « en cours »
  const byStatus = sts.map((id) => { const c = devs.filter((d) => (d.status === 'resolu' ? 'resolu' : 'en_cours') === id).length; return { id, count: c, pct: pct(c, total) }; });

  const dayMap = new Map<string, number>();
  devs.forEach((d) => dayMap.set(d.date, (dayMap.get(d.date) ?? 0) + 1));
  const byDay = [...dayMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));

  const tMap = new Map<string, number>();
  devs.forEach((d) => { const t = d.title.trim(); if (t) tMap.set(t, (tMap.get(t) ?? 0) + 1); });
  const topTitles = [...tMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([title, count]) => ({ title, count }));

  return {
    devs, insps, totalMachines, inspectedMachines,
    completion: Math.min(100, pct(inspectedMachines, totalMachines)),
    totalDeviations: total,
    openDeviations: devs.filter((d) => d.status !== 'resolu').length,
    criticalDeviations: devs.filter((d) => isCritical(d.severity)).length,
    operatorsInvolved: operatorIds.size,
    inspectionsCount: done.length,
    compliantInspections: done.filter((i) => i.status === 'conforme').length,
    byCategory, byMachine, byOperator, bySeverity, byStatus, byDay, topTitles
  };
}

export function describeRange(f: Filters, todayStr: string): string {
  const r = resolveRange(f, todayStr);
  const fr = (s: string) => s.split('-').reverse().join('/');
  if (!r.from && !r.to) return 'Toutes les données';
  if (f.period === 'monthpick' && r.from) return monthLabel(r.from.slice(0, 7));
  if (f.period === 'weekpick' && r.from) return weekLabel(r.from);
  if (r.from === r.to && r.from) return fr(r.from);
  return `${r.from ? 'du ' + fr(r.from) : 'depuis le début'} ${r.to ? 'au ' + fr(r.to) : "jusqu'à aujourd'hui"}`;
}

/** Titre des rapports : « Rapport Gemba Walk », ou « Rapport Gemba Walk – Semaine 52 » pour la tour de la semaine */
export function reportTitle(f: Filters, todayStr: string, kind: TourKind = 'jour'): string {
  if (kind !== 'hebdo') return 'Rapport Gemba Walk';
  const from = resolveRange(f, todayStr).from;
  if (f.period === 'weekpick' && from) return `Rapport Gemba Walk – ${weekShort(from)}`;
  if ((f.period === 'monthpick' || f.period === 'month') && from) return `Rapport Gemba Walk – Semaines de ${monthLabel(from.slice(0, 7))}`;
  return 'Rapport Gemba Walk – Toutes les semaines';
}
/** Partie « période » du nom des rapports : 2026-12-26, 2026-12 (mois), Semaine_52_2026 ou Semaines_2026-12 */
export function fileStamp(f: Filters, todayStr: string, kind: TourKind = 'jour'): string {
  const from = resolveRange(f, todayStr).from;
  if (kind === 'hebdo' && f.period === 'weekpick' && from) { const w = isoWeek(from); return `Semaine_${pad(w.week)}_${w.year}`; }
  const part = from && (f.period === 'monthpick' || (kind === 'hebdo' && f.period === 'month')) ? from.slice(0, 7) : todayStr;
  return (kind === 'hebdo' ? 'Semaines_' : '') + part;
}

/* ---------- Mois ---------- */
export const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
/** « 2026-11 » → « Novembre 2026 » */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return MONTHS_FR[(m || 1) - 1] + ' ' + y;
}
/** Libellé triable pour les filtres Excel : « 2026-11 Novembre » */
export function monthKeyLabel(date: string): string {
  const ym = date.slice(0, 7);
  return `${ym} ${MONTHS_FR[Number(ym.slice(5, 7)) - 1] ?? ''}`.trim();
}
/** Liste des mois proposés : mois présents dans les données + les 12 derniers mois, du plus récent au plus ancien */
export function monthOptions(todayStr: string, dates: string[] = []): string[] {
  const set = new Set(dates.map((d) => d.slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)));
  const d = parseISODate(todayStr);
  for (let i = 0; i < 12; i++) set.add(toISODate(new Date(d.getFullYear(), d.getMonth() - i, 1)).slice(0, 7));
  return [...set].filter((m) => m <= todayStr.slice(0, 7)).sort().reverse();
}
