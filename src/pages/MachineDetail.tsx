import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Loader2 } from 'lucide-react';
import { useData, useStoredState, useIsAdmin } from '../hooks';
import { computeStats, EMPTY_FILTERS, type Filters } from '../lib/stats';
import FilterBar, { HEBDO_BAR } from '../components/FilterBar';
import { KIND_LABEL, type TourKind } from '../lib/hebdo';
import { Kpi, Empty, Segmented } from '../components/ui';
import { CategoryDonut, HBarList } from '../components/Charts';
import MachineForm from '../components/MachineForm';
import { DeviationList, InspectionHistory } from '../components/DetailParts';
import { fmtPct, today } from '../lib/utils';

/** Fiche machine : écarts du suivi journalier, ou du Gemba Walk (?tour=hebdo) */
export default function MachineDetail() {
  const [sp, setSp] = useSearchParams();
  const kind: TourKind = sp.get('tour') === 'hebdo' ? 'hebdo' : 'jour';
  return <MachineDetailView key={kind} kind={kind} setKind={(k) => setSp(k === 'hebdo' ? { tour: 'hebdo' } : {}, { replace: true })} />;
}

function MachineDetailView({ kind, setKind }: { kind: TourKind; setKind: (k: TourKind) => void }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const data = useData(kind);
  const admin = useIsAdmin();
  const [filters, setFilters] = useStoredState<Filters>(`tdl-machine-filters${kind === 'hebdo' ? '-hebdo' : ''}`, { ...EMPTY_FILTERS, period: 'all' });
  const [edit, setEdit] = useState(false);
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const m = data.machines.find((x) => x.id === id);
  const snap = data.allInspections.find((i) => i.machineId === id) ?? data.deviations.find((d) => d.machineId === id);
  if (!m && !snap) return <Empty icon={null} title="Machine introuvable" action={<button className="btn-primary" onClick={() => nav('/machines')}>Retour</button>} />;
  const f = { ...filters, machineId: id };
  const s = computeStats(data, f, today());
  const all = computeStats(data, { ...filters, machineId: '' }, today());
  const share = all.totalDeviations ? (s.totalDeviations / all.totalDeviations) * 100 : 0;
  const zone = data.zones.find((z) => z.id === m?.zoneId)?.name;

  return (
    <div>
      <button className="btn-ghost !px-2 -ml-2 mb-1 text-sm" onClick={() => nav(-1)}><ArrowLeft size={18} />Retour</button>
      <div className="card p-4 mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">{m?.code || 'Machine'}{m && !m.active && ' · inactive'}{!m && ' · supprimée'}</div>
          <h1 className="text-2xl font-extrabold tracking-tight">{m?.name ?? snap?.machineName}</h1>
          <div className="text-sm text-slate-500">{[m?.type, zone ?? (snap?.zoneName || 'Sans zone')].filter(Boolean).join(' · ')}</div>
          {m?.description && <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{m.description}</p>}
        </div>
        {m && admin && <button className="btn-secondary !px-3 shrink-0" onClick={() => setEdit(true)} aria-label="Modifier"><Pencil size={18} /></button>}
      </div>
      <div className="mb-3"><Segmented value={kind} onChange={setKind} testid="detail-kind" options={[{ id: 'jour', label: KIND_LABEL.jour }, { id: 'hebdo', label: KIND_LABEL.hebdo }]} /></div>
      <FilterBar filters={filters} onChange={setFilters} {...data} periods={kind === 'hebdo' ? HEBDO_BAR.periods : undefined} hide={['machineId', 'zoneId']} />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mb-3">
        <Kpi label="Total écarts" value={s.totalDeviations} tone="amber" />
        <Kpi label="En cours" value={s.openDeviations} tone="amber" />
        <Kpi label="Critiques" value={s.criticalDeviations} tone="red" />
        <Kpi label="Inspections" value={s.inspectionsCount} tone="blue" sub={`${s.compliantInspections} conforme(s)`} />
        <Kpi label="Part du total" value={fmtPct(share)} sub="des écarts de la période" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
        <section className="card p-4"><h2 className="font-bold mb-3">Répartition par catégorie</h2><CategoryDonut data={s.byCategory} total={s.totalDeviations} /></section>
        <section className="card p-4"><h2 className="font-bold mb-3">Écarts les plus fréquents</h2>
          {s.topTitles.length ? <HBarList items={s.topTitles.map((t) => ({ id: t.title, label: t.title, value: t.count }))} color="#f59e0b" /> : <p className="text-sm text-slate-500">Aucun écart.</p>}</section>
      </div>
      <section className="card p-4 mb-3"><h2 className="font-bold mb-2">Historique des inspections</h2><InspectionHistory insps={s.insps} devs={s.devs} /></section>
      <section><h2 className="font-bold mb-2">Écarts ({s.totalDeviations})</h2><DeviationList devs={s.devs} categories={data.categories} /></section>
      <MachineForm open={edit} machine={m} zones={data.zones} onClose={() => setEdit(false)} />
    </div>
  );
}
