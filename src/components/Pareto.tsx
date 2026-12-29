import { useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Segmented } from './ui';
import { pareto } from '../lib/pareto';
import type { Stats } from '../lib/stats';
import { fmtPct } from '../lib/utils';
import { paretoItems, type ParetoKind } from '../lib/indicators';

const tooltipStyle = { borderRadius: 12, border: '1px solid #cbd5e1', fontSize: 13, color: '#0f172a' };
const short = (s: string, n = 11) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export interface ParetoSource { key: string; label: string; full: string; count: number }
export interface ParetoTab { id: string; label: string; items: ParetoSource[]; /** ce qui est compté, ex. « machine(s) » */ unit: string; /** « des écarts », « du déchet »… */ of: string; name: string; fmt?: (v: number) => string }

/** Carte Pareto (règle des 80/20) avec un onglet par point de vue */
export function ParetoTabs({ title, tabs, empty }: { title: string; tabs: ParetoTab[]; empty: string }) {
  const [id, setId] = useState(tabs[0].id);
  const t = tabs.find((x) => x.id === id) ?? tabs[0];
  const fmt = t.fmt ?? String;
  const fullOf = new Map(t.items.map((i) => [i.key, i.full]));
  const p = pareto(t.items, 10);
  const vital = new Set(p.vitalFew.map((r) => r.key));
  const data = p.rows.map((r) => ({ ...r, short: short(r.label), full: fullOf.get(r.key) ?? r.label }));

  return (
    <section className="card p-4" data-testid="pareto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-bold">{title}</h2>
        <div className="w-full sm:w-auto sm:min-w-[320px]"><Segmented value={t.id} onChange={setId} testid="pareto-tabs" options={tabs.map((x) => ({ id: x.id, label: x.label }))} /></div>
      </div>
      {!p.total ? <p className="text-sm text-slate-500">{empty}</p> : <>
        <div className="h-64 -ml-2" data-testid="pareto-chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b833" />
              <XAxis dataKey="short" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={data.length > 5 ? -35 : 0} textAnchor={data.length > 5 ? 'end' : 'middle'} height={data.length > 5 ? 56 : 28} />
              <YAxis yAxisId="n" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} width={t.fmt ? 40 : 30} />
              <YAxis yAxisId="p" orientation="right" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickFormatter={(v: number) => `${v}%`} tick={{ fontSize: 11, fill: '#64748b' }} width={38} />
              <Tooltip contentStyle={tooltipStyle} labelFormatter={(_l: string, pl: any[]) => pl?.[0]?.payload?.full ?? _l}
                formatter={(v: number, n: string) => (n === 'cum' ? [fmtPct(v), 'Cumul'] : [fmt(v), t.name])} />
              <ReferenceLine yAxisId="p" y={80} stroke="#64748b" strokeDasharray="5 4" label={{ value: '80 %', position: 'insideTopRight', fontSize: 11, fill: '#64748b' }} />
              <Bar yAxisId="n" dataKey="count" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                {data.map((r) => <Cell key={r.key} fill={vital.has(r.key) ? '#dc2626' : '#2b7de9'} />)}
              </Bar>
              <Line yAxisId="p" dataKey="cum" type="monotone" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-200 px-3 py-2 text-sm" data-testid="pareto-vital">
          <b>À traiter en priorité :</b> {p.vitalFew.length} {t.unit} font {fmtPct(p.vitalFew[p.vitalFew.length - 1]?.cum ?? 0, 0)} {t.of} — {p.vitalFew.map((r) => fullOf.get(r.key) ?? r.label).join(', ')}.
        </div>
        <ol className="mt-3 divide-y divide-slate-100 dark:divide-ink-800 text-sm">
          {p.rows.map((r, i) => (
            <li key={r.key} className="flex items-center gap-2 py-1.5">
              <span className={vital.has(r.key) ? 'w-6 h-6 rounded-md grid place-items-center text-xs font-extrabold bg-red-600 text-white' : 'w-6 h-6 rounded-md grid place-items-center text-xs font-bold bg-slate-100 dark:bg-ink-800 text-slate-500'}>{i + 1}</span>
              <span className="flex-1 min-w-0 truncate font-medium">{fullOf.get(r.key) ?? r.label}</span>
              <span className="tabular-nums font-bold min-w-[2rem] text-right whitespace-nowrap">{fmt(r.count)}</span>
              <span className="tabular-nums text-slate-500 w-14 text-right">{fmtPct(r.pct)}</span>
              <span className="tabular-nums text-amber-600 w-14 text-right" title="Cumul">{fmtPct(r.cum, 0)}</span>
            </li>
          ))}
        </ol>
      </>}
    </section>
  );
}

/** Pareto des écarts : par machine, par catégorie ou par type d'écart */
export function ParetoCard({ s }: { s: Stats }) {
  const tab = (id: ParetoKind, label: string, unit: string): ParetoTab => ({ id, label, unit, items: paretoItems(s, id), of: 'des écarts', name: 'Écarts' });
  return <ParetoTabs title="Pareto des écarts" empty="Aucun écart sur la période."
    tabs={[tab('machines', 'Machines', 'machine(s)'), tab('categories', 'Catégories', 'catégorie(s)'), tab('types', 'Types', "type(s) d'écart")]} />;
}
