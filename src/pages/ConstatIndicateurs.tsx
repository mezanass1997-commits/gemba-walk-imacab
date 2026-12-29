import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ClipboardList, Gavel, Loader2, Recycle, Trophy, Weight, Wrench } from 'lucide-react';
import { useData, useStoredState } from '../hooks';
import { Kpi, PageHeader } from '../components/ui';
import FilterBar, { CONSTAT_BAR } from '../components/FilterBar';
import { ScopePicker, useScope } from '../components/Scope';
import { ParetoTabs } from '../components/Pareto';
import { CategoryDonut, EvolutionChart, HBarList } from '../components/Charts';
import { byCount, byKg, constatStats, filterConstats, fmtKg } from '../lib/constatStats';
import { buckets, constatSeries } from '../lib/overview';
import { describeRange, EMPTY_FILTERS, type Filters } from '../lib/stats';
import { fmtPct, pct, today } from '../lib/utils';

/** Indicateurs des constats d'anomalie : déchet, décisions, actions, Pareto et évolution */
export default function ConstatIndicateurs() {
  const all = useData();
  const nav = useNavigate();
  const scope = useScope();
  const [filters, setFilters] = useStoredState<Filters>('gw-constats-dash', { ...EMPTY_FILTERS, period: 'month' });
  if (all.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const data = scope.apply(all), list = filterConstats(data.constats, filters, today()), s = constatStats(list);
  // évolution : les 12 derniers mois, avec les autres filtres (machine, zone, statut)
  const months = constatSeries(filterConstats(data.constats, { ...filters, period: 'all' }, today()), buckets('mois', today()));
  const top = s.byMachine[0], toActions = () => nav('/constats');
  return (
    <div>
      <PageHeader title="Indicateurs" subtitle={describeRange(filters, today())} />
      <ScopePicker scope={scope} zones={all.zones} machines={data.machines.filter((m) => m.active).length} onChange={() => setFilters({ ...filters, zoneId: '', machineId: '' })} />
      <FilterBar filters={filters} onChange={setFilters} {...data} deviations={data.constats} inspections={[]} {...CONSTAT_BAR} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4" data-testid="constat-indicators">
        <Kpi label="Constats" value={<span data-testid="ci-total">{s.total}</span>} icon={<Recycle size={18} />} tone="blue" sub={`${s.open} en cours`} onClick={() => nav('/constats/historique')} />
        <Kpi label="Déchet constaté" value={<span data-testid="ci-kg">{fmtKg(s.kg)}</span>} icon={<Weight size={18} />} tone="amber" sub={s.withoutKg ? `${s.withoutKg} constat(s) sans quantité` : 'toutes les quantités saisies'} />
        <Kpi label="Constats soldés" value={<span data-testid="ci-solved">{s.solved}</span>} icon={<CheckCircle2 size={18} />} tone="green" sub={`${fmtPct(pct(s.solved, s.total), 0)} du total`} />
        <Kpi label="Décisions à prendre" value={s.waiting} icon={<Gavel size={18} />} tone={s.waiting ? 'amber' : 'green'} />
        <Kpi label="Actions en cours" value={s.actions.open} icon={<ClipboardList size={18} />} tone="blue" sub={`${s.actions.total} au total`} onClick={toActions} />
        <Kpi label="Actions en retard" value={<span data-testid="ci-late">{s.actions.late}</span>} icon={<AlertTriangle size={18} />} tone={s.actions.late ? 'red' : 'green'} onClick={toActions} />
        <Kpi label="Actions soldées" value={s.actions.done} icon={<Wrench size={18} />} tone="green" sub={`${fmtPct(pct(s.actions.done, s.actions.total), 0)} du total`} />
        <Kpi label="Machine la + concernée" value={<span className="text-lg truncate block">{top ? top.label : '—'}</span>} icon={<Trophy size={18} />} tone="red" sub={top ? (top.kg ? fmtKg(top.kg) : `${top.constats} constat(s)`) : 'Aucun constat'} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
        <ParetoTabs title="Pareto du déchet" empty="Aucune donnée sur la période." tabs={[
          { id: 'kg', label: 'Kg / machine', items: byKg(s.byMachine), unit: 'machine(s)', of: 'du déchet', name: 'Déchet', fmt: fmtKg },
          { id: 'machines', label: 'Machines', items: byCount(s.byMachine), unit: 'machine(s)', of: 'des constats', name: 'Constats' },
          { id: 'types', label: 'Types', items: byCount(s.byType), unit: 'type(s)', of: 'des constats', name: 'Constats' }
        ]} />
        <div className="space-y-3 min-w-0">
          <section className="card p-4">
            <h2 className="font-bold mb-3">Constats par type de déchet</h2>
            <CategoryDonut data={s.byType.map((t) => ({ id: t.key, name: t.label, color: t.color, count: t.constats, pct: pct(t.constats, s.total) }))} total={s.total} unit="constats" />
          </section>
          <section className="card p-4">
            <h2 className="font-bold mb-3">Décisions de la production</h2>
            {s.byDecision.some((d) => d.constats) ? <HBarList items={[...s.byDecision].sort((a, b) => b.constats - a.constats).map((d) => ({ id: d.label, label: d.label, sub: d.kg ? fmtKg(d.kg) : undefined, value: d.constats }))} color="#1a50a3" /> : <p className="text-sm text-slate-500">Aucune décision enregistrée.</p>}
          </section>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="card p-4"><h2 className="font-bold mb-3">Déchet par mois (kg)</h2><EvolutionChart data={months} series={[{ key: 'kg', name: 'Déchet', color: '#d97706', fmt: fmtKg }]} height="h-52" /></section>
        <section className="card p-4"><h2 className="font-bold mb-3">Constats par mois</h2><EvolutionChart data={months} series={[{ key: 'constats', name: 'Constats', color: '#2b7de9' }]} height="h-52" /></section>
      </div>
    </div>
  );
}
