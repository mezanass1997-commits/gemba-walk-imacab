import type { Constat, Deviation, Inspection, Machine } from '../types';
import { kgOf } from './constatStats';
import { enteredOn, isoWeek, mondayOf, weekLabel } from './hebdo';
import { monthLabel, MONTHS_FR } from './stats';
import { addDays, parseISODate, pct, toISODate } from './utils';

/* Tableau de bord : évolution des trois suivis sur les mêmes périodes (12 semaines ou 12 mois). */
export type Step = 'semaine' | 'mois';
export interface Bucket { key: string; from: string; to: string; label: string; full: string; }
export function buckets(step: Step, todayStr: string, n = 12): Bucket[] {
  if (step === 'semaine') {
    const cur = mondayOf(todayStr);
    return Array.from({ length: n }, (_, i) => { const from = addDays(cur, -7 * (n - 1 - i)); return { key: from, from, to: addDays(from, 6), label: `S${isoWeek(from).week}`, full: weekLabel(from) }; });
  }
  const d = parseISODate(todayStr);
  return Array.from({ length: n }, (_, i) => {
    const m = new Date(d.getFullYear(), d.getMonth() - (n - 1 - i), 1), from = toISODate(m), ym = from.slice(0, 7);
    return { key: ym, from, to: toISODate(new Date(m.getFullYear(), m.getMonth() + 1, 0)), label: MONTHS_FR[m.getMonth()].slice(0, m.getMonth() === 5 || m.getMonth() === 6 ? 4 : 3), full: monthLabel(ym) };
  });
}
const within = (d: string, b: Bucket) => d >= b.from && d <= b.to;

export interface TourPoint { key: string; label: string; full: string; releves: number; soldes: number; realisation: number; }
/** Par période : écarts relevés, écarts soldés (à leur date de solde), machines auditées au moins une fois (% du parc actif) */
export function tourSeries(devs: Deviation[], insps: Inspection[], machines: Machine[], list: Bucket[]): TourPoint[] {
  const active = new Set(machines.filter((m) => m.active).map((m) => m.id));
  return list.map((b) => ({
    key: b.key, label: b.label, full: b.full,
    releves: devs.filter((d) => within(d.date, b)).length,
    soldes: devs.filter((d) => d.status === 'resolu' && within(d.resolutionDate || enteredOn(d), b)).length,
    realisation: pct(new Set(insps.filter((i) => i.status !== 'en_cours' && active.has(i.machineId) && within(i.date, b)).map((i) => i.machineId)).size, active.size)
  }));
}
export interface ConstatPoint { key: string; label: string; full: string; constats: number; kg: number; }
export function constatSeries(constats: Constat[], list: Bucket[]): ConstatPoint[] {
  return list.map((b) => { const l = constats.filter((c) => within(c.date, b)); return { key: b.key, label: b.label, full: b.full, constats: l.length, kg: kgOf(l) }; });
}
/** Période en cours comparée à la précédente */
export function trend<T>(series: T[], get: (p: T) => number): { now: number; diff: number } {
  const now = series.length ? get(series[series.length - 1]) : 0, prev = series.length > 1 ? get(series[series.length - 2]) : 0;
  return { now, diff: Math.round((now - prev) * 100) / 100 };
}
