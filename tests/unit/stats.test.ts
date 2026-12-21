import { describe, it, expect } from 'vitest';
import { computeStats, EMPTY_FILTERS, resolveRange, monthLabel, monthKeyLabel, monthOptions, describeRange, type Filters } from '../../src/lib/stats';
import { pct } from '../../src/lib/utils';
import { DEFAULT_CATEGORIES } from '../../src/lib/defaults';
import type { Deviation, Inspection, Machine, Operator } from '../../src/types';

const T = '2026-11-27';
const mk = (id: string, name: string, active = true, zoneId: string | null = 'z1'): Machine => ({ id, code: id.toUpperCase(), name, zoneId, type: 'Extrudeuse', description: '', active, createdAt: '' });
const op = (id: string, name: string): Operator => ({ id, name, matricule: 'M' + id, machineIds: [], zoneId: null, active: true, createdAt: '' });
const machines = [mk('m1', 'Extrudeuse 1'), mk('m2', 'Gaineuse 1'), mk('m3', 'Torsadeuse 1'), mk('m4', 'Armure 1', true, 'z2'), mk('m5', 'Ancienne', false)];
const operators = [op('o1', 'Ali'), op('o2', 'Sara'), op('o3', 'Karim')];
let n = 0;
const insp = (machineId: string, operatorId: string, date = T, status: Inspection['status'] = 'ecarts', shiftId = 'matin'): Inspection => {
  const m = machines.find((x) => x.id === machineId)!; const o = operators.find((x) => x.id === operatorId)!;
  return { id: 'i' + ++n, ref: '', roundId: '', date, shiftId, shiftName: shiftId, machineId, machineCode: m.code, machineName: m.name, zoneId: m.zoneId, zoneName: m.zoneId ?? '',
    operatorId, operatorName: o.name, operatorMatricule: o.matricule, status, createdAt: '', updatedAt: '' };
};
const dev = (i: Inspection, catKey: string, severity: Deviation['severity'] = '50', status: Deviation['status'] = 'ouvert'): Deviation => {
  const c = DEFAULT_CATEGORIES.find((x) => x.key === catKey)!;
  return { id: 'd' + ++n, ref: '', inspectionId: i.id, date: i.date, time: '08:00', shiftId: i.shiftId, shiftName: i.shiftName, machineId: i.machineId, machineCode: i.machineCode,
    machineName: i.machineName, zoneId: i.zoneId, zoneName: i.zoneName, operatorId: i.operatorId, operatorName: i.operatorName, categoryId: c.id, categoryName: c.name,
    categoryKey: c.key, title: 'x', description: '', severity, status, correctiveAction: '', responsible: '', resolutionDate: '', photoId: null, createdAt: '', updatedAt: '' };
};

// Exemple du cahier des charges : 20 écarts = 8 x 5S, 5 x NC, 4 x Déchets, 3 x Autre
const i1 = insp('m1', 'o1'), i2 = insp('m2', 'o2'), i3 = insp('m3', 'o3', T, 'conforme');
const deviations: Deviation[] = [
  ...Array.from({ length: 5 }, () => dev(i1, '5s')),        // Ali : 5 écarts (25 %)
  ...Array.from({ length: 3 }, () => dev(i2, '5s')),
  ...Array.from({ length: 5 }, (_, k) => dev(i2, 'nc', k === 0 ? '100' : '50', k < 2 ? 'resolu' : 'ouvert')),
  ...Array.from({ length: 4 }, () => dev(i2, 'dechets')),
  ...Array.from({ length: 3 }, () => dev(i2, 'autre'))
];
const input = { deviations, inspections: [i1, i2, i3], machines, operators, categories: DEFAULT_CATEGORIES };
const F = (p: Partial<Filters> = {}): Filters => ({ ...EMPTY_FILTERS, ...p });

describe('pourcentages', () => {
  it('pct() ne divise jamais par zéro', () => {
    expect(pct(5, 0)).toBe(0); expect(pct(0, 0)).toBe(0); expect(pct(5, 20)).toBe(25);
  });
  it('répartition par catégorie conforme à l’exemple (40/25/20/15 %)', () => {
    const s = computeStats(input, F(), T);
    expect(s.totalDeviations).toBe(20);
    const by = Object.fromEntries(s.byCategory.map((c) => [c.name, c.pct]));
    expect(by['5S']).toBe(40); expect(by['Production NC']).toBe(25); expect(by['Déchets']).toBe(20); expect(by['Autre']).toBe(15);
    expect(by['Sécurité']).toBe(0);
    expect(s.byCategory.reduce((a, c) => a + c.pct, 0)).toBeCloseTo(100);
  });
  it('pourcentage par opérateur (Ali = 5/20 = 25 %) avec nombre d’inspections', () => {
    const s = computeStats(input, F(), T);
    const ali = s.byOperator.find((o) => o.name === 'Ali')!;
    expect(ali.total).toBe(5); expect(ali.pct).toBe(25); expect(ali.inspections).toBe(1); expect(ali.s5).toBe(5);
    const karim = s.byOperator.find((o) => o.name === 'Karim')!;
    expect(karim.total).toBe(0); expect(karim.inspections).toBe(1);
  });
  it('pourcentage par machine et classement', () => {
    const s = computeStats(input, F(), T);
    expect(s.byMachine[0].name).toBe('Gaineuse 1');
    expect(s.byMachine[0].total).toBe(15); expect(s.byMachine[0].pct).toBe(75);
    expect(s.byMachine[0].nc).toBe(5); expect(s.byMachine[0].dechets).toBe(4); expect(s.byMachine[0].autres).toBe(3);
  });
  it('taux de réalisation = machines inspectées / machines actives', () => {
    const s = computeStats(input, F(), T);
    expect(s.totalMachines).toBe(4);          // m5 inactive exclue
    expect(s.inspectedMachines).toBe(3);
    expect(s.completion).toBe(75);
    const z2 = computeStats(input, F({ zoneId: 'z2' }), T);
    expect(z2.totalMachines).toBe(1); expect(z2.completion).toBe(0);
  });
  it('les inspections « en cours » ne comptent pas comme réalisées', () => {
    const s = computeStats({ ...input, inspections: [...input.inspections, insp('m4', 'o1', T, 'en_cours')] }, F(), T);
    expect(s.inspectedMachines).toBe(3);
  });
  it('aucune donnée : tous les indicateurs à 0 sans erreur', () => {
    const s = computeStats({ deviations: [], inspections: [], machines: [], operators: [], categories: DEFAULT_CATEGORIES }, F(), T);
    expect(s.completion).toBe(0); expect(s.totalDeviations).toBe(0);
    expect(s.byCategory.every((c) => c.pct === 0 && Number.isFinite(c.pct))).toBe(true);
  });
});

describe('filtres', () => {
  it('ouverts / critiques', () => {
    const s = computeStats(input, F(), T);
    expect(s.criticalDeviations).toBe(1); expect(s.openDeviations).toBe(18);
  });
  it('filtre catégorie recalcule les % sur le sous-ensemble', () => {
    const s = computeStats(input, F({ categoryId: 'cat-nc' }), T);
    expect(s.totalDeviations).toBe(5);
    expect(s.byOperator.find((o) => o.name === 'Sara')!.pct).toBe(100);
  });
  it('filtres statut et sévérité', () => {
    expect(computeStats(input, F({ status: 'resolu' }), T).totalDeviations).toBe(2);
    expect(computeStats(input, F({ status: 'non_resolu' }), T).totalDeviations).toBe(18);
    expect(computeStats(input, F({ severity: '100' }), T).totalDeviations).toBe(1);
  });
  it('périodes', () => {
    expect(resolveRange(F({ period: 'yesterday' }), T)).toEqual({ from: '2026-11-26', to: '2026-11-26' });
    expect(resolveRange(F({ period: 'week' }), T)).toEqual({ from: '2026-11-23', to: T }); // 27/11/2026 = vendredi
    expect(resolveRange(F({ period: 'month' }), T)).toEqual({ from: '2026-11-01', to: T });
    expect(computeStats(input, F({ period: 'yesterday' }), T).totalDeviations).toBe(0);
  });
  it('critiques = sévérité ≥ 75 %', () => {
    const extra = [dev(i1, '5s', '75'), dev(i1, '5s', '25'), dev(i1, '5s', '0')];
    const s = computeStats({ ...input, deviations: [...deviations, ...extra] }, F(), T);
    expect(s.criticalDeviations).toBe(2);
    expect(s.bySeverity.map((x) => x.count)).toEqual([1, 1, 19, 1, 1]);
  });
  it('filtre par mois choisi', () => {
    expect(resolveRange(F({ period: 'monthpick', month: '2026-11' }), T)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(resolveRange(F({ period: 'monthpick', month: '2028-02' }), T)).toEqual({ from: '2028-02-01', to: '2028-02-29' }); // bissextile
    expect(resolveRange(F({ period: 'monthpick', month: '' }), T)).toEqual({ from: '2026-11-01', to: '2026-11-30' });     // défaut : mois courant
    expect(computeStats(input, F({ period: 'monthpick', month: '2026-11' }), T).totalDeviations).toBe(20);
    expect(computeStats(input, F({ period: 'monthpick', month: '2026-10' }), T).totalDeviations).toBe(0);
    expect(describeRange(F({ period: 'monthpick', month: '2026-10' }), T)).toBe('Octobre 2026');
  });
  it('libellés et liste des mois', () => {
    expect(monthLabel('2026-02')).toBe('Février 2026');
    expect(monthKeyLabel('2026-11-27')).toBe('2026-11 Novembre');
    const opts = monthOptions(T, ['2025-06-10', '2027-01-01']);
    expect(opts[0]).toBe('2026-11'); expect(opts).toContain('2025-12'); expect(opts).toContain('2025-06'); expect(opts).not.toContain('2027-01');
    expect(opts.length).toBe(13);
  });
  it('filtre opérateur et poste', () => {
    expect(computeStats(input, F({ operatorId: 'o1' }), T).totalDeviations).toBe(5);
    expect(computeStats(input, F({ shiftId: 'nuit' }), T).totalDeviations).toBe(0);
  });
});
