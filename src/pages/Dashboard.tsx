import { Link, useNavigate } from 'react-router-dom';
import { Factory, ClipboardCheck, Percent, AlertTriangle, AlertOctagon, Users, ListChecks, Trophy, Loader2, ArrowRight, Info } from 'lucide-react';
import { useData, useShifts, useStoredState } from '../hooks';
import { computeStats, describeRange, EMPTY_FILTERS, type Filters } from '../lib/stats';
import FilterBar from '../components/FilterBar';
import { Kpi, ProgressBar, Empty } from '../components/ui';
import { CategoryDonut, TrendChart } from '../components/Charts';
import { MachineRanking, OperatorRanking, FAIRNESS_NOTE } from '../components/Rankings';
import { fmtPct, today } from '../lib/utils';
import { SEVERITIES, STATUSES } from '../lib/defaults';

export default function Dashboard() {
  const data = useData();
  const shifts = useShifts();
  const nav = useNavigate();
  const [filters, setFilters] = useStoredState<Filters>('tdl-dash-filters', EMPTY_FILTERS);
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const s = computeStats(data, filters, today());
  const top = s.byMachine.find((m) => m.total > 0);

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Tableau de bord</h1>
          <div className="text-sm text-slate-500 dark:text-slate-400">{describeRange(filters, today())}</div>
        </div>
        <Link to="/tour" className="btn-primary shrink-0"><ClipboardCheck size={20} /><span className="hidden sm:inline">Démarrer la</span> Tour</Link>
      </div>
      <FilterBar filters={filters} onChange={setFilters} {...data} shifts={shifts} />

      {data.machines.length === 0 && (
        <div className="mb-4"><Empty icon={<Factory size={40} />} title="Bienvenue" text="Commencez par configurer vos zones, machines et opérateurs." action={<Link to="/configuration" className="btn-primary">Configuration initiale</Link>} /></div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4" data-testid="kpis">
        <Kpi label="Total machines" value={s.totalMachines} icon={<Factory size={18} />} sub="actives dans le périmètre" />
        <Kpi label="Machines inspectées" value={s.inspectedMachines} icon={<ClipboardCheck size={18} />} tone="blue" sub={`${s.inspectionsCount} inspection(s) · ${s.compliantInspections} conforme(s)`} />
        <Kpi label="Réalisation" value={<span data-testid="kpi-completion">{fmtPct(s.completion, 0)}</span>} icon={<Percent size={18} />} tone={s.completion >= 100 ? 'green' : 'blue'} sub={<ProgressBar value={s.completion} className="mt-1" />} />
        <Kpi label="Total écarts" value={<span data-testid="kpi-total">{s.totalDeviations}</span>} icon={<ListChecks size={18} />} tone="amber" onClick={() => nav('/historique')} sub="Voir l'historique" />
        <Kpi label="Écarts ouverts" value={<span data-testid="kpi-open">{s.openDeviations}</span>} icon={<AlertTriangle size={18} />} tone="amber" sub="non résolus" />
        <Kpi label="Critiques (≥ 75 %)" value={<span data-testid="kpi-critical">{s.criticalDeviations}</span>} icon={<AlertOctagon size={18} />} tone="red" sub={fmtPct(s.totalDeviations ? (s.criticalDeviations / s.totalDeviations) * 100 : 0) + ' du total'} />
        <Kpi label="Opérateurs concernés" value={s.operatorsInvolved} icon={<Users size={18} />} />
        <Kpi label="Machine la + concernée" value={<span className="text-lg truncate block">{top ? top.name : '—'}</span>} icon={<Trophy size={18} />} tone="red" sub={top ? `${top.total} écart(s) · ${fmtPct(top.pct)}` : 'Aucun écart'} onClick={top ? () => nav(`/machines/${top.machineId}`) : undefined} />
      </div>

      <div className="grid lg:grid-cols-2 gap-3 mb-3">
        <section className="card p-4">
          <h2 className="font-bold mb-3">Écarts par catégorie</h2>
          <CategoryDonut data={s.byCategory} total={s.totalDeviations} />
        </section>
        <section className="card p-4">
          <h2 className="font-bold mb-3">Sévérité et statut</h2>
          <div className="space-y-4">
            {[{ title: 'Sévérité', rows: s.bySeverity.map((x) => ({ ...x, label: SEVERITIES.find((y) => y.id === x.id)!.label, color: SEVERITIES.find((y) => y.id === x.id)!.color })) },
              { title: 'Statut', rows: s.byStatus.map((x, i) => ({ ...x, label: STATUSES.find((y) => y.id === x.id)!.label, color: ['#dc2626', '#f59e0b', '#16a34a'][i] })) }].map((g) => (
              <div key={g.title}>
                <div className="section-title mb-1.5">{g.title}</div>
                <div className="flex h-3 rounded-full overflow-hidden bg-slate-100 dark:bg-ink-700">
                  {g.rows.map((r) => r.count > 0 && <div key={r.id} style={{ width: `${r.pct}%`, background: r.color }} />)}
                </div>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {g.rows.map((r) => (
                    <div key={r.id} className="text-sm"><span className="inline-block w-2.5 h-2.5 rounded-sm mr-1.5" style={{ background: r.color }} />{r.label}
                      <div className="font-extrabold tabular-nums">{r.count} <span className="text-xs font-semibold text-slate-500">{fmtPct(r.pct)}</span></div></div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {s.byDay.length > 1 && (<><div className="section-title mt-4 mb-1">Évolution journalière</div><TrendChart data={s.byDay} /></>)}
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <section className="card p-4">
          <div className="flex items-center justify-between mb-2"><h2 className="font-bold">Classement des machines</h2><Link to="/machines" className="text-sm font-semibold text-brand-600 flex items-center gap-1">Toutes <ArrowRight size={14} /></Link></div>
          <MachineRanking rows={s.byMachine} limit={10} />
        </section>
        <section className="card p-4">
          <div className="flex items-center justify-between mb-2"><h2 className="font-bold">Suivi par opérateur</h2><Link to="/operateurs" className="text-sm font-semibold text-brand-600 flex items-center gap-1">Tous <ArrowRight size={14} /></Link></div>
          <OperatorRanking rows={s.byOperator} limit={10} />
          <p className="mt-3 text-xs text-slate-500 flex gap-1.5"><Info size={14} className="shrink-0 mt-0.5" />{FAIRNESS_NOTE}</p>
        </section>
      </div>
    </div>
  );
}
