import type { Deviation, Inspection, Machine, Reclamation } from '../types';
import { enteredOn, isoWeek, mondayOf, weekLabel, type TourKind } from './hebdo';
import { monthLabel, MONTHS_FR } from './stats';
import { addDays, frDate, frDateLong, parseISODate, pct, toISODate } from './utils';

/* Tableau de bord : les trois suivis sur la période choisie, comparée à la précédente, et leur évolution. */
export type HomePeriod = 'jour' | 'semaine' | 'mois' | 'perso';
export interface HomeFilter { period: HomePeriod; from: string; to: string; }
export interface Range { from: string; to: string; }
type Step = 'jour' | 'semaine' | 'mois' | 'annee';
export interface Bucket extends Range { key: string; label: string; full: string; }
const monthEnd = (from: string) => { const d = parseISODate(from); return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
const monthStart = (day: string, shift = 0) => { const d = parseISODate(day); return toISODate(new Date(d.getFullYear(), d.getMonth() + shift, 1)); };
const daysIn = (r: Range) => Math.round((parseISODate(r.to).getTime() - parseISODate(r.from).getTime()) / 864e5) + 1;

/** Dates personnalisées : une date vide vaut aujourd'hui, l'ordre est remis si besoin */
export function customRange(f: HomeFilter, today: string): Range { const a = f.from || f.to || today, b = f.to || f.from || today; return a <= b ? { from: a, to: b } : { from: b, to: a }; }

export interface PeriodView { range: Range; prev: Range; title: string; /** « cette semaine » */ cur: string; /** « sem. préc. » */ before: string; }
/** Période choisie. Le GEMBA WALK se fait par semaine : « Aujourd'hui » y montre la semaine en cours, et une période personnalisée ses semaines entières. */
export function periodView(f: HomeFilter, today: string, kind: TourKind | 'constats' = 'jour'): PeriodView {
  const period = f.period === 'jour' && kind === 'hebdo' ? 'semaine' : f.period;
  if (period === 'jour') return { range: { from: today, to: today }, prev: { from: addDays(today, -1), to: addDays(today, -1) }, title: frDateLong(today), cur: 'aujourd’hui', before: 'hier' };
  if (period === 'semaine') { const m = mondayOf(today); return { range: { from: m, to: addDays(m, 6) }, prev: { from: addDays(m, -7), to: addDays(m, -1) }, title: weekLabel(m), cur: 'cette semaine', before: 'sem. préc.' }; }
  if (period === 'mois') { const m = monthStart(today), p = monthStart(today, -1); return { range: { from: m, to: monthEnd(m) }, prev: { from: p, to: monthEnd(p) }, title: monthLabel(m.slice(0, 7)), cur: 'ce mois', before: 'mois préc.' }; }
  const r = customRange(f, today), range = kind === 'hebdo' ? { from: mondayOf(r.from), to: r.to } : r, n = kind === 'hebdo' ? Math.ceil(daysIn(range) / 7) * 7 : daysIn(range);
  return { range, prev: { from: addDays(range.from, -n), to: addDays(range.from, -1) }, title: r.from === r.to ? frDate(r.from) : `Du ${frDate(r.from)} au ${frDate(r.to)}`, cur: 'sur la période', before: 'période préc.' };
}

const bucket = (step: Step, from: string, to: string): Bucket => {
  const d = parseISODate(from), m = d.getMonth();
  if (step === 'jour') return { key: from, from, to, label: frDate(from).slice(0, 5), full: frDateLong(from) };
  if (step === 'semaine') return { key: from, from, to, label: `S${isoWeek(from).week}`, full: weekLabel(from) };
  if (step === 'mois') return { key: from, from, to, label: MONTHS_FR[m].slice(0, m === 5 || m === 6 ? 4 : 3), full: monthLabel(from.slice(0, 7)) };
  return { key: from, from, to, label: from.slice(0, 4), full: `Année ${from.slice(0, 4)}` };
};
/** Découpe une période en jours, semaines, mois ou années ; les bords sont coupés aux dates choisies */
function split(step: Step, r: Range): Bucket[] {
  const out: Bucket[] = [];
  for (let from = r.from; from <= r.to;) {
    const end = step === 'jour' ? from : step === 'semaine' ? addDays(mondayOf(from), 6) : step === 'mois' ? monthEnd(from) : `${from.slice(0, 4)}-12-31`;
    out.push(bucket(step, from, end < r.to ? end : r.to)); from = addDays(end, 1);
  }
  return out;
}
/** Barres de l'évolution : la période en cours et les précédentes (14 jours, 12 semaines, 12 mois), ou le détail d'une période personnalisée */
export function evolution(f: HomeFilter, today: string, kind: TourKind | 'constats' = 'jour'): { list: Bucket[]; title: string } {
  const period = f.period === 'jour' && kind === 'hebdo' ? 'semaine' : f.period;
  if (period === 'jour') return { list: split('jour', { from: addDays(today, -13), to: today }), title: 'Évolution par jour (14 derniers jours)' };
  if (period === 'semaine') { const m = mondayOf(today); return { list: split('semaine', { from: addDays(m, -77), to: addDays(m, 6) }), title: 'Évolution par semaine (12 dernières)' }; }
  if (period === 'mois') return { list: split('mois', { from: monthStart(today, -11), to: monthEnd(monthStart(today)) }), title: 'Évolution par mois (12 derniers)' };
  const r = periodView(f, today, kind).range, n = daysIn(r);
  // au-delà de 16 jours, des barres par jour seraient illisibles sur téléphone
  const step: Step = n <= 16 && kind !== 'hebdo' ? 'jour' : n <= 183 ? 'semaine' : n <= 1100 ? 'mois' : 'annee';
  return { list: split(step, r), title: `Évolution par ${{ jour: 'jour', semaine: 'semaine', mois: 'mois', annee: 'année' }[step]}` };
}

export const within = (d: string, r: Range) => d >= r.from && d <= r.to;
export interface TourFigures { releves: number; soldes: number; realisation: number; }
/** Sur une période : écarts relevés, écarts soldés (à leur date de solde), machines auditées au moins une fois (% du parc actif) */
export function tourFigures(devs: Deviation[], insps: Inspection[], machines: Machine[], r: Range): TourFigures {
  const active = new Set(machines.filter((m) => m.active).map((m) => m.id));
  return {
    releves: devs.filter((d) => within(d.date, r)).length,
    soldes: devs.filter((d) => d.status === 'resolu' && within(d.resolutionDate || enteredOn(d), r)).length,
    realisation: pct(new Set(insps.filter((i) => i.status !== 'en_cours' && active.has(i.machineId) && within(i.date, r)).map((i) => i.machineId)).size, active.size)
  };
}
export interface ReclFigures { recues: number; traitees: number; }
/** Constats anomalie déchet : reçus à leur date, traités à leur date de traitement */
export const reclFigures = (list: Reclamation[], r: Range): ReclFigures => ({ recues: list.filter((c) => within(c.date, r)).length, traitees: list.filter((c) => c.statut === 'traite' && within(c.traiteLe || c.date, r)).length });
export const tourSeries = (devs: Deviation[], insps: Inspection[], machines: Machine[], list: Bucket[]) => list.map((b) => ({ ...b, ...tourFigures(devs, insps, machines, b) }));
export const reclSeries = (l: Reclamation[], list: Bucket[]) => list.map((b) => ({ ...b, ...reclFigures(l, b) }));
/** Les 12 derniers mois (page Indicateurs des constats) */
export const lastMonths = (today: string) => evolution({ period: 'mois', from: '', to: '' }, today).list;
