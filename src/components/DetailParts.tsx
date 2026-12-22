import { useState } from 'react';
import type { Category, Deviation, Inspection } from '../types';
import { DeviationCard, DeviationDetail } from './DeviationViews';
import { frDate } from '../lib/utils';
import { cx } from '../lib/utils';
import { opsOf } from '../lib/operators';

export function InspectionHistory({ insps, devs, show }: { insps: Inspection[]; devs: Deviation[]; show: 'operator' | 'machine' }) {
  const [limit, setLimit] = useState(15);
  const n = new Map<string, number>(); devs.forEach((d) => n.set(d.inspectionId, (n.get(d.inspectionId) ?? 0) + 1));
  const list = [...insps].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  if (!list.length) return <p className="text-sm text-slate-500">Aucune inspection sur la période.</p>;
  return (
    <>
      <ul className="divide-y divide-slate-100 dark:divide-ink-800">
        {list.slice(0, limit).map((i) => (
          <li key={i.id} className="py-2 flex items-center justify-between gap-2 text-sm">
            <div className="min-w-0"><div className="font-semibold">{frDate(i.date)} · {i.shiftName}</div>
              <div className="text-xs text-slate-500 truncate">{show === 'operator' ? (i.operatorName || 'Opérateur non renseigné') : i.machineName}</div></div>
            <span className={cx('text-xs font-bold rounded-md px-2 py-1 shrink-0', i.status === 'conforme' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' : i.status === 'ecarts' ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' : 'bg-slate-100 text-slate-600 dark:bg-ink-800')}>
              {i.status === 'conforme' ? 'Conforme' : i.status === 'ecarts' ? `${n.get(i.id) ?? 0} écart(s)` : 'En cours'}
            </span>
          </li>
        ))}
      </ul>
      {list.length > limit && <button className="btn-ghost w-full text-sm" onClick={() => setLimit((l) => l + 30)}>Afficher plus</button>}
    </>
  );
}

export function Assignments({ rows }: { rows: { label: string; inspections: number; devs: number }[] }) {
  if (!rows.length) return <p className="text-sm text-slate-500">Aucune affectation enregistrée sur la période.</p>;
  return (
    <table className="w-full text-sm">
      <thead><tr className="text-left text-xs uppercase text-slate-500"><th className="py-1.5">Nom</th><th className="text-right">Inspections</th><th className="text-right">Écarts</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.label} className="border-t border-slate-100 dark:border-ink-800"><td className="py-2 font-semibold">{r.label}</td><td className="text-right tabular-nums">{r.inspections}</td><td className="text-right tabular-nums font-bold">{r.devs}</td></tr>)}</tbody>
    </table>
  );
}

export function DeviationList({ devs, categories }: { devs: Deviation[]; categories: Category[] }) {
  const [limit, setLimit] = useState(20);
  const [detail, setDetail] = useState<Deviation | null>(null);
  const list = [...devs].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const live = detail ? devs.find((d) => d.id === detail.id) ?? null : null;
  if (!list.length) return <p className="text-sm text-slate-500">Aucun écart sur la période.</p>;
  return (
    <div className="space-y-2">
      {list.slice(0, limit).map((d) => <DeviationCard key={d.id} d={d} color={categories.find((c) => c.id === d.categoryId)?.color} onOpen={() => setDetail(d)} />)}
      {list.length > limit && <button className="btn-secondary w-full" onClick={() => setLimit((l) => l + 30)}>Afficher plus</button>}
      <DeviationDetail d={live} categories={categories} onClose={() => setDetail(null)} />
    </div>
  );
}

export function groupAssignments(insps: Inspection[], devs: Deviation[], key: 'operator' | 'machine') {
  const m = new Map<string, { label: string; inspections: number; devs: number }>();
  // plusieurs opérateurs : une ligne par opérateur
  const lbls = (x: Inspection | Deviation) => {
    if (key === 'machine') return [x.machineName];
    const names = opsOf(x).map((o) => o.name).filter(Boolean);
    return names.length ? names : ['Non renseigné'];
  };
  insps.filter((i) => i.status !== 'en_cours').forEach((i) => lbls(i).forEach((l) => { const r = m.get(l) ?? { label: l, inspections: 0, devs: 0 }; r.inspections++; m.set(l, r); }));
  devs.forEach((d) => lbls(d).forEach((l) => { const r = m.get(l) ?? { label: l, inspections: 0, devs: 0 }; r.devs++; m.set(l, r); }));
  return [...m.values()].sort((a, b) => b.inspections - a.inspections || b.devs - a.devs);
}
