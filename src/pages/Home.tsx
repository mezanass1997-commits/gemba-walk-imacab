import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarRange, ClipboardCheck, Factory, FileWarning, Loader2, Minus } from 'lucide-react';
import { useData, useIsAdmin, useStoredState, type AppData } from '../hooks';
import { Empty, Segmented } from '../components/ui';
import { CategoryDonut, EvolutionChart, type DonutRow } from '../components/Charts';
import { ScopePicker, useScope } from '../components/Scope';
import { ofKind, type TourKind } from '../lib/hebdo';
import { buckets, constatSeries, tourSeries, trend, type Bucket, type Step } from '../lib/overview';
import { constatStats, fmtKg, kgOf } from '../lib/constatStats';
import { computeStats, EMPTY_FILTERS } from '../lib/stats';
import { cx, fmtPct, pct, today } from '../lib/utils';

/** Tableau de bord : les trois suivis côte à côte, chacun avec ses chiffres et son évolution */
export default function Home() {
  const all = useData('tout');
  const admin = useIsAdmin();
  const scope = useScope();
  const [f, setF] = useStoredState<{ step: Step }>('gw-home', { step: 'semaine' });
  if (all.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const data = scope.apply(all);
  const list = buckets(f.step, today());
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Tableau de bord</h1>
        <div className="w-full sm:w-72"><Segmented value={f.step} onChange={(step) => setF({ step })} testid="home-step" options={[{ id: 'semaine', label: '12 semaines' }, { id: 'mois', label: '12 mois' }]} /></div>
      </div>
      <ScopePicker scope={scope} zones={all.zones} machines={data.machines.filter((m) => m.active).length} />
      {all.machines.length === 0 && admin && (
        <div className="mb-4"><Empty icon={<Factory size={40} />} title="Bienvenue" text="Commencez par configurer vos zones et vos machines." action={<Link to="/configuration" className="btn-primary">Configuration initiale</Link>} /></div>
      )}
      <TourBlock kind="jour" data={data} list={list} step={f.step} />
      <TourBlock kind="hebdo" data={data} list={list} step={f.step} />
      <ConstatBlock data={data} list={list} step={f.step} />
    </div>
  );
}

const LOOK = {
  jour: { title: 'SUIVI JOURNALIER', icon: ClipboardCheck, box: 'bg-brand-700', to: '/tour' },
  hebdo: { title: 'GEMBA WALK', icon: CalendarRange, box: 'bg-teal-700', to: '/hebdo' },
  constats: { title: 'CONSTAT ANOMALIE', icon: FileWarning, box: 'bg-amber-700', to: '/constats' }
};
function Block({ id, children }: { id: keyof typeof LOOK; children: ReactNode }) {
  const l = LOOK[id];
  return (
    <section className="card overflow-hidden mb-4" data-testid={`home-${id}`}>
      <div className={cx('flex items-center justify-between gap-2 px-4 py-2.5 text-white', l.box)}>
        <h2 className="flex items-center gap-2 font-extrabold"><l.icon size={20} className="shrink-0" />{l.title}</h2>
        <Link to={`${l.to}/indicateurs`} className="flex items-center gap-1 text-sm font-bold whitespace-nowrap py-1">Détails<ArrowRight size={16} /></Link>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}
/** Chiffre clé, avec l'écart par rapport à la période précédente */
function Figure({ label, value, diff, versus, fmt = String, note, tone, testid }: { label: string; value: string; diff?: number; versus?: string; fmt?: (v: number) => string; note?: string; tone?: 'red' | 'amber'; testid?: string }) {
  const Icon = !diff ? Minus : diff > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-ink-800 p-3 min-w-0">
      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 leading-tight">{label}</div>
      <div className={cx('text-2xl font-extrabold tabular-nums mt-1', tone === 'red' && 'text-red-600 dark:text-red-400', tone === 'amber' && 'text-amber-700 dark:text-amber-400')} data-testid={testid}>{value}</div>
      {diff !== undefined ? <div className="flex items-center gap-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mt-0.5"><Icon size={14} className="shrink-0" /><span>{diff ? `${diff > 0 ? '+' : '−'}${fmt(Math.abs(diff))}` : 'stable'} <span className="font-medium text-slate-500">/ {versus}</span></span></div>
        : note && <div className="text-xs text-slate-500 mt-0.5">{note}</div>}
    </div>
  );
}
const Chart = ({ title, children }: { title: string; children: ReactNode }) => <div className="min-w-0"><h3 className="text-sm font-bold mb-2">{title}</h3>{children}</div>;
const Nothing = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-4 text-sm text-slate-500">{children}</p>;
const words = (step: Step) => (step === 'semaine' ? { cur: 'cette semaine', prev: 'sem. préc.', per: 'par semaine' } : { cur: 'ce mois', prev: 'mois préc.', per: 'par mois' });

function TourBlock({ kind, data, list, step }: { kind: TourKind; data: AppData; list: Bucket[]; step: Step }) {
  const devs = ofKind(data.deviations, kind), insps = ofKind(data.inspections, kind), w = words(step);
  const series = tourSeries(devs, insps, data.machines, list);
  const releves = trend(series, (p) => p.releves), soldes = trend(series, (p) => p.soldes), real = trend(series, (p) => p.realisation);
  const open = devs.filter((d) => d.status !== 'resolu').length;
  // répartition sur toute la période affichée
  const s = computeStats({ ...data, deviations: devs, inspections: insps }, { ...EMPTY_FILTERS, period: 'custom', from: list[0].from, to: list[list.length - 1].to }, today());
  return (
    <Block id={kind}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <Figure label={`Écarts ${w.cur}`} value={String(releves.now)} diff={releves.diff} versus={w.prev} testid={`home-${kind}-releves`} />
        <Figure label={`Soldés ${w.cur}`} value={String(soldes.now)} diff={soldes.diff} versus={w.prev} testid={`home-${kind}-soldes`} />
        <Figure label="Machines auditées" value={fmtPct(real.now, 0)} diff={Math.round(real.diff)} versus={w.prev} fmt={(v) => `${v} pts`} testid={`home-${kind}-realisation`} />
        <Figure label="Écarts en cours" value={String(open)} note="à solder, toutes dates" tone={open ? 'amber' : undefined} testid={`home-${kind}-open`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Chart title={`Évolution ${w.per}`}><EvolutionChart data={series} series={[{ key: 'releves', name: 'Écarts relevés', color: '#2b7de9' }, { key: 'soldes', name: 'Écarts soldés', color: '#16a34a' }]} height="h-56" /></Chart>
        <Chart title="Écarts par catégorie">{s.totalDeviations ? <CategoryDonut data={s.byCategory.filter((c) => c.count > 0)} total={s.totalDeviations} /> : <Nothing>Aucun écart sur cette période.</Nothing>}</Chart>
      </div>
    </Block>
  );
}

function ConstatBlock({ data, list, step }: { data: AppData; list: Bucket[]; step: Step }) {
  const w = words(step), series = constatSeries(data.constats, list), all = constatStats(data.constats);
  const shown = constatStats(data.constats.filter((c) => c.date >= list[0].from && c.date <= list[list.length - 1].to));
  const n = trend(series, (p) => p.constats), q = trend(series, (p) => p.kg);
  const types: DonutRow[] = shown.byType.filter((t) => t.constats > 0).map((t) => ({ id: t.key, name: t.label, color: t.color, count: t.constats, pct: pct(t.constats, shown.total) }));
  return (
    <Block id="constats">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <Figure label={`Constats ${w.cur}`} value={String(n.now)} diff={n.diff} versus={w.prev} testid="home-constats-n" />
        <Figure label={`Déchet ${w.cur}`} value={fmtKg(q.now)} diff={q.diff} versus={w.prev} fmt={fmtKg} testid="home-constats-kg" />
        <Figure label="Décisions à prendre" value={String(all.waiting)} note={`${all.open} constat(s) en cours`} tone={all.waiting ? 'amber' : undefined} testid="home-constats-waiting" />
        <Figure label="Actions en retard" value={String(all.actions.late)} note={`${all.actions.open} action(s) en cours`} tone={all.actions.late ? 'red' : undefined} testid="home-constats-late" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-5 min-w-0">
          <Chart title={`Déchet ${w.per} (kg)`}><EvolutionChart data={series} series={[{ key: 'kg', name: 'Déchet', color: '#d97706', fmt: fmtKg }]} /></Chart>
          <Chart title={`Constats ${w.per}`}><EvolutionChart data={series} series={[{ key: 'constats', name: 'Constats', color: '#2b7de9' }]} /></Chart>
        </div>
        <Chart title="Constats par type de déchet">{shown.total ? <CategoryDonut data={types} total={shown.total} unit="constats" /> : <Nothing>Aucun constat sur cette période.</Nothing>}
          {kgOf(shown.list) > 0 && <p className="text-xs text-slate-500 mt-2">Total sur la période : <b>{fmtKg(shown.kg)}</b>.</p>}</Chart>
      </div>
    </Block>
  );
}
