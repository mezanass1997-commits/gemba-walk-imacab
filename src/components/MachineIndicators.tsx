import { useNavigate } from 'react-router-dom';
import type { Machine } from '../types';
import type { Filters, Stats } from '../lib/stats';
import { cx, fmtPct } from '../lib/utils';

/** Indicateurs par machine : toutes les machines du périmètre, même sans écart */
export function MachineIndicators({ s, machines, filters, zoneName }: { s: Stats; machines: Machine[]; filters: Filters; zoneName: (id: string | null) => string }) {
  const nav = useNavigate();
  const byId = new Map(s.byMachine.map((m) => [m.machineId, m]));
  const scope = machines.filter((m) => m.active && (!filters.machineId || m.id === filters.machineId) && (!filters.zoneId || m.zoneId === filters.zoneId));
  const rows = [
    ...scope.map((m) => {
      const st = byId.get(m.id);
      return { id: m.id, code: m.code, name: m.name, zone: zoneName(m.zoneId), inspections: st?.inspections ?? 0, total: st?.total ?? 0, open: st?.open ?? 0, critical: st?.critical ?? 0, pct: st?.pct ?? 0 };
    }),
    // machines supprimées ou désactivées qui ont encore des écarts sur la période
    ...s.byMachine.filter((m) => !scope.some((x) => x.id === m.machineId) && m.total > 0)
      .map((m) => ({ id: m.machineId, code: m.code, name: m.name, zone: m.zoneName, inspections: m.inspections, total: m.total, open: m.open, critical: m.critical, pct: m.pct }))
  ].sort((a, b) => b.total - a.total || b.critical - a.critical || a.name.localeCompare(b.name, 'fr', { numeric: true }));
  if (!rows.length) return <p className="text-sm text-slate-500">Aucune machine dans le périmètre.</p>;
  const max = Math.max(...rows.map((r) => r.total), 1);
  const solvedOf = (r: { total: number; open: number }) => (r.total ? ((r.total - r.open) / r.total) * 100 : null);
  const solvedCls = (v: number | null) => (v === null ? 'text-slate-400' : v >= 80 ? 'text-emerald-600' : v >= 50 ? 'text-amber-600' : 'text-red-600');
  const bar = (n: number) => <div className="h-1.5 mt-1.5 rounded-full bg-slate-100 dark:bg-ink-700 overflow-hidden"><div className="h-full rounded-full bg-amber-500" style={{ width: `${(n / max) * 100}%` }} /></div>;
  return (
    <>
      {/* Téléphone : une ligne par machine, chiffres en dessous */}
      <ul className="sm:hidden divide-y divide-slate-100 dark:divide-ink-800 -mx-1" data-testid="machine-indicators">
        {rows.map((r) => {
          const solved = solvedOf(r);
          return (
            <li key={r.id} data-testid="mi-row">
              <button className="w-full text-left px-1 py-2.5 rounded-lg active:bg-slate-50 dark:active:bg-ink-800/50" onClick={() => nav(`/machines/${r.id}`)}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold truncate">{r.code && <span className="text-slate-500 font-semibold mr-1">{r.code}</span>}{r.name}</span>
                  <span className="text-xs text-slate-500 shrink-0">{r.zone || 'Sans zone'}</span>
                </div>
                <div className="grid grid-cols-4 gap-1 mt-1 text-center">
                  {[['Écarts', String(r.total), 'font-extrabold'], ['Ouverts', String(r.open), r.open ? 'text-amber-600 font-bold' : 'text-slate-400 font-bold'],
                    ['Critiques', String(r.critical), r.critical ? 'text-red-600 font-bold' : 'text-slate-400 font-bold'], ['Résolus', solved === null ? '—' : fmtPct(solved, 0), solvedCls(solved) + ' font-semibold']].map(([k, v, c]) => (
                    <div key={k} className="rounded-lg bg-slate-50 dark:bg-ink-800 py-1">
                      <div className={cx('tabular-nums text-[15px] leading-tight', c)}>{v}</div>
                      <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">{k}</div>
                    </div>
                  ))}
                </div>
                {bar(r.total)}
                <span className="sr-only">{fmtPct(r.pct)} du total</span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* PC / tablette : tableau */}
      <div className="hidden sm:block -mx-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200 dark:border-ink-700">
              <th className="py-2 pl-4 pr-2 font-semibold">Machine</th>
              <th className="py-2 px-2 font-semibold text-right">Inspections</th>
              <th className="py-2 px-2 font-semibold text-right">Écarts</th>
              <th className="py-2 px-2 font-semibold text-right">Ouverts</th>
              <th className="py-2 px-2 font-semibold text-right">Critiques</th>
              <th className="py-2 px-2 font-semibold text-right">Résolus</th>
              <th className="py-2 pl-2 pr-4 font-semibold text-right">Part</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-ink-800">
            {rows.map((r) => {
              const solved = solvedOf(r);
              return (
                <tr key={r.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-ink-800/50" onClick={() => nav(`/machines/${r.id}`)}>
                  <td className="py-2 pl-4 pr-2">
                    <div className="font-bold">{r.code && <span className="text-slate-500 mr-1 font-semibold">{r.code}</span>}{r.name} <span className="text-xs text-slate-500 font-medium">· {r.zone || 'Sans zone'}</span></div>
                    <div className="max-w-[240px]">{bar(r.total)}</div>
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">{r.inspections}</td>
                  <td className="py-2 px-2 text-right tabular-nums font-extrabold">{r.total}</td>
                  <td className={cx('py-2 px-2 text-right tabular-nums font-bold', r.open ? 'text-amber-600' : 'text-slate-400')}>{r.open}</td>
                  <td className={cx('py-2 px-2 text-right tabular-nums font-bold', r.critical ? 'text-red-600' : 'text-slate-400')}>{r.critical}</td>
                  <td className={cx('py-2 px-2 text-right tabular-nums font-semibold', solvedCls(solved))}>{solved === null ? '—' : fmtPct(solved, 0)}</td>
                  <td className="py-2 pl-2 pr-4 text-right tabular-nums text-slate-500">{fmtPct(r.pct)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
