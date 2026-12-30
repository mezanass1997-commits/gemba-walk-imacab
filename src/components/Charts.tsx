import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from 'recharts';
import type { CategoryStat } from '../lib/stats';
import { isoWeek, weekLabel } from '../lib/hebdo';
import { fmtPct, frDate } from '../lib/utils';

const tooltipStyle = { borderRadius: 12, border: '1px solid #cbd5e1', fontSize: 13, color: '#0f172a' };

export type DonutRow = Pick<CategoryStat, 'id' | 'name' | 'color' | 'count' | 'pct'>;
export function CategoryDonut({ data, total, unit = 'écarts' }: { data: DonutRow[]; total: number; unit?: string }) {
  const shown = data.filter((d) => d.count > 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-4">
      <div className="relative w-48 h-48 shrink-0">
        {total > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={shown} dataKey="count" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={shown.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}>
                {shown.map((d) => <Cell key={d.id} fill={d.color} />)}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} formatter={(v: number, n: string) => [`${v} (${fmtPct((v / total) * 100)})`, n]} />
            </PieChart>
          </ResponsiveContainer>
        ) : <div className="w-full h-full rounded-full border-[18px] border-slate-200 dark:border-ink-700" />}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-3xl font-extrabold tabular-nums">{total}</span>
          <span className="text-xs font-semibold text-slate-500">{unit}</span>
        </div>
      </div>
      <ul className="grow basis-60 min-w-0 space-y-1.5" data-testid="category-legend">
        {data.map((d) => (
          <li key={d.id} className="flex items-center gap-2 text-sm">
            <span className="w-3 h-3 rounded-sm shrink-0" style={{ background: d.color }} />
            <span className="flex-1 min-w-0 break-words leading-tight font-medium">{d.name}</span>
            <span className="tabular-nums font-bold w-8 text-right">{d.count}</span>
            <span className="tabular-nums text-slate-500 w-16 text-right" data-testid={`pct-${d.name}`}>{fmtPct(d.pct)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HBarList({ items, color = '#2b7de9', onClick }: { items: { id: string; label: string; sub?: string; value: number; pct?: number }[]; color?: string; onClick?: (id: string) => void }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((i, idx) => (
        <li key={i.id}>
          <button className="w-full text-left" onClick={() => onClick?.(i.id)} disabled={!onClick}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold truncate"><span className="text-slate-400 tabular-nums mr-1.5">{idx + 1}.</span>{i.label}{i.sub && <span className="text-slate-500 font-normal"> · {i.sub}</span>}</span>
              <span className="tabular-nums font-bold shrink-0">{i.value}{i.pct !== undefined && <span className="text-slate-500 font-medium"> · {fmtPct(i.pct)}</span>}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-ink-700 overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: color }} />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function TrendChart({ data, weekly }: { data: { date: string; count: number }[]; weekly?: boolean }) {
  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b833" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(d) => (weekly ? `S${isoWeek(d).week}` : frDate(d).slice(0, 5))} tick={{ fontSize: 11, fill: '#64748b' }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => (weekly ? weekLabel(d as string) : frDate(d as string))} formatter={(v: number) => [v, 'Écarts']} />
          <Bar dataKey="count" fill="#2b7de9" radius={[6, 6, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface EvolutionSerie { key: string; name: string; color: string; fmt?: (v: number) => string }
/** Évolution par semaine ou par mois : une ou deux séries de même unité (jamais deux échelles sur le même graphique) */
export function EvolutionChart({ data, series, height = 'h-44' }: { data: { label: string; full: string }[]; series: EvolutionSerie[]; height?: string }) {
  const values = data.flatMap((d) => series.map((s) => Number((d as Record<string, unknown>)[s.key] ?? 0)));
  if (!values.some((v) => v > 0)) return <p className="rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-4 text-sm text-slate-500">Pas encore de données sur cette période.</p>;
  return (
    <div className={height} data-testid="evolution">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: -18 }} barGap={2} barCategoryGap="22%">
          <CartesianGrid stroke="#94a3b833" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={{ stroke: '#94a3b855' }} tickLine={false} interval="preserveStartEnd" minTickGap={4} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={48} />
          <Tooltip cursor={{ fill: '#94a3b822' }} contentStyle={tooltipStyle} labelFormatter={(_l, p) => p?.[0]?.payload?.full ?? _l} formatter={(v: number, n: string) => [series.find((s) => s.name === n)?.fmt?.(v) ?? v, n]} />
          {series.length > 1 && <Legend verticalAlign="top" height={26} iconType="square" iconSize={10} formatter={(v) => <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{v}</span>} />}
          {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
