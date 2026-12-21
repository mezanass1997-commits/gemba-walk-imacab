/** Ligne d'un diagramme de Pareto : valeur, part et part cumulée (en %) */
export interface ParetoRow { key: string; label: string; count: number; pct: number; cum: number; }
export interface Pareto { rows: ParetoRow[]; total: number; vitalFew: ParetoRow[]; }

/**
 * Pareto : éléments triés du plus grand au plus petit, avec le pourcentage cumulé.
 * Au-delà de `max` éléments, le reste est regroupé dans « Autres » (en dernier).
 * vitalFew = les premiers éléments qui font ensemble au moins 80 % (règle des 80/20).
 */
export function pareto(items: { key: string; label: string; count: number }[], max = 10): Pareto {
  const list = items.filter((i) => i.count > 0).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'));
  const total = list.reduce((s, i) => s + i.count, 0);
  if (!total) return { rows: [], total: 0, vitalFew: [] };
  const head = list.length > max ? list.slice(0, max - 1) : list;
  const rest = list.length > max ? list.slice(max - 1) : [];
  const shown = rest.length ? [...head, { key: '__autres__', label: `Autres (${rest.length})`, count: rest.reduce((s, i) => s + i.count, 0) }] : head;
  let acc = 0;
  const rows = shown.map((i) => { acc += i.count; return { ...i, pct: (i.count / total) * 100, cum: (acc / total) * 100 }; });
  const vitalFew: ParetoRow[] = [];
  for (const r of rows) { if (r.key === '__autres__') break; vitalFew.push(r); if (r.cum >= 80 - 1e-9) break; }
  return { rows, total, vitalFew };
}
