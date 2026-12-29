import type { Deviation, Inspection, Shift } from '../types';
import { addDays, frDate, pad, parseISODate, toISODate } from './utils';

/* Deux tours séparées, avec les mêmes fiches et les mêmes règles Firestore :
   - « Suivi journalier » (jour) : une fiche par machine et par jour ;
   - « GEMBA WALK » (hebdo) : une fiche par machine et par semaine, datée du lundi.
   Les fiches d'avant décembre 2026 portent un poste (matin, apres-midi, nuit) : elles sont lues comme des fiches du jour. */
export type TourKind = 'jour' | 'hebdo';
export const DAY: Shift = { id: 'jour', name: 'Suivi journalier' };
export const HEBDO: Shift = { id: 'hebdo', name: 'Gemba Walk' };
export const KIND_LABEL: Record<TourKind, string> = { jour: 'Suivi journalier', hebdo: 'GEMBA WALK' };
type Rec = Pick<Inspection | Deviation, 'date' | 'shiftId' | 'createdAt'>;

export const isHebdo = (r: { shiftId: string }) => r.shiftId === HEBDO.id;
/** Fiches d'une même tour : même date et même type (les anciens postes du jour comptent ensemble) */
export const inTour = (r: { date: string; shiftId: string }, date: string, tour: Shift) => r.date === date && isHebdo(r) === (tour.id === HEBDO.id);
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

/** Jour réel de la saisie (une fiche Gemba Walk porte la date du lundi) */
export const enteredOn = (r: Pick<Rec, 'createdAt' | 'date'>) => { const d = new Date(r.createdAt); return Number.isNaN(d.getTime()) ? r.date : toISODate(d); };
/** Quand : « 26/12/2026 », ou « Semaine 52 (21/12 → 27/12/2026) » */
export const whenText = (r: Pick<Rec, 'date' | 'shiftId'>) => (isHebdo(r) ? weekLabel(r.date) : frDate(r.date));
