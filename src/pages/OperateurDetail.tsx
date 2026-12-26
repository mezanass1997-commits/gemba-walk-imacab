import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Info, Loader2 } from 'lucide-react';
import { useData, useShifts, useStoredState } from '../hooks';
import { canManageOperator } from '../lib/session';
import { opsOf } from '../lib/operators';
import { computeStats, EMPTY_FILTERS, type Filters } from '../lib/stats';
import FilterBar, { HEBDO_BAR } from '../components/FilterBar';
import type { TourKind } from '../lib/hebdo';
import { Kpi, Empty, Segmented } from '../components/ui';
import { CategoryDonut } from '../components/Charts';
import OperatorForm from '../components/OperatorForm';
import { FAIRNESS_NOTE } from '../components/Rankings';
import { Assignments, DeviationList, InspectionHistory, groupAssignments } from '../components/DetailParts';
import { fmtPct, today } from '../lib/utils';

/** Fiche : écarts de la tour journalière, ou hebdomadaire (?tour=hebdo) */
export default function OperateurDetail() {
  const [sp, setSp] = useSearchParams();
  const kind: TourKind = sp.get('tour') === 'hebdo' ? 'hebdo' : 'jour';
  return <OperateurDetailView key={kind} kind={kind} setKind={(k) => setSp(k === 'hebdo' ? { tour: 'hebdo' } : {}, { replace: true })} />;
}

function OperateurDetailView({ kind, setKind }: { kind: TourKind; setKind: (k: TourKind) => void }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const data = useData(kind);
  const shifts = useShifts();
  const [filters, setFilters] = useStoredState<Filters>(`tdl-op-filters${kind === 'hebdo' ? '-hebdo' : ''}`, { ...EMPTY_FILTERS, period: 'all' });
  const [edit, setEdit] = useState(false);
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const o = data.operators.find((x) => x.id === id);
  const snap = data.allInspections.flatMap((i) => opsOf(i)).find((x) => x.id === id);
  if (!o && !snap) return <Empty icon={null} title="Opérateur introuvable" action={<button className="btn-primary" onClick={() => nav('/operateurs')}>Retour</button>} />;
  const s = computeStats(data, { ...filters, operatorId: id }, today());
  const all = computeStats(data, { ...filters, operatorId: '' }, today());
  const share = all.totalDeviations ? (s.totalDeviations / all.totalDeviations) * 100 : 0;
  const assigned = (o?.machineIds ?? []).map((mid) => data.machines.find((m) => m.id === mid)).filter(Boolean);

  return (
    <div>
      <button className="btn-ghost !px-2 -ml-2 mb-1 text-sm" onClick={() => nav(-1)}><ArrowLeft size={18} />Retour</button>
      <div className="card p-4 mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Opérateur{o?.matricule && ` · Matricule ${o.matricule}`}{o && !o.active && ' · inactif'}</div>
          <h1 className="text-2xl font-extrabold tracking-tight">{o?.name ?? snap?.name}</h1>
          <div className="text-sm text-slate-500">Machine(s) : <b>{assigned.length ? assigned.map((m) => m!.name).join(', ') : 'aucune'}</b></div>
        </div>
        {o && canManageOperator(o) && <button className="btn-secondary !px-3 shrink-0" onClick={() => setEdit(true)} aria-label="Modifier"><Pencil size={18} /></button>}
      </div>
      <div className="mb-3"><Segmented value={kind} onChange={setKind} testid="detail-kind" options={[{ id: 'jour', label: 'Tour journalière' }, { id: 'hebdo', label: 'Tour hebdomadaire' }]} /></div>
      <FilterBar filters={filters} onChange={setFilters} {...data} shifts={shifts} periods={kind === 'hebdo' ? HEBDO_BAR.periods : undefined} hide={kind === 'hebdo' ? ['operatorId', 'shiftId'] : ['operatorId']} />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-3">
        <Kpi label="Inspections" value={s.inspectionsCount} tone="blue" sub={`${s.compliantInspections} conforme(s)`} />
        <Kpi label="Total écarts" value={s.totalDeviations} tone="amber" />
        <Kpi label="En cours" value={s.openDeviations} tone="amber" />
        <Kpi label="Critiques" value={s.criticalDeviations} tone="red" />
        <Kpi label="Part du total" value={<span data-testid="op-share">{fmtPct(share)}</span>} sub="des écarts enregistrés" />
      </div>
      <p className="text-xs text-slate-500 flex gap-1.5 mb-3"><Info size={14} className="shrink-0 mt-0.5" />{FAIRNESS_NOTE}</p>
      <div className="grid lg:grid-cols-2 gap-3 mb-3">
        <section className="card p-4"><h2 className="font-bold mb-3">Répartition par catégorie</h2><CategoryDonut data={s.byCategory} total={s.totalDeviations} /></section>
        <section className="card p-4"><h2 className="font-bold mb-2">Historique des affectations machines</h2><Assignments rows={groupAssignments(s.insps, s.devs, 'machine')} /></section>
      </div>
      <section className="card p-4 mb-3"><h2 className="font-bold mb-2">Inspections</h2><InspectionHistory insps={s.insps} devs={s.devs} show="machine" /></section>
      <section><h2 className="font-bold mb-2">Écarts ({s.totalDeviations})</h2><DeviationList devs={s.devs} categories={data.categories} /></section>
      <OperatorForm open={edit} operator={o} machines={data.machines} zones={data.zones} onClose={() => setEdit(false)} />
    </div>
  );
}
