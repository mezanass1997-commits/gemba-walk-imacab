import type { Constat } from '../types';
import { actionRows, decided, DECISIONS, machineOf, OTHER_TYPE, WASTE_TYPES, type ActionRow } from './constats';
import { resolveRange, type Filters } from './stats';
import { norm, today } from './utils';

/* Indicateurs des constats d'anomalie, communs à l'écran et aux rapports. */
export const TYPE_COLORS: Record<string, string> = { Cuivre: '#d97706', Aluminium: '#2b7de9', PVC: '#0d9488', 'PR / PE': '#9333ea', Câble: '#db2777', Autre: '#64748b' };

/** Mêmes filtres que les écarts ; statut « resolu » = constat soldé */
export function filterConstats(list: Constat[], f: Filters, todayStr = today()): Constat[] {
  const r = resolveRange(f, todayStr);
  return list.filter((c) => (!r.from || c.date >= r.from) && (!r.to || c.date <= r.to) && (!f.machineId || c.machineId === f.machineId) && (!f.zoneId || c.zoneId === f.zoneId)
    && (!f.status || (f.status === 'resolu') === (c.status === 'solde')));
}
export const newestFirst = (a: Constat, b: Constat) => (b.date + b.time + b.ref).localeCompare(a.date + a.time + a.ref);
const round = (v: number) => Math.round(v * 100) / 100;
export const kgOf = (list: Constat[]) => round(list.reduce((s, c) => s + (c.quantite ?? 0), 0));

export interface ConstatGroup { key: string; label: string; full: string; constats: number; kg: number; open: number; }
export interface ConstatStats {
  list: Constat[]; total: number; kg: number; open: number; solved: number; waiting: number; withoutKg: number;
  actions: { rows: ActionRow[]; total: number; done: number; open: number; late: number };
  byMachine: ConstatGroup[]; byType: (ConstatGroup & { color: string })[]; byDecision: { label: string; constats: number; kg: number }[];
}

export function constatStats(input: Constat[], todayStr = today()): ConstatStats {
  const list = [...input].sort(newestFirst);
  const add = (m: Map<string, ConstatGroup>, key: string, label: string, full: string, c: Constat) => {
    const g = m.get(key) ?? { key, label, full, constats: 0, kg: 0, open: 0 };
    g.constats++; g.kg = round(g.kg + (c.quantite ?? 0)); if (c.status !== 'solde') g.open++; m.set(key, g);
  };
  const machines = new Map<string, ConstatGroup>(), types = new Map<string, ConstatGroup>();
  // un constat à plusieurs types compte dans chacun ; la matière précisée derrière « Autre » reste dans « Autre »
  for (const t of [...WASTE_TYPES, OTHER_TYPE]) types.set(t, { key: t, label: t, full: t, constats: 0, kg: 0, open: 0 });
  for (const c of list) {
    add(machines, c.machineId ?? `lieu:${norm(c.machineName)}`, c.machineCode || c.machineName, machineOf(c), c);
    for (const t of new Set(c.types)) add(types, types.has(t) ? t : OTHER_TYPE, t, t, c);
  }
  const rows = actionRows(list, todayStr), done = rows.filter((r) => r.a.etat === 'solde').length;
  const decisions = DECISIONS.map((label) => { const l = list.filter((c) => c.decision.includes(label)); return { label, constats: l.length, kg: round(l.reduce((s, c) => s + (c.qteTraiter ?? c.quantite ?? 0), 0)) }; });
  const open = list.filter((c) => c.status !== 'solde');
  return {
    list, total: list.length, kg: kgOf(list), open: open.length, solved: list.length - open.length, waiting: open.filter((c) => !decided(c)).length, withoutKg: list.filter((c) => c.quantite === null).length,
    actions: { rows, total: rows.length, done, open: rows.length - done, late: rows.filter((r) => r.late).length },
    byMachine: [...machines.values()].sort((a, b) => b.kg - a.kg || b.constats - a.constats || a.label.localeCompare(b.label, 'fr')),
    byType: [...types.values()].map((t) => ({ ...t, color: TYPE_COLORS[t.key] ?? TYPE_COLORS.Autre })), byDecision: decisions
  };
}
/** Sources des Pareto : quantité de déchet, ou nombre de constats */
export const byKg = (g: ConstatGroup[]) => g.map((x) => ({ key: x.key, label: x.label, full: x.full, count: x.kg }));
export const byCount = (g: ConstatGroup[]) => g.map((x) => ({ key: x.key, label: x.label, full: x.full, count: x.constats }));
/** 42.5 → « 42,5 kg » (graphiques et classements) */
export const fmtKg = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0kg`;
