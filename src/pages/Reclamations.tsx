import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Camera, CheckCircle2, ClipboardList, FileText, Loader2, PenLine, Plus, Recycle, Search } from 'lucide-react';
import { useData, useStoredState } from '../hooks';
import { Empty, Kpi, PageHeader } from '../components/ui';
import ReclamationForm from '../components/ReclamationForm';
import { bordOf, RulesNotice, SituationBadge } from '../components/ConstatParts';
import FilterBar, { CONSTAT_BAR } from '../components/FilterBar';
import { canCreate, filterReclamations, lieuOf, PARTIES, plusRecent, plusUrgent, SENS, situation } from '../lib/reclamations';
import { EMPTY_FILTERS, type Filters } from '../lib/stats';
import { useSession } from '../lib/session';
import { useSyncState } from '../lib/sync';
import type { Reclamation, Sens } from '../types';
import { cx, frDate, norm, today } from '../lib/utils';

/** Les deux parties : production (agent 5S) et service déchet, avec leur nombre de constats */
export function PartieTabs({ value, onChange, count, tout }: { value: Sens | ''; onChange: (s: Sens | '') => void; count: (s: Sens | '') => number; tout?: boolean }) {
  const btn = (s: Sens | '', titre: string, detail: string) => (
    <button type="button" key={s || 'tout'} aria-pressed={value === s} onClick={() => onChange(s)} data-testid={`partie-${s || 'tout'}`}
      className={cx('rounded-xl border-2 px-3 py-2.5 text-left min-w-0 transition', value === s ? 'border-amber-600 bg-amber-50 dark:bg-amber-500/10' : 'border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-850')}>
      <span className="flex items-center justify-between gap-2"><span className="font-bold text-sm leading-tight">{titre}</span><span className={cx('rounded-full px-2 py-0.5 text-xs font-bold tabular-nums shrink-0', value === s ? 'bg-amber-600 text-white' : 'bg-slate-100 dark:bg-ink-800 text-slate-500')}>{count(s)}</span></span>
      <span className="block text-xs text-slate-500 mt-0.5">{detail}</span>
    </button>
  );
  return <div className={cx('grid gap-2 mb-3', tout ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2')}>{tout && btn('', 'Les deux parties', 'Production et service déchet')}{SENS.map((s) => btn(s, PARTIES[s].titre, PARTIES[s].detail))}</div>;
}

type Etat = '' | 'a_traiter' | 'retard' | 'traite';
const ETATS: { id: Etat; label: string }[] = [{ id: '', label: 'Tous' }, { id: 'a_traiter', label: 'À traiter' }, { id: 'retard', label: 'En retard' }, { id: 'traite', label: 'Traités' }];

/** Saisie : constats à traiter, par partie. Historique : tous, avec les filtres. */
export default function Reclamations({ historique = false }: { historique?: boolean }) {
  const data = useData(), nav = useNavigate(), loc = useLocation(), { profile } = useSession();
  const denied = useSyncState().reclDenied;
  const [v, setV] = useStoredState<{ sens: Sens | ''; etat: Etat }>(historique ? 'gw-recl-hist-vue' : 'gw-recl-vue', { sens: historique ? '' : 'vers_dechet', etat: '' });
  const [filters, setFilters] = useStoredState<Filters>('gw-recl-hist', { ...EMPTY_FILTERS, period: 'all' });
  const [q, setQ] = useState(''), [creating, setCreating] = useState(false), [limit, setLimit] = useState(40);
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;

  const t = today(), nq = norm(q.trim()), all = data.reclamations, sens = v.sens || 'vers_dechet';
  const base = historique ? filterReclamations(all, filters, t) : all.filter((r) => r.statut !== 'traite');
  const okEtat = (r: Reclamation) => !historique || !v.etat || (v.etat === 'traite' ? r.statut === 'traite' : v.etat === 'retard' ? situation(r, t) === 'En retard' : r.statut !== 'traite');
  const list = base.filter((r) => (!v.sens || r.sens === v.sens) && okEtat(r) && (!nq || norm([r.ref, lieuOf(r), r.zoneName, r.benne, r.anomalie, r.description, r.signalePar, r.serviceAgit].join(' ')).includes(nq))).sort(historique ? plusRecent : plusUrgent);
  const partie = all.filter((r) => r.sens === sens), ouverts = partie.filter((r) => r.statut !== 'traite'), peut = canCreate(sens, profile);
  const open = (id: string) => nav(`/constats/${id}`, { state: { from: loc.pathname } });
  const anciens = [...data.constats].sort((x, y) => y.date.localeCompare(x.date));

  return (
    <div>
      {historique ? <PageHeader title="Historique" subtitle={`${list.length} constat(s) trouvé(s)`} /> : (
        <PageHeader title="Constats à traiter" subtitle={PARTIES[sens].detail}
          actions={peut && <button className="btn-primary !px-4" onClick={() => setCreating(true)} disabled={denied || !data.zones.length} data-testid="recl-new"><Plus size={20} />Nouveau</button>} />
      )}
      <RulesNotice />
      <PartieTabs tout={historique} value={historique ? v.sens : sens} onChange={(s) => setV({ ...v, sens: s })} count={(s) => base.filter((r) => !s || r.sens === s).length} />
      {historique ? <>
        <FilterBar filters={filters} onChange={setFilters} {...data} deviations={all} inspections={[]} {...CONSTAT_BAR} />
        <div className="flex flex-wrap gap-2 mb-3" data-testid="recl-etats">{ETATS.map((e) => <button type="button" key={e.id} aria-pressed={v.etat === e.id} className={v.etat === e.id ? 'chip-on' : 'chip-off'} onClick={() => setV({ ...v, etat: e.id })}>{e.label}</button>)}</div>
      </> : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-3" data-testid="recl-kpis">
          <Kpi label="À traiter" value={<span data-testid="kpi-a-traiter">{ouverts.length}</span>} icon={<ClipboardList size={18} />} tone={ouverts.length ? 'amber' : 'green'} />
          <Kpi label="En retard" value={<span data-testid="kpi-retard">{ouverts.filter((r) => situation(r, t) === 'En retard').length}</span>} icon={<AlertTriangle size={18} />} tone={ouverts.some((r) => situation(r, t) === 'En retard') ? 'red' : 'green'} />
          <Kpi label="Traités ce mois" value={partie.filter((r) => r.statut === 'traite' && r.traiteLe.slice(0, 7) === t.slice(0, 7)).length} icon={<CheckCircle2 size={18} />} tone="green" />
          <Kpi label="Fiches à signer" value={partie.filter((r) => !r.signe).length} icon={<PenLine size={18} />} tone="blue" />
        </div>
      )}
      <div className="relative mb-3"><Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input !pl-10 !py-2.5" placeholder="N°, machine, benne, anomalie…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="recl-search" /></div>
      {list.length ? <>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5" data-testid="recl-list">{list.slice(0, limit).map((r) => <ReclCard key={r.id} r={r} onOpen={() => open(r.id)} />)}</div>
        {list.length > limit && <button className="btn-secondary w-full mt-3" onClick={() => setLimit(limit + 40)}>Afficher plus ({list.length - limit})</button>}
      </> : <Empty icon={<Recycle size={40} />} title={historique || nq ? 'Aucun constat pour ce filtre' : 'Aucun constat à traiter'}
        text={historique || nq ? 'Changez la partie, la période ou la recherche.' : peut ? 'Appuyez sur « Nouveau » pour réclamer. Les constats traités sont dans l’historique.' : sens === 'vers_prod' ? 'Le service déchet saisit ici ses réclamations à la production.' : 'Les agents 5S saisissent ici leurs réclamations au service déchet.'} />}
      {historique && anciens.length > 0 && (
        <details className="card p-4 mt-4" data-testid="anciens"><summary className="font-bold cursor-pointer">Anciennes fiches déchet ({anciens.length})</summary>
          <p className="text-xs text-slate-500 mt-1 mb-2">Saisies avant la nouvelle page. Elles restent lisibles et ne comptent pas dans les indicateurs.</p>
          <ul className="divide-y divide-slate-100 dark:divide-ink-800">{anciens.map((c) => <li key={c.id}><Link className="flex items-center gap-3 py-2.5 text-sm" to={`/constats/ancien/${c.id}`}><FileText size={18} className="text-slate-400 shrink-0" /><span className="min-w-0 flex-1 truncate"><b>{c.machineName}</b> · {c.ref}</span><span className="text-xs text-slate-500 shrink-0">{frDate(c.date)}</span></Link></li>)}</ul>
        </details>
      )}
      {creating && <ReclamationForm data={data} sens={sens} onClose={() => setCreating(false)} onSaved={open} />}
    </div>
  );
}

function ReclCard({ r, onOpen }: { r: Reclamation; onOpen: () => void }) {
  const n = r.photosAvant.length + r.photosApres.length;
  return (
    <button onClick={onOpen} className={cx('card w-full min-w-0 text-left p-3.5 border-l-[6px] active:scale-[.995] transition', bordOf(r))} data-testid="recl-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="font-bold break-words leading-snug">{r.anomalie}</div><div className="text-sm text-slate-600 dark:text-slate-300 break-words">{lieuOf(r)}{r.benne && ` · ${r.benne}`}</div></div>
        <SituationBadge r={r} />
      </div>
      {r.description && <div className="text-sm text-slate-500 mt-1 line-clamp-2 break-words">{r.description}</div>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs font-semibold text-slate-500">
        <span className="font-mono">{r.ref}</span><span>{frDate(r.date)} · {r.zoneName}</span>
        <span className={cx(situation(r) === 'En retard' && 'text-red-600')}>{r.statut === 'traite' ? `Traité le ${frDate(r.traiteLe)}` : `Avant le ${frDate(r.delai)}`}</span>
        <span>→ {r.serviceAgit}</span>
        {n > 0 && <span className="flex items-center gap-1"><Camera size={13} />{n}</span>}
        {r.signe && <span className="flex items-center gap-1 text-emerald-600"><PenLine size={13} />Signé</span>}
      </div>
    </button>
  );
}
