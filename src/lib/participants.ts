import type { Inspection } from '../types';
import { isHebdo } from './hebdo';
import { norm } from './utils';

/* Participants d'une tour (suivi du jour, ou Gemba Walk de la semaine) : personnes présentes, saisies librement (« Nom – fonction »).
   Ils sont notés sur la tour de l'utilisateur, et recopiés sur les fiches d'inspection de cette tour :
   c'est ainsi que l'administrateur, les autres agents de la zone et les rapports les voient. */
const MAX_LEN = 80, MAX_COUNT = 40;
const same = (a: string, b: string) => norm(a) === norm(b);

/** Noms nettoyés, sans doublon (accents et majuscules ignorés) */
export function cleanNames(list: unknown[]): string[] {
  const out: string[] = [];
  for (const x of list) {
    if (typeof x !== 'string') continue;
    const n = x.replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
    if (n && !out.some((o) => same(o, n))) out.push(n);
  }
  return out.slice(0, MAX_COUNT);
}
/** Texte saisi → noms : un par ligne, ou séparés par une virgule ou un point-virgule */
export const parseNames = (text: string): string[] => cleanNames(text.split(/[,;\n]+/));
export const addNames = (cur: string[] | undefined, add: string[]): string[] => cleanNames([...(cur ?? []), ...add]);
export const removeName = (cur: string[] | undefined, name: string): string[] => cleanNames((cur ?? []).filter((x) => !same(x, name)));

/** Participants notés sur un ensemble de fiches (réunion, sans doublon) */
export const participantsOf = (insps: Pick<Inspection, 'participants'>[]): string[] => cleanNames(insps.flatMap((i) => i.participants ?? []));

const tourKey = (i: Pick<Inspection, 'date' | 'shiftId'>) => `${i.date}|${isHebdo(i) ? 'hebdo' : 'jour'}`;
/** Présence de chaque participant : nombre de tours, du plus présent au moins présent */
export function participantStats(insps: Pick<Inspection, 'participants' | 'date' | 'shiftId'>[]): { name: string; tours: number }[] {
  const m = new Map<string, { name: string; tours: Set<string> }>();
  for (const i of insps) for (const n of cleanNames(i.participants ?? [])) {
    const k = norm(n);
    const e = m.get(k) ?? { name: n, tours: new Set<string>() };
    e.tours.add(tourKey(i)); m.set(k, e);
  }
  return [...m.values()].map((e) => ({ name: e.name, tours: e.tours.size })).sort((a, b) => b.tours - a.tours || a.name.localeCompare(b.name, 'fr'));
}

/** Texte pour les rapports : le nombre de tours n'est indiqué que si la période en compte plusieurs */
export function participantsText(insps: Pick<Inspection, 'participants' | 'date' | 'shiftId'>[], max = 14): string {
  const l = participantStats(insps);
  const several = new Set(insps.map(tourKey)).size > 1;
  const shown = l.slice(0, max).map((p) => (several ? `${p.name} (${p.tours} tour${p.tours > 1 ? 's' : ''})` : p.name)).join(', ');
  return l.length > max ? `${shown} et ${l.length - max} autre(s)` : shown;
}
