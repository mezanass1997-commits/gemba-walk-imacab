import { describe, it, expect } from 'vitest';
import { pareto } from '../../src/lib/pareto';

describe('Pareto', () => {
  it('trie, cumule et trouve les éléments qui font 80 %', () => {
    const p = pareto([{ key: 'a', label: 'A', count: 2 }, { key: 'b', label: 'B', count: 10 }, { key: 'c', label: 'C', count: 6 }, { key: 'd', label: 'D', count: 2 }, { key: 'z', label: 'Z', count: 0 }]);
    expect(p.total).toBe(20);
    expect(p.rows.map((r) => r.key)).toEqual(['b', 'c', 'a', 'd']);
    expect(p.rows.map((r) => r.cum)).toEqual([50, 80, 90, 100]);
    expect(p.vitalFew.map((r) => r.key)).toEqual(['b', 'c']);
  });
  it('regroupe le reste dans « Autres »', () => {
    const items = Array.from({ length: 14 }, (_, i) => ({ key: 'k' + i, label: 'M' + i, count: 14 - i }));
    const p = pareto(items, 10);
    expect(p.rows).toHaveLength(10);
    expect(p.rows[9].label).toBe('Autres (5)');
    expect(p.rows[9].count).toBe(5 + 4 + 3 + 2 + 1);
    expect(Math.round(p.rows[9].cum)).toBe(100);
  });
  it('aucune donnée', () => { expect(pareto([]).rows).toEqual([]); });
});
