import { useState } from 'react';
import { SlidersHorizontal, RotateCcw } from 'lucide-react';
import type { Filters, Period } from '../lib/stats';
import { EMPTY_FILTERS, PERIOD_LABELS, monthLabel, monthOptions } from '../lib/stats';
import type { Category, Machine, Operator, Shift, Zone } from '../types';
import { SEVERITIES, STATUSES } from '../lib/defaults';
import { mondayOf, weekLabel, weekOptions, weekShort } from '../lib/hebdo';
import { cx, today } from '../lib/utils';

/** Tour hebdomadaire : période choisie par semaine ou par mois, sans poste */
export const HEBDO_BAR: Pick<Props, 'periods' | 'hide'> = { periods: ['weekpick', 'month', 'monthpick', 'all'], hide: ['shiftId'] };

interface Props {
  filters: Filters;
  onChange: (f: Filters) => void;
  machines: Machine[]; zones: Zone[]; operators: Operator[]; categories: Category[]; shifts: Shift[];
  deviations?: { date: string }[];   // pour proposer les mois et semaines contenant des données
  inspections?: { date: string }[];
  hide?: (keyof Filters)[];
  periods?: Period[];
}

export default function FilterBar({ filters: f, onChange, machines, zones, operators, categories, shifts, deviations = [], inspections = [], hide = [], periods = ['today', 'yesterday', 'week', 'month', 'monthpick', 'all', 'custom'] }: Props) {
  const [open, setOpen] = useState(false);
  const set = (p: Partial<Filters>) => onChange({ ...f, ...p });
  const keys: (keyof Filters)[] = ['machineId', 'zoneId', 'operatorId', 'shiftId', 'categoryId', 'severity', 'status'];
  const active = keys.filter((k) => !hide.includes(k) && f[k]).length;
  const show = (k: keyof Filters) => !hide.includes(k);
  const sel = 'input !py-2.5';
  return (
    <div className="mb-4 space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex gap-2 overflow-x-auto no-scrollbar flex-1 -mx-1 px-1 py-0.5">
          {periods.map((p) => (
            <button key={p} className={cx(f.period === p ? 'chip-on' : 'chip-off', 'whitespace-nowrap')}
              onClick={() => set(p === 'custom' ? { period: p, from: f.from || today(), to: f.to || today() } : p === 'monthpick' ? { period: p, month: f.month || today().slice(0, 7) } : { period: p })}
              data-testid={`period-${p}`}>{p === 'monthpick' && f.period === 'monthpick' && f.month ? monthLabel(f.month) : p === 'weekpick' && f.period === 'weekpick' ? weekShort(f.week || today()) : PERIOD_LABELS[p]}</button>
          ))}
        </div>
        <button className={cx('chip shrink-0', active ? 'bg-amber-500 border-amber-500 text-white' : 'chip-off')} onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="filters-toggle">
          <SlidersHorizontal size={16} />Filtres{active ? ` (${active})` : ''}
        </button>
      </div>
      {f.period === 'monthpick' && (
        <label className="block">
          <span className="label">Mois</span>
          <select className="input !py-2.5" value={f.month || today().slice(0, 7)} onChange={(e) => set({ month: e.target.value })} data-testid="month-select">
            {monthOptions(today(), deviations.map((d) => d.date)).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
      )}
      {f.period === 'weekpick' && (
        <label className="block">
          <span className="label">Semaine</span>
          <select className="input !py-2.5" value={mondayOf(f.week || today())} onChange={(e) => set({ week: e.target.value === mondayOf(today()) ? '' : e.target.value })} data-testid="week-select">
            {weekOptions(today(), [...inspections, ...deviations].map((d) => d.date)).map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}
          </select>
        </label>
      )}
      {f.period === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <label><span className="label">Du</span><input type="date" className={sel} value={f.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label><span className="label">Au</span><input type="date" className={sel} value={f.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
      )}
      {open && (
        <div className="card p-3 grid grid-cols-2 md:grid-cols-4 gap-2">
          {show('zoneId') && <select className={sel} value={f.zoneId} onChange={(e) => set({ zoneId: e.target.value })} aria-label="Zone">
            <option value="">Toutes zones</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>}
          {show('machineId') && <select className={sel} value={f.machineId} onChange={(e) => set({ machineId: e.target.value })} aria-label="Machine">
            <option value="">Toutes machines</option>{machines.filter((m) => !f.zoneId || m.zoneId === f.zoneId).map((m) => { const z = zones.find((x) => x.id === m.zoneId)?.name; return <option key={m.id} value={m.id}>{m.code ? `${m.code} – ` : ''}{m.name}{z && !f.zoneId ? ` (${z})` : ''}</option>; })}</select>}
          {show('operatorId') && <select className={sel} value={f.operatorId} onChange={(e) => set({ operatorId: e.target.value })} aria-label="Opérateur">
            <option value="">Tous opérateurs</option>{operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}
          {show('shiftId') && <select className={sel} value={f.shiftId} onChange={(e) => set({ shiftId: e.target.value })} aria-label="Poste">
            <option value="">Tous postes</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
          {show('categoryId') && <select className={sel} value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })} aria-label="Catégorie">
            <option value="">Toutes catégories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
          {show('severity') && <select className={sel} value={f.severity} onChange={(e) => set({ severity: e.target.value as Filters['severity'] })} aria-label="Sévérité">
            <option value="">Toutes sévérités</option>{SEVERITIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
          {show('status') && <select className={sel} value={f.status} onChange={(e) => set({ status: e.target.value as Filters['status'] })} aria-label="Statut">
            <option value="">Tous statuts</option>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
          <button className="btn-secondary !min-h-[46px] col-span-2 md:col-span-1" onClick={() => onChange({ ...EMPTY_FILTERS, period: f.period === 'custom' ? 'today' : f.period, month: f.month, week: f.week, ...Object.fromEntries(hide.map((k) => [k, f[k]])) })}>
            <RotateCcw size={16} />Réinitialiser
          </button>
        </div>
      )}
    </div>
  );
}
