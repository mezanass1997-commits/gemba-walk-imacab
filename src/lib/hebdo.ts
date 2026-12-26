import type { Deviation, Inspection, Shift } from '../types';
import { addDays, frDate, pad, parseISODate, toISODate } from './utils';

/* Tour de ligne hebdomadaire : une tour par semaine, séparée de la tour journalière.
   Elle est enregistrée comme une tour (date + poste) dont la date est le lundi de la semaine et le poste « hebdo » :
   une seule fiche par machine et par semaine, partagée par les agents de la zone, avec les mêmes règles Firestore. */
export type TourKind = 'jour' | 'hebdo';
export const HEBDO: Shift = { id: 'hebdo', name: 'Hebdomadaire', start: '00:00' };
type Rec = Pick<Inspection | Deviation, 'date' | 'shiftId' | 'shiftName' | 'createdAt'>;

export const isHebdo = (r: { shiftId: string }) => r.shiftId === HEBDO.id;
export const ofKind = <T extends { shiftId: string }>(list: T[], kind: TourKind): T[] => list.filter((r) => isHebdo(r) === (kind === 'hebdo'));

/** Lundi de la semaine d'une date */
export function mondayOf(date: string): string { return addDays(date, -((parseISODate(date).getDay() + 6) % 7)); }
/** Numéro de semaine ISO (la semaine appartient à l'année de son jeudi) */
export function isoWeek(date: string): { year: number; week: number } {
  const thursday = addDays(mondayOf(date), 3);
  const year = Number(thursday.slice(0, 4));
  const first = parseISODate(addDays(mondayOf(`${year}-01-04`), 3));   // jeudi de la semaine 1
  return { year, week: 1 + Math.round((parseISODate(thursday).getTime() - first.getTime()) / 604800000) };
}
/** « 2026-S52 » : triable, pour les fichiers et les filtres Excel */
export function weekKey(date: string): string { const w = isoWeek(date); return `${w.year}-S${pad(w.week)}`; }
export const weekShort = (date: string) => `Semaine ${isoWeek(date).week}`;
/** « Semaine 52 (21/12 → 27/12/2026) » */
export function weekLabel(date: string): string { const m = mondayOf(date); return `${weekShort(m)} (${frDate(m).slice(0, 5)} → ${frDate(addDays(m, 6))})`; }
/** Semaines proposées : celles qui ont des données + les 12 dernières, de la plus récente à la plus ancienne */
export function weekOptions(todayStr: string, dates: string[] = []): string[] {
  const cur = mondayOf(todayStr);
  const set = new Set(dates.map(mondayOf));
  for (let i = 0; i < 12; i++) set.add(addDays(cur, -7 * i));
  return [...set].filter((w) => w <= cur).sort().reverse();
}

/** Jour réel de la saisie (une fiche hebdomadaire porte la date du lundi) */
export const enteredOn = (r: Pick<Rec, 'createdAt' | 'date'>) => { const d = new Date(r.createdAt); return Number.isNaN(d.getTime()) ? r.date : toISODate(d); };
/** Quand : « 26/12/2026 · Matin », ou « Semaine 52 (21/12 → 27/12/2026) » */
export const whenText = (r: Rec) => (isHebdo(r) ? weekLabel(r.date) : `${frDate(r.date)} · ${r.shiftName}`);
