import { useMemo, useState } from 'react';
import { Search, History as HistoryIcon, Loader2 } from 'lucide-react';
import { useData, useShifts, useStoredState } from '../hooks';
import { EMPTY_FILTERS, filterDeviations, type Filters } from '../lib/stats';
import FilterBar, { HEBDO_BAR } from '../components/FilterBar';
import { enteredOn, weekShort, type TourKind } from '../lib/hebdo';
import { PageHeader, Empty, SevBadge, StatusBadge } from '../components/ui';
import { DeviationCard, DeviationDetail } from '../components/DeviationViews';
import type { Deviation } from '../types';
import { frDate, norm, today } from '../lib/utils';

export default function Historique({ kind = 'jour' }: { kind?: TourKind }) {
  const hebdo = kind === 'hebdo';
  const data = useData(kind);
  const shifts = useShifts();
  const [filters, setFilters] = useStoredState<Filters>(hebdo ? 'gw-hebdo-hist' : 'tdl-hist-filters', { ...EMPTY_FILTERS, period: 'all' });
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);
  const [detail, setDetail] = useState<Deviation | null>(null);
  const list = useMemo(() => {
    const nq = norm(q.trim());
    return filterDeviations(data.deviations, filters, today())
      .filter((d) => !nq || norm([d.ref, d.title, d.description, d.machineName, d.machineCode, d.operatorName, d.categoryName, d.correctiveAction, d.responsible].join(' ')).includes(nq))
      .sort((a, b) => (b.date + b.time + b.createdAt).localeCompare(a.date + a.time + a.createdAt));
  }, [data.deviations, filters, q]);
  const color = (id: string) => data.categories.find((c) => c.id === id)?.color;
  const live = detail ? data.deviations.find((d) => d.id === detail.id) ?? null : null;

  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  return (
    <div>
      <PageHeader title={hebdo ? 'Écarts hebdomadaires' : 'Historique'} subtitle={`${list.length} écart(s) trouvé(s)`} />
      <div className="relative mb-2">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className="input !pl-10" placeholder="Rechercher (titre, machine, opérateur, n° écart…)" value={q} onChange={(e) => setQ(e.target.value)} data-testid="hist-search" />
      </div>
      <FilterBar filters={filters} onChange={setFilters} {...data} shifts={shifts} {...(hebdo ? HEBDO_BAR : {})} />
      {list.length === 0 ? <Empty icon={<HistoryIcon size={40} />} title="Aucun écart" text="Aucun écart ne correspond aux critères sélectionnés." /> : (<>
        <div className="lg:hidden space-y-2" data-testid="hist-list">
          {list.slice(0, limit).map((d) => <DeviationCard key={d.id} d={d} color={color(d.categoryId)} onOpen={() => setDetail(d)} />)}
        </div>
        <div className="hidden lg:block card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-ink-800 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>{[...(hebdo ? ['Semaine', 'Saisi le'] : ['Date', 'Heure', 'Poste']), 'Machine', 'Opérateur', 'Catégorie', 'Écart / description', 'Sévérité', 'Statut'].map((h) => <th key={h} className="px-3 py-2.5 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((d) => (
                <tr key={d.id} className="border-t border-slate-100 dark:border-ink-800 hover:bg-slate-50 dark:hover:bg-ink-800/50 cursor-pointer" onClick={() => setDetail(d)}>
                  {hebdo ? <><td className="px-3 py-2.5 whitespace-nowrap">{weekShort(d.date)}</td><td className="px-3 whitespace-nowrap">{frDate(enteredOn(d))}</td></>
                    : <><td className="px-3 py-2.5 whitespace-nowrap">{frDate(d.date)}</td><td className="px-3">{d.time}</td><td className="px-3">{d.shiftName}</td></>}
                  <td className="px-3 font-semibold">{d.machineName}</td><td className="px-3">{d.operatorName || '—'}</td>
                  <td className="px-3"><span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: color(d.categoryId) }} />{d.categoryName}</span></td>
                  <td className="px-3 max-w-xs"><div className="font-semibold">{d.title}</div>{d.description && <div className="text-slate-500 truncate">{d.description}</div>}</td>
                  <td className="px-3"><SevBadge s={d.severity} /></td><td className="px-3"><StatusBadge s={d.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.length > limit && <button className="btn-secondary w-full mt-3" onClick={() => setLimit((l) => l + 50)}>Afficher plus ({list.length - limit} restants)</button>}
      </>)}
      <DeviationDetail d={live} categories={data.categories} onClose={() => setDetail(null)} />
    </div>
  );
}
