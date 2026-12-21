import type { Machine } from '../types';
import type { Filters, Stats } from './stats';
import { norm } from './utils';

/** Ligne des indicateurs par machine (tableau de bord et rapport PowerPoint) */
export interface MachineIndicator {
  id: string; code: string; name: string; zone: string;
  inspections: number; total: number; open: number; critical: number;
  /** part des écarts de la période (%) */
  pct: number;
  /** % d'écarts soldés, null s'il n'y a pas d'écart */
  solved: number | null;
}

/** Toutes les machines actives du périmètre (même sans écart), plus les machines retirées qui ont encore des écarts */
export function machineIndicatorRows(s: Stats, machines: Machine[], filters: Filters, zoneName: (id: string | null) => string): MachineIndicator[] {
  const byId = new Map(s.byMachine.map((m) => [m.machineId, m]));
  const scope = machines.filter((m) => m.active && (!filters.machineId || m.id === filters.machineId) && (!filters.zoneId || m.zoneId === filters.zoneId));
  const ids = new Set(scope.map((m) => m.id));
  const solved = (total: number, open: number) => (total ? ((total - open) / total) * 100 : null);
  return [
    ...scope.map((m) => {
      const st = byId.get(m.id);
      const total = st?.total ?? 0, open = st?.open ?? 0;
      return { id: m.id, code: m.code, name: m.name, zone: zoneName(m.zoneId), inspections: st?.inspections ?? 0, total, open, critical: st?.critical ?? 0, pct: st?.pct ?? 0, solved: solved(total, open) };
    }),
    ...s.byMachine.filter((m) => !ids.has(m.machineId) && m.total > 0)
      .map((m) => ({ id: m.machineId, code: m.code, name: m.name, zone: m.zoneName, inspections: m.inspections, total: m.total, open: m.open, critical: m.critical, pct: m.pct, solved: solved(m.total, m.open) }))
  ].sort((a, b) => b.total - a.total || b.critical - a.critical || a.name.localeCompare(b.name, 'fr', { numeric: true }));
}

export type ParetoKind = 'machines' | 'categories' | 'types';
/** Éléments d'un Pareto des écarts : par machine, par catégorie ou par type (intitulé) d'écart */
export function paretoItems(s: Stats, kind: ParetoKind): { key: string; label: string; full: string; count: number }[] {
  if (kind === 'machines') return s.byMachine.map((m) => ({ key: m.machineId, label: m.code || m.name, full: m.code ? `${m.code} – ${m.name}` : m.name, count: m.total }));
  if (kind === 'categories') return s.byCategory.map((c) => ({ key: c.id, label: c.name, full: c.name, count: c.count }));
  const m = new Map<string, { label: string; count: number }>();
  for (const d of s.devs) { const k = norm(d.title.trim()); const e = m.get(k); if (e) e.count++; else m.set(k, { label: d.title.trim(), count: 1 }); }
  return [...m.entries()].map(([key, v]) => ({ key, label: v.label, full: v.label, count: v.count }));
}
