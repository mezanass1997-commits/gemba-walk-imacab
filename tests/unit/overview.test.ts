import { describe, it, expect } from 'vitest';
import { evolution, lastMonths, periodView, reclFigures, reclSeries, tourFigures, tourSeries, type HomeFilter, type HomePeriod } from '../../src/lib/overview';
import type { Deviation, Inspection, Machine, Reclamation } from '../../src/types';

const T = '2026-12-29';   // mardi, semaine 53
const F = (period: HomePeriod, from = '', to = ''): HomeFilter => ({ period, from, to });
const next = (d: string) => new Date(Date.parse(d + 'T12:00Z') + 86400000).toISOString().slice(0, 10);
const cover = (f: HomeFilter, kind?: 'hebdo') => { const l = evolution(f, T, kind).list; for (let i = 1; i < l.length; i++) expect(l[i].from).toBe(next(l[i - 1].to)); return l; };   // sans trou ni chevauchement

describe('période du tableau de bord', () => {
  it('aujourd’hui, cette semaine, ce mois, comparés à la période précédente', () => {
    expect(periodView(F('jour'), T)).toMatchObject({ range: { from: T, to: T }, prev: { from: '2026-12-28', to: '2026-12-28' }, before: 'hier' });
    expect(periodView(F('semaine'), T)).toMatchObject({ range: { from: '2026-12-28', to: '2027-01-03' }, prev: { from: '2026-12-21', to: '2026-12-27' }, title: 'Semaine 53 (28/12 → 03/01/2027)' });
    expect(periodView(F('mois'), T)).toMatchObject({ range: { from: '2026-12-01', to: '2026-12-31' }, prev: { from: '2026-11-01', to: '2026-11-30' }, title: 'Décembre 2026' });
    expect(periodView(F('mois'), '2027-01-31').prev).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('personnalisé : même durée juste avant, dates inversées ou vides acceptées', () => {
    expect(periodView(F('perso', '2026-12-10', '2026-12-19'), T)).toMatchObject({ range: { from: '2026-12-10', to: '2026-12-19' }, prev: { from: '2026-11-30', to: '2026-12-09' }, title: 'Du 10/12/2026 au 19/12/2026' });
    expect(periodView(F('perso', '2026-12-19', '2026-12-10'), T).range).toEqual({ from: '2026-12-10', to: '2026-12-19' }); expect(periodView(F('perso'), T).range).toEqual({ from: T, to: T });
    expect(periodView(F('perso', '2026-12-10', '2026-12-10'), T).title).toBe('10/12/2026');
  });
  it('GEMBA WALK : semaine en cours pour aujourd’hui, semaines entières en personnalisé', () => {
    expect(periodView(F('jour'), T, 'hebdo')).toMatchObject({ range: { from: '2026-12-28', to: '2027-01-03' }, cur: 'cette semaine' });
    expect(periodView(F('perso', '2026-12-23', '2026-12-25'), T, 'hebdo')).toMatchObject({ range: { from: '2026-12-21', to: '2026-12-25' }, prev: { from: '2026-12-14', to: '2026-12-20' } });
    expect(cover(F('jour'), 'hebdo')).toHaveLength(12); expect(cover(F('perso', '2026-12-10', '2026-12-29'), 'hebdo').map((b) => b.label)).toEqual(['S50', 'S51', 'S52', 'S53']);
  });
  it('évolution : 14 jours, 12 semaines, 12 mois ; la dernière barre est la période en cours', () => {
    const d = cover(F('jour')), w = cover(F('semaine')), m = cover(F('mois'));
    expect([d.length, d[0].from, d[13].from]).toEqual([14, '2026-12-16', T]); expect([w.length, w[0].from, w[11].label, w[11].to]).toEqual([12, '2026-10-12', 'S53', '2027-01-03']);
    expect([m.length, m[0].from, m[1].to, m[11].to]).toEqual([12, '2026-01-01', '2026-02-28', '2026-12-31']); expect(new Set(m.map((x) => x.label)).size).toBe(12); expect(lastMonths(T)).toEqual(m);
  });
  it('évolution personnalisée : jours, semaines, mois ou années selon la durée, bords coupés aux dates', () => {
    const l = (a: string, b: string) => { const x = cover(F('perso', a, b)); expect([x[0].from, x[x.length - 1].to]).toEqual([a, b]); return [x.length, evolution(F('perso', a, b), T).title]; };
    expect(l('2026-12-14', '2026-12-29')).toEqual([16, 'Évolution par jour']); expect(l('2026-12-01', '2026-12-29')).toEqual([5, 'Évolution par semaine']); expect(l('2026-10-01', '2026-12-29')).toEqual([14, 'Évolution par semaine']); expect(l('2026-01-15', '2026-12-29')).toEqual([12, 'Évolution par mois']); expect(l('2020-05-05', '2026-12-29')).toEqual([7, 'Évolution par année']);
  });
});

describe('chiffres du tableau de bord', () => {
  const d = (date: string, status = 'en_cours', resolutionDate = '') => ({ date, status, resolutionDate, createdAt: date + 'T08:00:00.000Z' }) as Deviation;
  const i = (machineId: string, date: string, status = 'conforme') => ({ machineId, date, status }) as Inspection;
  const machines = [{ id: 'm1', active: true }, { id: 'm2', active: true }, { id: 'm3', active: false }] as Machine[];
  const devs = [d('2026-12-28'), d('2026-12-21', 'resolu', T), d('2026-12-22', 'resolu', '2026-12-23')], insps = [i('m1', '2026-12-28'), i('m1', T), i('m3', '2026-12-28'), i('m2', '2026-12-28', 'en_cours'), i('m2', '2026-12-21')];
  it('écarts relevés, soldés à leur date de solde, machines auditées', () => {
    expect(tourFigures(devs, insps, machines, periodView(F('semaine'), T).range)).toEqual({ releves: 1, soldes: 1, realisation: 50 }); expect(tourFigures(devs, insps, machines, periodView(F('semaine'), T).prev)).toEqual({ releves: 2, soldes: 1, realisation: 50 });
    expect(tourFigures(devs, insps, machines, periodView(F('jour'), T).range)).toEqual({ releves: 0, soldes: 1, realisation: 50 }); expect(tourFigures(devs, insps, machines, periodView(F('mois'), T).range)).toEqual({ releves: 3, soldes: 2, realisation: 100 });
  });
  it('la dernière barre de l’évolution égale le chiffre affiché ; la somme personnalisée aussi', () => {
    for (const p of ['jour', 'semaine', 'mois'] as const) { const s = tourSeries(devs, insps, machines, evolution(F(p), T).list), f = tourFigures(devs, insps, machines, periodView(F(p), T).range); expect(s[s.length - 1]).toMatchObject(f); }
    const f = F('perso', '2026-09-01', T), s = tourSeries(devs, insps, machines, evolution(f, T).list); expect(s.reduce((a, x) => a + x.releves, 0)).toBe(tourFigures(devs, insps, machines, periodView(f, T).range).releves);
const c = [{ date: '2026-12-15', statut: 'en_cours' }, { date: '2026-11-02', statut: 'traite', traiteLe: T }] as Reclamation[]; expect(reclFigures(c, periodView(F('mois'), T).range)).toEqual({ recues: 1, traitees: 1 }); expect(reclSeries(c, evolution(F('semaine'), T).list).map((x) => x.recues).reduce((a, b) => a + b)).toBe(2);
  });
});
