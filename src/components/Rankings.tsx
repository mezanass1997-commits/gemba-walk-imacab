import { useNavigate } from 'react-router-dom';
import type { MachineStat, OperatorStat, Buckets } from '../lib/stats';
import { cx, fmtPct } from '../lib/utils';

const BUCKETS: { k: keyof Buckets; label: string; color: string }[] = [
  { k: 's5', label: '5S', color: '#2b7de9' }, { k: 'nc', label: 'NC', color: '#dc2626' }, { k: 'dechets', label: 'Déch.', color: '#f59e0b' },
  { k: 'securite', label: 'Sécu.', color: '#9333ea' }, { k: 'autres', label: 'Autres', color: '#64748b' }
];

function BucketChips({ b }: { b: Buckets }) {
  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {BUCKETS.map((x) => (
        <span key={x.k} className={cx('text-[11px] font-bold rounded px-1.5 py-0.5 tabular-nums', b[x.k] ? 'text-white' : 'bg-slate-100 dark:bg-ink-800 text-slate-400')} style={b[x.k] ? { background: x.color } : undefined}>
          {x.label} {b[x.k]}
        </span>
      ))}
    </div>
  );
}

function Rank({ n, hot }: { n: number; hot: boolean }) {
  return <span className={cx('w-7 h-7 rounded-lg grid place-items-center text-sm font-extrabold shrink-0', hot ? 'bg-red-600 text-white' : 'bg-slate-100 dark:bg-ink-800 text-slate-500')}>{n}</span>;
}

export function MachineRanking({ rows, limit }: { rows: MachineStat[]; limit?: number }) {
  const nav = useNavigate();
  const list = rows.slice(0, limit ?? rows.length);
  if (!list.length) return <p className="text-sm text-slate-500">Aucune donnée sur la période.</p>;
  const max = list[0]?.total ?? 0;
  return (
    <ul className="divide-y divide-slate-100 dark:divide-ink-800 -mx-1" data-testid="machine-ranking">
      {list.map((m, i) => (
        <li key={m.machineId}>
          <button className="w-full text-left flex items-start gap-3 py-2.5 px-1 rounded-lg hover:bg-slate-50 dark:hover:bg-ink-800/50" onClick={() => nav(`/machines/${m.machineId}`)}>
            <Rank n={i + 1} hot={m.total > 0 && m.total === max} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2">
                <span className="font-bold truncate">{m.name}</span>
                <span className="font-extrabold tabular-nums shrink-0">{m.total}<span className="text-xs text-slate-500 font-semibold"> · {fmtPct(m.pct)}</span></span>
              </div>
              <div className="text-xs text-slate-500 truncate">{m.operators.length ? m.operators.join(', ') : 'Opérateur non renseigné'} · {m.inspections} inspection{m.inspections > 1 ? 's' : ''}</div>
              <BucketChips b={m} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function OperatorRanking({ rows, limit, query = '' }: { rows: OperatorStat[]; limit?: number; query?: string }) {
  const nav = useNavigate();
  const list = rows.slice(0, limit ?? rows.length);
  if (!list.length) return <p className="text-sm text-slate-500">Aucune donnée sur la période.</p>;
  return (
    <ul className="divide-y divide-slate-100 dark:divide-ink-800 -mx-1" data-testid="operator-ranking">
      {list.map((o, i) => (
        <li key={o.operatorId}>
          <button className="w-full text-left flex items-start gap-3 py-2.5 px-1 rounded-lg hover:bg-slate-50 dark:hover:bg-ink-800/50 disabled:opacity-80" disabled={o.operatorId === '__none__'} onClick={() => nav(`/operateurs/${o.operatorId}${query}`)}>
            <Rank n={i + 1} hot={false} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-2">
                <span className="font-bold truncate">{o.name}{o.matricule && <span className="text-slate-500 font-medium text-xs"> · {o.matricule}</span>}</span>
                <span className="font-extrabold tabular-nums shrink-0">{o.total}<span className="text-xs text-slate-500 font-semibold"> · {fmtPct(o.pct)}</span></span>
              </div>
              <div className="text-xs text-slate-500 truncate"><b>{o.inspections}</b> inspection{o.inspections > 1 ? 's' : ''} · {o.machines.join(', ') || '—'}</div>
              <BucketChips b={o} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

export const FAIRNESS_NOTE = "Part des écarts enregistrés (et non un taux de productivité ou de qualité). Outil de suivi et d'amélioration continue — pas une base de décision disciplinaire. Comparez en tenant compte du nombre d'inspections. Sur une machine à plusieurs opérateurs, l'écart compte pour chacun : la somme des parts peut dépasser 100 %.";
