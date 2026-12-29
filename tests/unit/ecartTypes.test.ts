import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db, onLocalChange, type LocalChange } from '../../src/db';
import { resetAllData } from '../../src/lib/backup';
import { canonicalType, editTypes, MAX_TYPES, missingTypes, searchTypes, shareTypes, typeOptions } from '../../src/lib/ecartTypes';
import type { Deviation } from '../../src/types';

const cat = { id: 'cat-5s', templates: ['Poste mal rangé', 'Sol sale'], hidden: [] as string[] };
const d = (title: string, categoryId = 'cat-5s') => ({ title, categoryId });
beforeEach(async () => { await db.open(); onLocalChange(null); await resetAllData(); });
afterEach(() => onLocalChange(null));

describe('liste des écarts types', () => {
  const devs = [d('Bobine au sol'), d(' bobine  AU sol '), d('sol sale'), d('Bobine au sol'), d('Défaut de diamètre', 'cat-nc'), d('')];
  it('liste de la catégorie + historique, sans doublon, les plus utilisés d’abord', () => {
    expect(typeOptions(cat, devs)).toEqual([{ label: 'Bobine au sol', count: 3 }, { label: 'Sol sale', count: 1 }, { label: 'Poste mal rangé', count: 0 }]);
    expect(typeOptions({ ...cat, hidden: ['BOBINE au sol'] }, devs).map((o) => o.label)).toEqual(['Sol sale', 'Poste mal rangé']);
  });
  it('recherche et écriture identique à la liste', () => {
    const l = typeOptions(cat, devs);
    expect(searchTypes(l, 'mal range').map((o) => o.label)).toEqual(['Poste mal rangé']); expect(searchTypes(l, 'sol').length).toBe(2); expect(searchTypes(l, ' ').length).toBe(3);
    expect([canonicalType(l, ' SOL  sale'), canonicalType(l, '  Câble   dénudé ')]).toEqual(['Sol sale', 'Câble dénudé']);
  });
  it('partage par l’administrateur : ajoute ce qui manque, une seule fois, sans rien retirer', async () => {
    const put = (id: string, title: string, categoryId: string) => db.deviations.put({ id, title, categoryId, inspectionId: 'i', date: '2026-12-29', status: 'en_cours', severity: '50' } as Deviation);
    await put('a', 'Bobine au sol', 'cat-5s'); await put('b', 'bobine au SOL', 'cat-5s'); await put('c', 'Vis dévissée', 'cat-machine'); await put('d', 'Sol sale', 'cat-5s');
    const before = (await db.categories.get('cat-5s'))!.templates, sent: LocalChange[] = []; onLocalChange((x) => sent.push(x));
    expect(await shareTypes()).toBe(2); expect(await shareTypes()).toBe(0);
    expect((await db.categories.get('cat-5s'))!.templates).toEqual([...before, 'Bobine au sol']); expect((await db.categories.get('cat-machine'))!.templates).toContain('Vis dévissée');
    await new Promise((r) => setTimeout(r, 20)); expect(sent.map((x) => [x.table, x.op, Object.keys(x.mods!)])).toEqual([['categories', 'update', ['templates']], ['categories', 'update', ['templates']]]);
    // retiré par l'administrateur : ne revient pas de l'historique ; remis : de nouveau proposé
    const c = (await db.categories.get('cat-5s'))!, e = editTypes(c, c.templates.filter((t) => t !== 'Bobine au sol').join('\n')); expect(e.hidden).toEqual(['Bobine au sol']);
    await db.categories.update('cat-5s', e); expect(await shareTypes()).toBe(0);
    expect(editTypes({ ...c, ...e }, [...e.templates, 'bobine au sol', 'Sol sale', '  '].join('\n'))).toEqual({ templates: [...e.templates, 'bobine au sol'], hidden: [] });
  });
  it('limite de taille', () => {
    const many = Array.from({ length: MAX_TYPES + 50 }, (_, i) => d('Écart ' + i)); expect(missingTypes([cat], many).get('cat-5s')).toHaveLength(MAX_TYPES - 2);
    expect(missingTypes([{ ...cat, templates: many.map((x) => x.title) }], [d('Nouveau')]).size).toBe(0);
  });
});
