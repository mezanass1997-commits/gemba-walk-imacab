import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ClipboardList, Clock, Inbox, Loader2, PenLine, Percent, Timer } from 'lucide-react';
import { useData, useStoredState } from '../hooks';
import { Kpi, PageHeader } from '../components/ui';
import FilterBar, { CONSTAT_BAR } from '../components/FilterBar';
import { ScopePicker, useScope } from '../components/Scope';
import { ParetoTabs } from '../components/Pareto';
import { CategoryDonut, EvolutionChart } from '../components/Charts';
import { PartieTabs } from './Reclamations';
import { filterReclamations, fmtJours, fmtTaux, forPareto, reclStats, type Groupe } from '../lib/reclamations';
import { lastMonths, reclSeries } from '../lib/overview';
import { describeRange, EMPTY_FILTERS, type Filters } from '../lib/stats';
import type { Sens } from '../types';
import { fmtPct, pct, today } from '../lib/utils';

const VERT = '#16a34a', ROUGE = '#dc2626';
/** Traitées et à traiter, une barre par ligne */
function Barres({ rows }: { rows: Groupe[] }) {
  const max = Math.max(1, ...rows.map((r) => r.recues));
  if (!rows.some((r) => r.recues)) return <p className="text-sm text-slate-500">Aucune réclamation sur la période.</p>;
  return <>
    <div className="flex gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">{[['Traitées', VERT], ['À traiter', ROUGE]].map(([l, c]) => <span key={l} className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: c }} />{l}</span>)}</div>
    <ul className="space-y-2.5">{rows.map((r) => (
      <li key={r.key} title={`${r.label} : ${r.traitees} traitée(s), ${r.aTraiter} à traiter`}>
        <div className="flex justify-between gap-2 text-sm"><span className="font-semibold min-w-0 break-words">{r.label}</span><span className="tabular-nums font-bold shrink-0">{r.recues}</span></div>
        <div className="mt-1 h-3 flex gap-0.5" style={{ width: `${Math.max((r.recues / max) * 100, r.recues ? 4 : 0)}%` }}>{r.traitees > 0 && <span className="rounded-sm" style={{ background: VERT, flex: r.traitees }} />}{r.aTraiter > 0 && <span className="rounded-sm" style={{ background: ROUGE, flex: r.aTraiter }} />}</div>
      </li>))}</ul>
  </>;
}
/** Mêmes colonnes que la feuille « Indicateurs » du classeur */
function Tableau({ titre, rows, court }: { titre: string; rows: Groupe[]; court?: boolean }) {
  const th = 'py-2 px-2 text-center font-semibold', td = 'py-2 px-2 text-center tabular-nums';
  return (
    <section className="card p-4 min-w-0"><h2 className="font-bold mb-2">{titre}</h2><div className="overflow-x-auto"><table className="w-full text-sm" data-testid={`tab-${titre}`}>
      <thead><tr className="text-xs text-slate-500 border-b border-slate-200 dark:border-ink-700"><th className="py-2 pr-2 text-left font-semibold" /><th className={th}>Reçues</th><th className={th}>À traiter</th><th className={th}>Traitées</th><th className={th}>En retard</th>{!court && <><th className={th}>Taux</th><th className={th}>Dans le délai</th><th className={th}>Délai (jours)</th></>}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key} className="border-b border-slate-100 dark:border-ink-800 last:border-0"><td className="py-2 pr-2 font-semibold min-w-[8rem]">{r.label}</td><td className={td}>{r.recues}</td><td className={td}>{r.aTraiter}</td><td className={td}>{r.traitees}</td><td className={`${td} ${r.retard ? 'text-red-600 font-bold' : ''}`}>{r.retard}</td>{!court && <><td className={td}>{fmtTaux(r.taux)}</td><td className={td}>{fmtTaux(r.dansDelai)}</td><td className={td}>{fmtJours(r.delaiMoyen)}</td></>}</tr>)}
        {!rows.length && <tr><td className="py-3 text-slate-500">Aucune réclamation sur la période.</td></tr>}</tbody>
    </table></div></section>
  );
}

/** Indicateurs de traitement : les mêmes que dans le classeur, par partie et par période */
export default function ReclamationIndicateurs() {
  const all = useData(), nav = useNavigate(), scope = useScope();
  const [filters, setFilters] = useStoredState<Filters>('gw-recl-dash', { ...EMPTY_FILTERS, period: 'month' });
  const [v, setV] = useStoredState<{ sens: Sens | '' }>('gw-recl-dash-partie', { sens: '' });
  if (all.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const data = scope.apply(all), t = today(), periode = filterReclamations(data.reclamations, filters, t), s = reclStats(periode.filter((r) => !v.sens || r.sens === v.sens), t);
  const mois = reclSeries(filterReclamations(data.reclamations, { ...filters, period: 'all' }, t, v.sens), lastMonths(t));
  const total: Groupe = { ...s, key: 'total', label: 'Total' };
  return (
    <div>
      <PageHeader title="Indicateurs" subtitle={describeRange(filters, t)} />
      <ScopePicker scope={scope} zones={all.zones} machines={data.machines.filter((m) => m.active).length} onChange={() => setFilters({ ...filters, zoneId: '', machineId: '' })} />
      <FilterBar filters={filters} onChange={setFilters} {...data} deviations={data.reclamations} inspections={[]} {...CONSTAT_BAR} />
      <PartieTabs tout value={v.sens} onChange={(sens) => setV({ sens })} count={(x) => periode.filter((r) => !x || r.sens === x).length} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-4" data-testid="recl-indicators">
        <Kpi label="Réclamations reçues" value={<span data-testid="ri-recues">{s.recues}</span>} icon={<Inbox size={18} />} tone="blue" onClick={() => nav('/constats/historique')} />
        <Kpi label="À traiter" value={<span data-testid="ri-a-traiter">{s.aTraiter}</span>} icon={<ClipboardList size={18} />} tone={s.aTraiter ? 'amber' : 'green'} />
        <Kpi label="Traitées" value={<span data-testid="ri-traitees">{s.traitees}</span>} icon={<CheckCircle2 size={18} />} tone="green" />
        <Kpi label="En retard" value={<span data-testid="ri-retard">{s.retard}</span>} icon={<AlertTriangle size={18} />} tone={s.retard ? 'red' : 'green'} />
        <Kpi label="Taux de traitement" value={<span data-testid="ri-taux">{fmtTaux(s.taux)}</span>} icon={<Percent size={18} />} tone="green" />
        <Kpi label="Traitées dans le délai" value={fmtTaux(s.dansDelai)} icon={<Clock size={18} />} tone="green" />
        <Kpi label="Délai moyen (jours)" value={fmtJours(s.delaiMoyen)} icon={<Timer size={18} />} tone="blue" />
        <Kpi label="Constats signés" value={s.recues ? fmtPct(pct(s.signes, s.recues), 0) : '—'} icon={<PenLine size={18} />} tone="blue" sub={`${s.signes} sur ${s.recues}`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
        <section className="card p-4"><h2 className="font-bold mb-3">Reçues et traitées par mois</h2><EvolutionChart data={mois} series={[{ key: 'recues', name: 'Reçues', color: '#2b7de9' }, { key: 'traitees', name: 'Traitées', color: VERT }]} height="h-56" /></section>
        <section className="card p-4"><h2 className="font-bold mb-3">Réclamations par type de problème</h2>{s.recues ? <CategoryDonut data={s.parType.filter((x) => x.recues).map((x) => ({ id: x.key, name: x.label, color: x.color, count: x.recues, pct: pct(x.recues, s.recues) }))} total={s.recues} unit="réclamations" /> : <p className="text-sm text-slate-500">Aucune réclamation sur la période.</p>}</section>
        <section className="card p-4"><h2 className="font-bold mb-3">Réclamations par zone</h2><Barres rows={s.parZone} /></section>
        <section className="card p-4"><h2 className="font-bold mb-3">Réclamations par service qui agit</h2><Barres rows={s.parService.filter((x) => x.recues)} /></section>
      </div>
      <div className="mb-3"><ParetoTabs title="Pareto des réclamations" empty="Aucune réclamation sur la période." tabs={[
        { id: 'anomalies', label: 'Anomalies', items: forPareto(s.parAnomalie), unit: 'anomalie(s)', of: 'des réclamations', name: 'Réclamations' },
        { id: 'machines', label: 'Machines', items: forPareto(s.parMachine), unit: 'machine(s)', of: 'des réclamations', name: 'Réclamations' },
        { id: 'types', label: 'Types', items: forPareto(s.parType), unit: 'type(s)', of: 'des réclamations', name: 'Réclamations' }]} /></div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <Tableau titre="Par zone" rows={[...s.parZone, ...(s.parZone.length > 1 ? [total] : [])]} /><Tableau titre="Par service qui agit" rows={s.parService} />
        <Tableau titre="Par type de problème" rows={s.parType} /><Tableau titre="Par anomalie" rows={s.parAnomalie} /><Tableau titre="Par service qui signale" rows={s.parSignale} court />
      </div>
    </div>
  );
}
