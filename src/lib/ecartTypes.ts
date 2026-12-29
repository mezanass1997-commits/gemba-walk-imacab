import { db } from '../db';
import type { Category, Deviation } from '../types';
import { norm } from './utils';

/* Liste des écarts types d'une catégorie : ceux de la catégorie (Paramètres) + tous les intitulés déjà saisis dans l'historique.
   Un écart écrit à la main entre donc dans la liste dès son enregistrement. L'appareil de l'administrateur, qui voit toutes
   les zones, ajoute les nouveaux intitulés à la catégorie : ils arrivent ainsi chez tous les agents. */
export const MAX_TYPES = 400;
export interface TypeOption { label: string; count: number; }
type Cat = Pick<Category, 'id' | 'templates' | 'hidden'>;
type Dev = Pick<Deviation, 'categoryId' | 'title'>;

export const cleanType = (s: string) => s.replace(/\s+/g, ' ').trim();
const keyOf = (s: string) => norm(cleanType(s));

/** Écarts types proposés : les plus utilisés d'abord ; accents, majuscules et espaces ne créent pas de doublon */
export function typeOptions(cat: Cat, devs: Dev[]): TypeOption[] {
  const hidden = new Set((cat.hidden ?? []).map(keyOf));
  const m = new Map<string, TypeOption>();
  for (const t of cat.templates) { const label = cleanType(t), k = keyOf(t); if (label && !m.has(k)) m.set(k, { label, count: 0 }); }
  for (const d of devs) {
    if (d.categoryId !== cat.id) continue;
    const label = cleanType(d.title), k = keyOf(d.title);
    if (!label || hidden.has(k)) continue;
    const o = m.get(k);
    if (o) o.count++; else m.set(k, { label, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));
}
/** Recherche sans accents ni majuscules, mot par mot : « diam defaut » trouve « Défaut de diamètre » */
export function searchTypes(list: TypeOption[], q: string): TypeOption[] {
  const words = keyOf(q).split(' ').filter(Boolean);
  return words.length ? list.filter((o) => { const l = keyOf(o.label); return words.every((w) => l.includes(w)); }) : list;
}
/** Intitulé déjà connu, écrit de la même façon que dans la liste ; sinon le texte saisi, nettoyé */
export function canonicalType(list: TypeOption[], typed: string): string {
  const k = keyOf(typed);
  return list.find((o) => keyOf(o.label) === k)?.label ?? cleanType(typed);
}

/** Intitulés de l'historique qui manquent dans les catégories */
export function missingTypes(cats: Cat[], devs: Dev[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of cats) {
    const known = new Set(c.templates.map(keyOf)), room = MAX_TYPES - c.templates.length;
    const list = typeOptions(c, devs).filter((o) => !known.has(keyOf(o.label))).map((o) => o.label).slice(0, Math.max(0, room));
    if (list.length) out.set(c.id, list);
  }
  return out;
}
/** Administrateur : complète les catégories avec les intitulés de l'historique (sans rien retirer) */
export async function shareTypes(): Promise<number> {
  return db.transaction('rw', db.categories, db.deviations, async () => {
    const cats = await db.categories.toArray(), missing = missingTypes(cats, await db.deviations.toArray());
    let n = 0;
    for (const c of cats) { const add = missing.get(c.id); if (add) { await db.categories.update(c.id, { templates: [...c.templates, ...add] }); n += add.length; } }
    return n;
  });
}
/** Liste modifiée dans Paramètres : une ligne effacée ne revient plus de l'historique, une ligne remise est de nouveau proposée */
export function editTypes(cat: Cat, text: string): { templates: string[]; hidden: string[] } {
  const templates: string[] = [], seen = new Set<string>();
  for (const l of text.split('\n')) { const t = cleanType(l), k = keyOf(l); if (t && !seen.has(k)) { seen.add(k); templates.push(t); } }
  const hidden = new Map([...(cat.hidden ?? []), ...cat.templates].filter((t) => keyOf(t) && !seen.has(keyOf(t))).map((t) => [keyOf(t), cleanType(t)]));
  return { templates, hidden: [...hidden.values()] };
}
