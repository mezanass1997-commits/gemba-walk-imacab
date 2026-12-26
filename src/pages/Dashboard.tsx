import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Factory, ClipboardCheck, Percent, AlertTriangle, AlertOctagon, Users, ListChecks, Trophy, Loader2, ArrowRight, Info, MapPin } from 'lucide-react';
import { useData, useShifts, useStoredState, type AppData } from '../hooks';
import { useSession } from '../lib/session';
import { watchAccounts } from '../lib/auth';
import { firebaseReady } from '../lib/firebase';
import { ParetoCard } from '../components/Pareto';
import { MachineIndicators } from '../components/MachineIndicators';
import type { Profile } from '../types';
import { computeStats, describeRange, EMPTY_FILTERS, type Filters } from '../lib/stats';
import FilterBar, { HEBDO_BAR } from '../components/FilterBar';
import type { TourKind } from '../lib/hebdo';
import { Kpi, ProgressBar, Empty } from '../components/ui';
import { CategoryDonut, TrendChart } from '../components/Charts';
import { OperatorRanking, FAIRNESS_NOTE } from '../components/Rankings';
import { fmtPct, today } from '../lib/utils';
import { SEVERITIES, STATUSES } from '../lib/defaults';

/** Données limitées à un ensemble de zones (périmètre choisi par l'administrateur) */
function scopeData(data: AppData, zones: Set<string> | null): AppData {
  if (!zones) return data;
  const machines = data.machines.filter((m) => !!m.zoneId && zones.has(m.zoneId));
  const mids = new Set(machines.map((m) => m.id));
  return {
    ...data, machines,
    zones: data.zones.filter((z) => zones.has(z.id)),
    operators: data.operators.filter((o) => (!!o.zoneId && zones.has(o.zoneId)) || o.machineIds.some((id) => mids.has(id))),
    inspections: data.inspections.filter((i) => !!i.zoneId && zones.has(i.zoneId)),
    deviations: data.deviations.filter((d) => !!d.zoneId && zones.has(d.zoneId))
  };
}

/** Comptes des agents (administrateur seulement) */
function useAgents(enabled: boolean): Profile[] {
  const [list, setList] = useState<Profile[]>([]);
  useEffect(() => (enabled && firebaseReady ? watchAccounts((l) => setList(l.filter((a) => a.role === 'agent'))) : undefined), [enabled]);
  return list;
}

export default function Dashboard({ kind = 'jour' }: { kind?: TourKind }) {
  const hebdo = kind === 'hebdo';
  const all = useData(kind);
  const shifts = useShifts();
  const nav = useNavigate();
  const { profile } = useSession();
  const admin = !profile || profile.role === 'admin';
  const agents = useAgents(!!profile && admin);
  const [filters, setFilters] = useStoredState<Filters>(hebdo ? 'gw-hebdo-dash' : 'tdl-dash-filters', hebdo ? { ...EMPTY_FILTERS, period: 'weekpick' } : EMPTY_FILTERS);
  // Périmètre de l'administrateur : '' (toutes les zones), 'z:<zone>' ou 'a:<agent>'
  const [scope, setScopeState] = useState<string>(() => { try { return sessionStorage.getItem('gw-dash-scope') ?? ''; } catch { return ''; } });
  const setScope = (v: string) => { setScopeState(v); try { sessionStorage.setItem('gw-dash-scope', v); } catch { /* */ } };
  const scopeZones = useMemo<Set<string> | null>(() => {
    if (!admin || !scope) return null;
    if (scope.startsWith('z:')) return new Set([scope.slice(2)]);
    const a = agents.find((x) => x.uid === scope.slice(2));
    return a ? new Set(a.zones) : null;
  }, [admin, scope, agents]);
  const data = useMemo(() => scopeData(all, scopeZones), [all, scopeZones]);
  if (all.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const s = computeStats(data, filters, today());
  const zoneName = (id: string | null) => all.zones.find((z) => z.id === id)?.name ?? '';
  const myZones = profile && !admin ? profile.zones.map((z) => zoneName(z)).filter(Boolean).join(', ') : '';
  const top = s.byMachine.find((m) => m.total > 0);
  const query = hebdo ? '?tour=hebdo' : '';

  return (
    <div>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{hebdo ? 'Indicateurs hebdomadaires' : 'Tableau de bord'}</h1>
          <div className="text-sm text-slate-500 dark:text-slate-400">{describeRange(filters, today())}</div>
        </div>
        {!hebdo && <Link to="/tour" className="btn-primary shrink-0"><ClipboardCheck size={20} /><span className="hidden sm:inline">Démarrer la</span> Tour</Link>}
      </div>
      {profile && !admin && (
        <div className="flex items-center gap-2 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-700 dark:text-brand-300 px-3 py-2 mb-3 text-sm font-semibold" data-testid="dash-scope">
          <MapPin size={16} className="shrink-0" /><span>Mes zones : {myZones || '—'} · {data.machines.filter((m) => m.active).length} machine(s)</span>
        </div>
      )}
      {admin && profile && (
        <label className="flex items-center gap-2 mb-3">
          <MapPin size={16} className="text-brand-600 shrink-0" />
          <span className="text-sm font-semibold text-slate-600 dark:text-slate-300 shrink-0">Périmètre</span>
          <select className="input !py-2 flex-1" value={scope} onChange={(e) => { setScope(e.target.value); setFilters({ ...filters, zoneId: '', machineId: '' }); }} data-testid="dash-scope-select">
            <option value="">Toutes les zones</option>
            {all.zones.length > 0 && <optgroup label="Zone">{all.zones.map((z) => <option key={z.id} value={`z:${z.id}`}>{z.name}</option>)}</optgroup>}
            {agents.length > 0 && <optgroup label="Agent 5S">{agents.map((a) => <option key={a.uid} value={`a:${a.uid}`}>{a.name} ({a.zones.map((z) => zoneName(z)).filter(Boolean).join(', ') || 'aucune zone'})</option>)}</optgroup>}
          </select>
        </label>
      )}
      <FilterBar filters={filters} onChange={setFilters} {...data} shifts={shifts} {...(hebdo ? HEBDO_BAR : {})} />

      {all.machines.length === 0 && admin && !hebdo && (
        <div className="mb-4"><Empty icon={<Factory size={40} />} title="Bienvenue" text="Commencez par configurer vos zones, machines et opérateurs." action={<Link to="/configuration" className="btn-primary">Configuration initiale</Link>} /></div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4" data-testid="kpis">
        <Kpi label="Total machines" value={s.totalMachines} icon={<Factory size={18} />} sub="actives dans le périmètre" />
        <Kpi label="Machines inspectées" value={s.inspectedMachines} icon={<ClipboardCheck size={18} />} tone="blue" sub={`${s.inspectionsCount} inspection(s) · ${s.compliantInspections} conforme(s)`} />
        <Kpi label="Réalisation" value={<span data-testid="kpi-completion">{fmtPct(s.completion, 0)}</span>} icon={<Percent size={18} />} tone={s.completion >= 100 ? 'green' : 'blue'} sub={<ProgressBar value={s.completion} className="mt-1" />} />
        <Kpi label="Total écarts" value={<span data-testid="kpi-total">{s.totalDeviations}</span>} icon={<ListChecks size={18} />} tone="amber" onClick={() => nav(hebdo ? '/hebdo/historique' : '/historique')} sub="Voir l'historique" />
        <Kpi label="Écarts en cours" value={<span data-testid="kpi-open">{s.openDeviations}</span>} icon={<AlertTriangle size={18} />} tone="amber" sub="non soldés" />
        <Kpi label="Critiques (≥ 75 %)" value={<span data-testid="kpi-critical">{s.criticalDeviations}</span>} icon={<AlertOctagon size={18} />} tone="red" sub={fmtPct(s.totalDeviations ? (s.criticalDeviations / s.totalDeviations) * 100 : 0) + ' du total'} />
        <Kpi label="Opérateurs concernés" value={s.operatorsInvolved} icon={<Users size={18} />} />
        <Kpi label="Machine la + concernée" value={<span className="text-lg truncate block">{top ? top.name : '—'}</span>} icon={<Trophy size={18} />} tone="red" sub={top ? `${top.total} écart(s) · ${fmtPct(top.pct)}` : 'Aucun écart'} onClick={top ? () => nav(`/machines/${top.machineId}${query}`) : undefined} />
      </div>

      <section className="card p-4 mb-3">
        <div className="flex items-center justify-between mb-2"><h2 className="font-bold">Indicateurs par machine</h2><Link to="/machines" className="text-sm font-semibold text-brand-600 flex items-center gap-1">Machines <ArrowRight size={14} /></Link></div>
        <MachineIndicators s={s} machines={data.machines} filters={filters} zoneName={zoneName} query={query} />
      </section>

      <div className="grid lg:grid-cols-2 gap-3 mb-3">
        <ParetoCard s={s} />
        <section className="card p-4">
          <h2 className="font-bold mb-3">Écarts par catégorie</h2>
          <CategoryDonut data={s.byCategory} total={s.totalDeviations} />
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <section className="card p-4">
          <h2 className="font-bold mb-3">Sévérité et statut</h2>
          <div className="space-y-4">
            {[{ title: 'Sévérité', rows: s.bySeverity.map((x) => ({ ...x, label: SEVERITIES.find((y) => y.id === x.id)!.label, color: SEVERITIES.find((y) => y.id === x.id)!.color })) },
              { title: 'Statut', rows: s.byStatus.map((x) => ({ ...x, label: STATUSES.find((y) => y.id === x.id)!.label, color: x.id === 'resolu' ? '#16a34a' : '#f59e0b' })) }].map((g) => (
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
          {s.byDay.length > 1 && (<><div className="section-title mt-4 mb-1">{hebdo ? 'Évolution par semaine' : 'Évolution journalière'}</div><TrendChart data={s.byDay} weekly={hebdo} /></>)}
        </section>
        <section className="card p-4">
          <div className="flex items-center justify-between mb-2"><h2 className="font-bold">Suivi par opérateur</h2><Link to="/operateurs" className="text-sm font-semibold text-brand-600 flex items-center gap-1">Tous <ArrowRight size={14} /></Link></div>
          <OperatorRanking rows={s.byOperator} limit={10} query={query} />
          <p className="mt-3 text-xs text-slate-500 flex gap-1.5"><Info size={14} className="shrink-0 mt-0.5" />{FAIRNESS_NOTE}</p>
        </section>
      </div>
    </div>
  );
}
