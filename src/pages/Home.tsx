import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, CalendarRange, ClipboardCheck, Factory, FileWarning, Loader2, Minus } from 'lucide-react';
import { useData, useIsAdmin, useStoredState, type AppData } from '../hooks';
import AndroidUpdate from '../components/AndroidUpdate';
import { Empty, Field } from '../components/ui';
import { CategoryDonut, EvolutionChart, type DonutRow } from '../components/Charts';
import { ScopePicker, useScope } from '../components/Scope';
import { ofKind, type TourKind } from '../lib/hebdo';
import { constatFigures, constatSeries, customRange, evolution, periodView, tourFigures, tourSeries, within, type HomeFilter, type HomePeriod } from '../lib/overview';
import { constatStats, fmtKg } from '../lib/constatStats';
import { computeStats, EMPTY_FILTERS } from '../lib/stats';
import { cx, fmtPct, pct, today } from '../lib/utils';

/** Tableau de bord : les trois suivis côte à côte, chacun avec ses chiffres et son évolution */
export default function Home() {
  const all = useData('tout');
  const admin = useIsAdmin();
  const scope = useScope();
  const [f, setF] = useStoredState<HomeFilter>('gw-home-periode', { period: 'semaine', from: '', to: '' });
  if (all.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const data = scope.apply(all);
  return (
    <div>
      <AndroidUpdate />
      <div className="mb-3">
        <h1 className="text-2xl font-extrabold tracking-tight">Tableau de bord</h1>
        <div className="text-sm text-slate-500 dark:text-slate-400 first-letter:uppercase" data-testid="home-title">{periodView(f, today()).title}</div>
      </div>
      <PeriodFilter f={f} onChange={setF} />
      <ScopePicker scope={scope} zones={all.zones} machines={data.machines.filter((m) => m.active).length} />
      {all.machines.length === 0 && admin && (
        <div className="mb-4"><Empty icon={<Factory size={40} />} title="Bienvenue" text="Commencez par configurer vos zones et vos machines." action={<Link to="/configuration" className="btn-primary">Configuration initiale</Link>} /></div>
      )}
      <TourBlock kind="jour" data={data} f={f} />
      <TourBlock kind="hebdo" data={data} f={f} />
      <ConstatBlock data={data} f={f} />
    </div>
  );
}

const PERIODS: { id: HomePeriod; label: string }[] = [{ id: 'jour', label: 'Aujourd’hui' }, { id: 'semaine', label: 'Cette semaine' }, { id: 'mois', label: 'Ce mois' }, { id: 'perso', label: 'Personnalisé' }];
function PeriodFilter({ f, onChange }: { f: HomeFilter; onChange: (f: HomeFilter) => void }) {
  const choose = (period: HomePeriod) => onChange(period === 'perso' && !f.from && !f.to ? { period, ...periodView({ ...f, period: 'mois' }, today()).range, to: today() } : { ...f, period });
  const r = customRange(f, today());
  return (
    <div className="mb-3" data-testid="home-period">
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">{PERIODS.map((p) => <button type="button" key={p.id} aria-pressed={f.period === p.id} className={cx(f.period === p.id ? 'chip-on' : 'chip-off', 'justify-center')} onClick={() => choose(p.id)}>{p.label}</button>)}</div>
      {f.period === 'perso' && (
        <div className="grid grid-cols-2 gap-2 mt-2 sm:max-w-md">
          <Field label="Du"><input type="date" className="input !py-2.5" value={r.from} max={today()} onChange={(e) => e.target.value && onChange({ ...f, ...r, from: e.target.value })} data-testid="home-from" /></Field>
          <Field label="Au"><input type="date" className="input !py-2.5" value={r.to} max={today()} onChange={(e) => e.target.value && onChange({ ...f, ...r, to: e.target.value })} data-testid="home-to" /></Field>
        </div>
      )}
    </div>
  );
}

const LOOK = {
  jour: { title: 'SUIVI JOURNALIER', icon: ClipboardCheck, box: 'bg-brand-700', to: '/tour' },
  hebdo: { title: 'GEMBA WALK', icon: CalendarRange, box: 'bg-teal-700', to: '/hebdo' },
  constats: { title: 'CONSTAT ANOMALIE DÉCHET', icon: FileWarning, box: 'bg-amber-700', to: '/constats' }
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
function TourBlock({ kind, data, f }: { kind: TourKind; data: AppData; f: HomeFilter }) {
  const devs = ofKind(data.deviations, kind), insps = ofKind(data.inspections, kind), v = periodView(f, today(), kind), evo = evolution(f, today(), kind);
  const now = tourFigures(devs, insps, data.machines, v.range), prev = tourFigures(devs, insps, data.machines, v.prev), series = tourSeries(devs, insps, data.machines, evo.list);
  const open = devs.filter((d) => d.status !== 'resolu').length;
  const s = computeStats({ ...data, deviations: devs, inspections: insps }, { ...EMPTY_FILTERS, period: 'custom', ...v.range }, today());
  return (
    <Block id={kind}>
      {kind === 'hebdo' && f.period !== 'semaine' && f.period !== 'mois' && <p className="text-xs text-slate-500 -mt-1 mb-3">Le GEMBA WALK se fait une fois par semaine : {f.period === 'jour' ? 'les chiffres sont ceux de la semaine en cours' : 'la période compte ses semaines entières'}.</p>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <Figure label={`Écarts ${v.cur}`} value={String(now.releves)} diff={now.releves - prev.releves} versus={v.before} testid={`home-${kind}-releves`} />
        <Figure label={`Soldés ${v.cur}`} value={String(now.soldes)} diff={now.soldes - prev.soldes} versus={v.before} testid={`home-${kind}-soldes`} />
        <Figure label="Machines auditées" value={fmtPct(now.realisation, 0)} diff={Math.round(now.realisation) - Math.round(prev.realisation)} versus={v.before} fmt={(v) => `${v} pts`} testid={`home-${kind}-realisation`} />
        <Figure label="Écarts en cours" value={String(open)} note="à solder, toutes dates" tone={open ? 'amber' : undefined} testid={`home-${kind}-open`} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Chart title={evo.title}><EvolutionChart data={series} series={[{ key: 'releves', name: 'Écarts relevés', color: '#2b7de9' }, { key: 'soldes', name: 'Écarts soldés', color: '#16a34a' }]} height="h-56" /></Chart>
        <Chart title={`Écarts par catégorie ${v.cur}`}>{s.totalDeviations ? <CategoryDonut data={s.byCategory.filter((c) => c.count > 0)} total={s.totalDeviations} /> : <Nothing>Aucun écart sur cette période.</Nothing>}</Chart>
      </div>
    </Block>
  );
}

function ConstatBlock({ data, f }: { data: AppData; f: HomeFilter }) {
  const v = periodView(f, today(), 'constats'), evo = evolution(f, today(), 'constats'), per = evo.title.replace('Évolution ', '');
  const series = constatSeries(data.constats, evo.list), all = constatStats(data.constats), shown = constatStats(data.constats.filter((c) => within(c.date, v.range)));
  const now = constatFigures(data.constats, v.range), prev = constatFigures(data.constats, v.prev);
  const types: DonutRow[] = shown.byType.filter((t) => t.constats > 0).map((t) => ({ id: t.key, name: t.label, color: t.color, count: t.constats, pct: pct(t.constats, shown.total) }));
  return (
    <Block id="constats">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <Figure label={`Constats ${v.cur}`} value={String(now.constats)} diff={now.constats - prev.constats} versus={v.before} testid="home-constats-n" />
        <Figure label={`Déchet ${v.cur}`} value={fmtKg(now.kg)} diff={Math.round((now.kg - prev.kg) * 100) / 100} versus={v.before} fmt={fmtKg} testid="home-constats-kg" />
        <Figure label="Décisions à prendre" value={String(all.waiting)} note={`${all.open} constat(s) en cours`} tone={all.waiting ? 'amber' : undefined} testid="home-constats-waiting" />
        <Figure label="Actions en retard" value={String(all.actions.late)} note={`${all.actions.open} action(s) en cours`} tone={all.actions.late ? 'red' : undefined} testid="home-constats-late" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-5 min-w-0">
          <Chart title={`Déchet en kg ${per}`}><EvolutionChart data={series} series={[{ key: 'kg', name: 'Déchet', color: '#d97706', fmt: fmtKg }]} /></Chart>
          <Chart title={`Constats ${per}`}><EvolutionChart data={series} series={[{ key: 'constats', name: 'Constats', color: '#2b7de9' }]} /></Chart>
        </div>
        <Chart title={`Constats par type ${v.cur}`}>{shown.total ? <CategoryDonut data={types} total={shown.total} unit="constats" /> : <Nothing>Aucun constat sur cette période.</Nothing>}</Chart>
      </div>
    </Block>
  );
}
