import { useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Segmented } from './ui';
import { pareto } from '../lib/pareto';
import type { Stats } from '../lib/stats';
import { fmtPct, norm } from '../lib/utils';

type Kind = 'machines' | 'categories' | 'types';
const tooltipStyle = { borderRadius: 12, border: '1px solid #cbd5e1', fontSize: 13, color: '#0f172a' };
const short = (s: string, n = 11) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Pareto des écarts (règle des 80/20) : par machine, par catégorie ou par type d'écart */
export function ParetoCard({ s }: { s: Stats }) {
  const [kind, setKind] = useState<Kind>('machines');
  const items = kind === 'machines'
    ? s.byMachine.map((m) => ({ key: m.machineId, label: m.code || m.name, full: m.code ? `${m.code} – ${m.name}` : m.name, count: m.total }))
    : kind === 'categories'
      ? s.byCategory.map((c) => ({ key: c.id, label: c.name, full: c.name, count: c.count }))
      : (() => {
          const m = new Map<string, { label: string; count: number }>();
          for (const d of s.devs) { const k = norm(d.title.trim()); const e = m.get(k); if (e) e.count++; else m.set(k, { label: d.title.trim(), count: 1 }); }
          return [...m.entries()].map(([key, v]) => ({ key, label: v.label, full: v.label, count: v.count }));
        })();
  const fullOf = new Map(items.map((i) => [i.key, i.full]));
  const p = pareto(items, 10);
  const vital = new Set(p.vitalFew.map((r) => r.key));
  const data = p.rows.map((r) => ({ ...r, short: short(r.label), full: fullOf.get(r.key) ?? r.label }));
  const unit = kind === 'machines' ? 'machine(s)' : kind === 'categories' ? 'catégorie(s)' : "type(s) d'écart";

  return (
    <section className="card p-4" data-testid="pareto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-bold">Pareto des écarts</h2>
        <div className="w-full sm:w-auto"><Segmented value={kind} onChange={setKind} testid="pareto-tabs" options={[{ id: 'machines', label: 'Machines' }, { id: 'categories', label: 'Catégories' }, { id: 'types', label: 'Types' }]} /></div>
      </div>
      {!p.total ? <p className="text-sm text-slate-500">Aucun écart sur la période.</p> : <>
        <div className="h-64 -ml-2" data-testid="pareto-chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b833" />
              <XAxis dataKey="short" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={data.length > 5 ? -35 : 0} textAnchor={data.length > 5 ? 'end' : 'middle'} height={data.length > 5 ? 56 : 28} />
              <YAxis yAxisId="n" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} width={30} />
              <YAxis yAxisId="p" orientation="right" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11, fill: '#64748b' }} width={38} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(_l: string, pl: any[]) => pl?.[0]?.payload?.full ?? _l}
                formatter={(v: number, n: string) => (n === 'cum' ? [fmtPct(v), 'Cumul'] : [v, 'Écarts'])} />
              <ReferenceLine yAxisId="p" y={80} stroke="#64748b" strokeDasharray="5 4" label={{ value: '80 %', position: 'insideTopRight', fontSize: 11, fill: '#64748b' }} />
              <Bar yAxisId="n" dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                {data.map((r) => <Cell key={r.key} fill={vital.has(r.key) ? '#dc2626' : '#2b7de9'} />)}
              </Bar>
              <Line yAxisId="p" dataKey="cum" type="monotone" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-200 px-3 py-2 text-sm" data-testid="pareto-vital">
          <b>À traiter en priorité :</b> {p.vitalFew.length} {unit} font {fmtPct(p.vitalFew[p.vitalFew.length - 1]?.cum ?? 0, 0)} des écarts — {p.vitalFew.map((r) => fullOf.get(r.key) ?? r.label).join(', ')}.
        </div>
        <ol className="mt-3 divide-y divide-slate-100 dark:divide-ink-800 text-sm">
          {p.rows.map((r, i) => (
            <li key={r.key} className="flex items-center gap-2 py-1.5">
              <span className={vital.has(r.key) ? 'w-6 h-6 rounded-md grid place-items-center text-xs font-extrabold bg-red-600 text-white' : 'w-6 h-6 rounded-md grid place-items-center text-xs font-bold bg-slate-100 dark:bg-ink-800 text-slate-500'}>{i + 1}</span>
              <span className="flex-1 min-w-0 truncate font-medium">{fullOf.get(r.key) ?? r.label}</span>
              <span className="tabular-nums font-bold w-8 text-right">{r.count}</span>
              <span className="tabular-nums text-slate-500 w-14 text-right">{fmtPct(r.pct)}</span>
              <span className="tabular-nums text-amber-600 w-14 text-right" title="Cumul">{fmtPct(r.cum, 0)}</span>
            </li>
          ))}
        </ol>
      </>}
    </section>
  );
}
