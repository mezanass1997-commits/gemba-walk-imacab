import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Camera, ClipboardList, Gavel, Loader2, Plus, Recycle, Search, Weight } from 'lucide-react';
import { useData, useStoredState } from '../hooks';
import { Empty, Kpi, PageHeader, Segmented } from '../components/ui';
import ConstatForm from '../components/ConstatForm';
import { DoneToggle, EtatBadge, RulesNotice, type Names } from '../components/ConstatParts';
import FilterBar, { CONSTAT_BAR } from '../components/FilterBar';
import { canFollowConstat, constatProgress, decided, kg, machineOf, typesText } from '../lib/constats';
import { constatStats, filterConstats, fmtKg, newestFirst } from '../lib/constatStats';
import { EMPTY_FILTERS, type Filters } from '../lib/stats';
import { useSession } from '../lib/session';
import { useSyncState } from '../lib/sync';
import type { Constat } from '../types';
import { cx, frDate, norm, today } from '../lib/utils';

/** Derniers noms utilisés pour le Responsable et le Directeur Production (proposés d'office) */
export function lastNames(list: Constat[]): Names {
  const l = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const pick = (f: (c: Constat) => string) => f(l.find((c) => f(c)) ?? ({ decRespNom: '', decDirNom: '' } as Constat)) || '';
  return { resp: pick((c) => c.decRespNom), dir: pick((c) => c.decDirNom) };
}

const FILTERS: Filters = { ...EMPTY_FILTERS, period: 'all' };

/** Saisie : constats et actions en cours. Historique : tous, avec les filtres. */
export default function Constats({ historique = false }: { historique?: boolean }) {
  const data = useData();
  const nav = useNavigate();
  const loc = useLocation();
  const { profile } = useSession();
  const denied = useSyncState().constatsDenied;
  const [view, setView] = useStoredState<{ tab: 'constats' | 'actions' }>(historique ? 'gw-constats-hist-vue' : 'gw-constats-vue', { tab: 'constats' });
  const [filters, setFilters] = useStoredState<Filters>('gw-constats-hist', FILTERS);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [limit, setLimit] = useState(40);
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;

  const nq = norm(q.trim());
  const scope = historique ? filterConstats(data.constats, filters, today()) : data.constats.filter((c) => c.status !== 'solde');
  const match = (c: Constat, more: string[] = []) => !nq || norm([c.ref, machineOf(c), c.zoneName, c.description, typesText(c), c.article, c.lot, c.contenaire, ...c.decision, ...more].join(' ')).includes(nq);
  const list = scope.filter((c) => match(c, [...c.actions, ...c.finales].flatMap((a) => [a.cause, a.action, a.responsable]))).sort(newestFirst);
  const s = constatStats(scope);
  const rows = s.actions.rows.filter((r) => (historique || r.a.etat !== 'solde') && match(r.constat, [r.a.cause, r.a.action, r.a.responsable]));
  const open = (id: string) => nav(`/constats/${id}`, { state: { from: loc.pathname } });

  return (
    <div>
      {historique ? <PageHeader title="Historique" subtitle={`${list.length} constat(s) trouvé(s)${s.kg ? ` · ${fmtKg(s.kg)}` : ''}`} /> : (
        <PageHeader title="Constats en cours" subtitle={`${s.total} constat(s) à suivre`}
          actions={<button className="btn-primary !px-4" onClick={() => setCreating(true)} disabled={denied || !(data.machines.length || data.zones.length)} data-testid="constat-new"><Plus size={20} />Nouveau</button>} />
      )}
      <RulesNotice />
      {historique ? <FilterBar filters={filters} onChange={setFilters} {...data} deviations={data.constats} inspections={[]} {...CONSTAT_BAR} /> : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-3" data-testid="constat-kpis">
          <Kpi label="Déchet en cours" value={<span data-testid="kpi-kg">{kg(s.kg)}</span>} icon={<Weight size={18} />} tone="amber" />
          <Kpi label="Constats en cours" value={s.total} icon={<Recycle size={18} />} tone="blue" />
          <Kpi label="Décisions à prendre" value={<span data-testid="kpi-decisions">{s.waiting}</span>} icon={<Gavel size={18} />} tone={s.waiting ? 'amber' : 'green'} />
          <Kpi label="Actions en retard" value={<span data-testid="kpi-late">{s.actions.late}</span>} icon={<AlertTriangle size={18} />} tone={s.actions.late ? 'red' : 'green'} onClick={() => setView({ tab: 'actions' })} />
        </div>
      )}
      <div className="mb-2"><Segmented value={view.tab} onChange={(tab) => setView({ tab })} testid="constat-tabs" options={[{ id: 'constats', label: 'Constats' }, { id: 'actions', label: historique ? `Actions${s.actions.total ? ` (${s.actions.total})` : ''}` : `Suivi des actions${s.actions.open ? ` (${s.actions.open})` : ''}` }]} /></div>
      <div className="relative mb-3"><Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input !pl-10 !py-2.5" placeholder="Machine, action, responsable, lot…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="constat-search" /></div>

      {view.tab === 'constats' ? (
        list.length ? <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5" data-testid="constat-list">{list.slice(0, limit).map((c) => <ConstatCard key={c.id} c={c} onOpen={() => open(c.id)} />)}</div>
          {list.length > limit && <button className="btn-secondary w-full mt-3" onClick={() => setLimit(limit + 40)}>Afficher plus ({list.length - limit})</button>}
        </> : !data.constats.length ? <Empty icon={<Recycle size={40} />} title="Aucun constat d’anomalie" text={historique ? 'Les constats saisis apparaîtront ici.' : 'Appuyez sur « Nouveau » pour saisir le premier constat.'} />
          : <Empty icon={<Recycle size={40} />} title={historique || nq ? 'Aucun constat pour ce filtre' : 'Aucun constat en cours'} text={historique || nq ? 'Changez la période, le statut ou la recherche.' : 'Les constats soldés sont dans l’historique.'} />
      ) : (
        rows.length ? (
          <ul className="space-y-2" data-testid="action-follow">{rows.slice(0, 200).map(({ constat: c, kind, a, late: l }) => (
            <li key={`${c.id}:${kind}:${a.id}`} className={cx('card p-3.5 flex gap-3 items-start border-l-[6px]', a.etat === 'solde' ? 'border-l-emerald-500' : l ? 'border-l-red-600' : 'border-l-amber-500')} data-testid="follow-row">
              <DoneToggle c={c} kind={kind} a={a} disabled={denied || !canFollowConstat(c, profile)} />
              <Link to={`/constats/${c.id}`} state={{ from: loc.pathname }} className="min-w-0 flex-1 text-sm">
                <div className={cx('font-bold break-words', a.etat === 'solde' && 'line-through decoration-slate-400')}>{a.action || `Cause : ${a.cause}`}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-500">
                  <EtatBadge solde={a.etat === 'solde'} late={l} />
                  <span>Resp. : <b>{a.responsable || '—'}</b></span>
                  <span className={cx(l && 'text-red-600 font-bold')}>{a.etat === 'solde' ? `Soldée le ${frDate(a.soldeLe)}` : a.delai ? `Délai : ${frDate(a.delai)}` : 'Sans délai'}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1 truncate">{c.ref} · {machineOf(c)}{kind === 'finales' && ' · action finale'}</div>
              </Link>
            </li>
          ))}</ul>
        ) : <Empty icon={<ClipboardList size={40} />} title={historique || nq ? 'Aucune action pour ce filtre' : 'Aucune action en cours'} text="Les actions s’ajoutent dans chaque constat (plan d’action, actions finales)." />
      )}
      {creating && <ConstatForm data={data} onClose={() => setCreating(false)} onSaved={open} />}
    </div>
  );
}

function ConstatCard({ c, onOpen }: { c: Constat; onOpen: () => void }) {
  const p = constatProgress(c);
  return (
    <button onClick={onOpen} className={cx('card w-full min-w-0 text-left p-3.5 border-l-[6px] active:scale-[.995] transition', c.status === 'solde' ? 'border-l-emerald-500' : p.late ? 'border-l-red-600' : 'border-l-amber-500')} data-testid="constat-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="font-bold truncate">{machineOf(c)}</div><div className="text-xs text-slate-500">{c.ref} · {frDate(c.date)}{c.zoneName && ` · ${c.zoneName}`}</div></div>
        <div className="text-right shrink-0"><div className="font-extrabold tabular-nums text-amber-600">{kg(c.quantite)}</div><EtatBadge solde={c.status === 'solde'} /></div>
      </div>
      {typesText(c) && <div className="text-xs font-semibold text-brand-600 dark:text-brand-400 mt-1">{typesText(c)}</div>}
      {c.description && <div className="text-sm text-slate-600 dark:text-slate-300 mt-1 line-clamp-2 break-words">{c.description}</div>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs font-semibold text-slate-500">
        <span className={cx('flex items-center gap-1', !decided(c) && c.status !== 'solde' && 'text-amber-600')}><Gavel size={13} />{decided(c) ? c.decision.join(', ') : 'Décision à prendre'}</span>
        <span className={cx(p.late > 0 && 'text-red-600')}>{p.total ? `Actions ${p.done}/${p.total}${p.late ? ` · ${p.late} en retard` : ''}` : 'Aucune action'}</span>
        {c.photoIds.length > 0 && <span className="flex items-center gap-1"><Camera size={13} />{c.photoIds.length}</span>}
      </div>
    </button>
  );
}
