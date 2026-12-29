import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Circle, AlertTriangle, Plus, Search, Flag, RotateCcw, FileSpreadsheet, Factory, Loader2, ClipboardList, ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '../db';
import { useData, type AppData } from '../hooks';
import { Modal, ProgressBar, useConfirm, useToast, Empty } from '../components/ui';
import DeviationForm from '../components/DeviationForm';
import { DeviationCard, DeviationDetail } from '../components/DeviationViews';
import { CategoryDonut } from '../components/Charts';
import { getOrCreateInspection, mainInspection, markCompliant, roundId, setRoundStatus, ensureRound, deleteInspection } from '../lib/repo';
import { canEditRecord } from '../lib/session';
import { participantsOf } from '../lib/participants';
import { Participants } from '../components/Participants';
import { computeStats, EMPTY_FILTERS } from '../lib/stats';
import type { Deviation, Inspection, Shift } from '../types';
import { DAY, HEBDO, inTour, mondayOf, weekLabel, weekShort, type TourKind } from '../lib/hebdo';
import { addDays, cx, fmtPct, frDate, frDateLong, norm, toISODate, today } from '../lib/utils';
import { isCritical } from '../lib/defaults';

/** Saisie : suivi journalier (une fiche par machine et par jour) ou Gemba Walk (une par semaine, date = lundi) */
export default function Tour({ kind = 'jour' }: { kind?: TourKind }) {
  const hebdo = kind === 'hebdo';
  const data = useData(kind);
  const tour = hebdo ? HEBDO : DAY;
  const [date, setDate] = useState(hebdo ? mondayOf(today()) : today());
  const [zone, setZone] = useState('');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<string | null>(null);
  const [summary, setSummary] = useState(false);
  const confirm = useConfirm();
  const rid = roundId(date, tour.id);
  const round = useLiveQuery(() => db.rounds.get(rid), [rid]);

  const insps = useMemo(() => data.inspections.filter((i) => inTour(i, date, tour)), [data.inspections, date, tour]);
  // Une seule fiche par machine ; les jours saisis autrefois par poste en ont plusieurs, comptées ensemble
  const byMachine = useMemo(() => {
    const devs = new Map<string, Deviation[]>();
    data.deviations.forEach((d) => { const l = devs.get(d.inspectionId); if (l) l.push(d); else devs.set(d.inspectionId, [d]); });
    const m = new Map<string, { list: Inspection[]; n: number; crit: number; done: boolean }>();
    for (const i of insps) {
      const e = m.get(i.machineId) ?? { list: [], n: 0, crit: 0, done: false }, l = devs.get(i.id) ?? [];
      e.list.push(i); e.n += l.length; e.crit += l.filter((d) => isCritical(d.severity)).length; e.done ||= i.status !== 'en_cours'; m.set(i.machineId, e);
    }
    return m;
  }, [data.deviations, insps]);

  const machines = data.machines.filter((m) => m.active || byMachine.has(m.id));
  const visible = machines.filter((m) => (!zone || m.zoneId === zone) && (!q || norm(`${m.code} ${m.name} ${m.type}`).includes(norm(q))));
  const activeMachines = data.machines.filter((m) => m.active);
  const doneCount = activeMachines.filter((m) => byMachine.get(m.id)?.done).length;
  const totalDevs = [...byMachine.values()].reduce((s, e) => s + e.n, 0);
  const completion = activeMachines.length ? (doneCount / activeMachines.length) * 100 : 0;

  const zoneName = (id: string | null) => data.zones.find((z) => z.id === id)?.name ?? '';

  async function finish() {
    const left = activeMachines.length - doneCount;
    if (left > 0 && !(await confirm({ title: hebdo ? 'Terminer le Gemba Walk ?' : 'Terminer le suivi du jour ?', message: <><b>{left}</b> machine(s) active(s) n'ont pas encore été inspectées. Vous pourrez toujours compléter l'inspection plus tard.</>, confirmLabel: 'Terminer' }))) return;
    await ensureRound(date, tour);
    await setRoundStatus(rid, 'terminee');
    setSummary(true);
  }

  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;

  return (
    <div>
      {hebdo ? <WeekPicker week={date} onChange={setDate} /> : <>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight capitalize">{frDateLong(date)}</h2>
          {date === today() && <div className="text-xs font-semibold text-emerald-600">Aujourd’hui</div>}
        </div>
        <input type="date" className="input !w-auto !py-2" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date d'inspection" data-testid="tour-date" />
      </div>
      </>}

      <Participants key={rid} date={date} tour={tour} insps={insps} all={data.inspections} people={data.allInspections} round={round} />

      <div className="card p-4 mb-3">
        <div className="flex items-end justify-between mb-2">
          <div>
            <div className="section-title">Avancement</div>
            <div className="text-2xl font-extrabold tabular-nums" data-testid="tour-progress">{doneCount}/{activeMachines.length} <span className="text-base font-bold text-slate-500">machines · {fmtPct(completion, 0)}</span></div>
          </div>
          <div className="text-right">
            <div className="section-title">Écarts</div>
            <div className="text-2xl font-extrabold tabular-nums text-amber-600" data-testid="tour-devcount">{totalDevs}</div>
          </div>
        </div>
        <ProgressBar value={completion} />
        {round?.status === 'terminee' && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 px-3 py-2 text-sm font-semibold">
            <span className="flex items-center gap-1.5"><Flag size={16} />{hebdo ? 'Gemba Walk terminé' : 'Suivi terminé'}{round.completedAt ? `${hebdo ? ` le ${frDate(toISODate(new Date(round.completedAt)))}` : ''} à ${new Date(round.completedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
            <span className="flex gap-1">
              <button className="underline" onClick={() => setSummary(true)}>Résumé</button>·
              <button className="underline" onClick={() => setRoundStatus(round.id, 'en_cours')}>Rouvrir</button>
            </span>
          </div>
        )}
      </div>

      {data.machines.length === 0 ? (
        <Empty icon={<Factory size={40} />} title="Aucune machine configurée" text="Ajoutez les machines de votre zone de production pour commencer le suivi."
          action={<Link to="/configuration" className="btn-primary">Configurer mes machines</Link>} />
      ) : (<>
        <div className="flex gap-2 mb-3">
          <div className="relative flex-1">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input !pl-10 !py-2.5" placeholder="Rechercher une machine" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {data.zones.length > 0 && (
            <select className="input !w-auto !py-2.5 max-w-[45%]" value={zone} onChange={(e) => setZone(e.target.value)} aria-label="Zone">
              <option value="">Toutes zones</option>{data.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5" data-testid="machine-cards">
          {visible.map((m) => {
            const c = byMachine.get(m.id);
            const state = !c ? 'todo' : c.n ? (c.crit ? 'crit' : 'dev') : c.done ? 'ok' : 'progress';
            const styles = {
              todo: 'border-l-slate-300 dark:border-l-ink-700',
              progress: 'border-l-brand-500',
              ok: 'border-l-emerald-500 bg-emerald-50/50 dark:bg-emerald-500/5',
              dev: 'border-l-amber-500',
              crit: 'border-l-red-600'
            }[state];
            return (
              <button key={m.id} onClick={() => setSheet(m.id)} className={cx('card border-l-[6px] p-3.5 text-left flex items-center gap-3 active:scale-[.99] transition', styles)} data-testid="machine-card" data-state={state}>
                <div className="shrink-0">
                  {state === 'todo' && <Circle size={30} className="text-slate-300 dark:text-slate-600" />}
                  {state === 'progress' && <Loader2 size={30} className="text-brand-500" />}
                  {state === 'ok' && <CheckCircle2 size={30} className="text-emerald-600" />}
                  {(state === 'dev' || state === 'crit') && <span className={cx('w-[30px] h-[30px] rounded-full grid place-items-center text-white font-extrabold text-sm', state === 'crit' ? 'bg-red-600' : 'bg-amber-500')}>{c?.n}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold truncate">{m.code && <span className="text-slate-500 font-semibold mr-1">{m.code}</span>}{m.name}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{[m.type, zoneName(m.zoneId)].filter(Boolean).join(' · ')}</div>
                </div>
                <span className={cx('text-[11px] font-bold uppercase rounded-md px-2 py-1 shrink-0',
                  state === 'todo' && 'bg-slate-100 text-slate-500 dark:bg-ink-800', state === 'progress' && 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
                  state === 'ok' && 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
                  (state === 'dev' || state === 'crit') && 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300')}>
                  {state === 'todo' ? 'À inspecter' : state === 'progress' ? 'En cours' : state === 'ok' ? 'Conforme' : `${c?.n} écart${(c?.n ?? 0) > 1 ? 's' : ''}`}
                </span>
              </button>
            );
          })}
        </div>
        {visible.length === 0 && <p className="text-center text-slate-500 py-8">Aucune machine ne correspond.</p>}

        <div className="sticky bottom-[76px] lg:bottom-4 mt-4 z-20">
          <button className="btn-primary w-full !min-h-[56px] text-base shadow-lg" onClick={finish} data-testid="finish-tour"><Flag size={20} />{hebdo ? 'Terminer le Gemba Walk' : 'Terminer le suivi du jour'}</button>
        </div>
      </>)}

      {sheet && <MachineSheet machineId={sheet} date={date} tour={tour} data={data} inspections={byMachine.get(sheet)?.list ?? []} onClose={() => setSheet(null)} />}
      {summary && <RoundSummary date={date} tour={tour} data={data} onClose={() => setSummary(false)} />}
    </div>
  );
}

/** Choix de la semaine : précédente / suivante (jamais au-delà de la semaine en cours) */
function WeekPicker({ week, onChange }: { week: string; onChange: (w: string) => void }) {
  const cur = mondayOf(today());
  return (
    <div className="card p-2 mb-3 flex items-center justify-between gap-2" data-testid="week-picker">
      <button className="btn-secondary !px-3 !min-h-[44px]" onClick={() => onChange(addDays(week, -7))} aria-label="Semaine précédente"><ChevronLeft size={20} /></button>
      <div className="text-center min-w-0">
        <div className="font-extrabold text-lg leading-tight" data-testid="week-label">{weekShort(week)}{week === cur && <span className="text-xs font-semibold text-emerald-600"> · en cours</span>}</div>
        <div className="text-xs text-slate-500">du {frDate(week)} au {frDate(addDays(week, 6))}</div>
      </div>
      <button className="btn-secondary !px-3 !min-h-[44px]" disabled={week >= cur} onClick={() => onChange(addDays(week, 7))} aria-label="Semaine suivante"><ChevronRight size={20} /></button>
    </div>
  );
}

function MachineSheet({ machineId, date, tour, data, inspections, onClose }: { machineId: string; date: string; tour: Shift; data: AppData; inspections: Inspection[]; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const m = data.machines.find((x) => x.id === machineId)!;
  const hebdo = tour.id === HEBDO.id;
  const inspection = mainInspection(inspections, tour);
  const ids = new Set(inspections.map((i) => i.id));
  const [form, setForm] = useState<Inspection | null>(null);
  const [detail, setDetail] = useState<Deviation | null>(null);
  const devs = data.deviations.filter((d) => ids.has(d.inspectionId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const conforme = devs.length === 0 && inspections.some((i) => i.status === 'conforme');
  const catColor = (id: string) => data.categories.find((c) => c.id === id)?.color;

  async function addDeviation() { setForm(await getOrCreateInspection(date, tour, m)); }
  async function compliant() {
    try { const i = await getOrCreateInspection(date, tour, m); await markCompliant(i.id); toast(`${m.name} : conforme`); onClose(); }
    catch (e) { toast((e as Error).message, 'error'); }
  }
  async function resetInspection() {
    if (await confirm({ title: "Annuler l'inspection ?", message: devs.length ? <>Les <b>{devs.length}</b> écart(s) enregistrés sur cette machine {hebdo ? 'cette semaine' : 'ce jour'} seront supprimés.</> : "La machine repassera à l'état « À inspecter ».", confirmLabel: 'Annuler l’inspection', danger: true })) {
      for (const i of inspections) await deleteInspection(i.id); toast('Inspection annulée', 'info'); onClose();
    }
  }

  return (
    <>
      <Modal open={!form && !detail} onClose={onClose} title={<>{m.code && <span className="text-slate-500 mr-1">{m.code}</span>}{m.name}<div className="text-sm font-medium text-slate-500">{[m.type, data.zones.find((z) => z.id === m.zoneId)?.name, hebdo ? weekShort(date) : frDate(date)].filter(Boolean).join(' · ')}</div></>}
        footer={<div className="w-full flex flex-col gap-2">
          <button className="btn-primary w-full !min-h-[56px] text-base" onClick={addDeviation} data-testid="add-deviation"><Plus size={22} />Ajouter un écart</button>
          {devs.length === 0 && !conforme && <button className="btn-success w-full" onClick={compliant} data-testid="mark-compliant"><CheckCircle2 size={20} />Conforme – aucun écart</button>}
        </div>}>
        {conforme && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 p-3 font-semibold flex items-center gap-2 mb-3"><CheckCircle2 size={20} />Machine inspectée – conforme, aucun écart.</div>
        )}
        <div className="section-title mb-2">Écarts enregistrés ({devs.length})</div>
        {devs.length === 0 ? <p className="text-sm text-slate-500 mb-2">Aucun écart enregistré sur cette machine {hebdo ? 'cette semaine' : 'ce jour'}.</p> : (
          <div className="space-y-2">{devs.map((d) => <DeviationCard key={d.id} d={d} compact color={catColor(d.categoryId)} onOpen={() => setDetail(d)} />)}</div>
        )}
        {inspection && inspections.every((i) => canEditRecord(i)) && devs.every((d) => canEditRecord(d)) && <button className="btn-ghost w-full mt-3 text-sm text-slate-500" onClick={resetInspection}><RotateCcw size={16} />Annuler l'inspection de cette machine</button>}
      </Modal>
      <DeviationForm open={!!form} inspection={form} categories={data.categories} onClose={() => setForm(null)} />
      <DeviationDetail d={detail} categories={data.categories} onClose={() => setDetail(null)} />
    </>
  );
}

function RoundSummary({ date, tour, data, onClose }: { date: string; tour: Shift; data: AppData; onClose: () => void }) {
  const nav = useNavigate();
  const hebdo = tour.id === HEBDO.id;
  const stats = computeStats(data, { ...EMPTY_FILTERS, period: 'custom', from: date, to: date }, today());
  const doneIds = new Set(stats.insps.filter((i) => i.status !== 'en_cours').map((i) => i.machineId));
  const missing = data.machines.filter((m) => m.active && !doneIds.has(m.id));
  const who = participantsOf(stats.insps);
  return (
    <Modal open onClose={onClose} wide title={<>{hebdo ? 'Résumé du Gemba Walk' : 'Résumé du suivi journalier'}<div className={cx('text-sm font-medium text-slate-500', !hebdo && 'capitalize')}>{hebdo ? weekLabel(date) : frDateLong(date)}</div></>}
      footer={<>
        <button className="btn-secondary flex-1" onClick={onClose}>Fermer</button>
        <button className="btn-primary flex-1" onClick={() => nav(hebdo ? `/hebdo/rapport?semaine=${date}` : `/tour/rapport?date=${date}`)} data-testid="summary-report"><FileSpreadsheet size={18} />Rapport</button>
      </>}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4" data-testid="summary-kpis">
        {[['Machines inspectées', `${stats.inspectedMachines}/${stats.totalMachines}`], ['Réalisation', fmtPct(stats.completion, 0)], ['Écarts', stats.totalDeviations], ['Critiques', stats.criticalDeviations]].map(([k, v]) => (
          <div key={k as string} className="rounded-xl bg-slate-100 dark:bg-ink-800 p-3"><div className="text-xs font-bold uppercase text-slate-500">{k}</div><div className="text-2xl font-extrabold tabular-nums">{v}</div></div>
        ))}
      </div>
      {who.length > 0 && <div className="mb-4 text-sm" data-testid="summary-participants"><span className="section-title">Participants ({who.length})</span><div className="font-semibold mt-1 break-words">{who.join(', ')}</div></div>}
      <div className="section-title mb-2">Répartition par catégorie</div>
      <CategoryDonut data={stats.byCategory} total={stats.totalDeviations} />
      {stats.byMachine.some((m) => m.total > 0) && (<>
        <div className="section-title mt-5 mb-2">Machines avec écarts</div>
        <ul className="divide-y divide-slate-100 dark:divide-ink-800">
          {stats.byMachine.filter((m) => m.total > 0).map((m) => (
            <li key={m.machineId} className="py-2 flex justify-between text-sm"><span className="font-semibold">{m.name}</span>
              <span className="font-bold tabular-nums">{m.total}{m.critical > 0 && <span className="text-red-600"> · {m.critical} crit.</span>}</span></li>
          ))}
        </ul>
      </>)}
      {missing.length > 0 && (
        <div className="mt-5 rounded-xl bg-amber-50 dark:bg-amber-500/10 p-3">
          <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 mb-1"><AlertTriangle size={16} />Machines non inspectées ({missing.length})</div>
          <div className="text-sm text-amber-900 dark:text-amber-200">{missing.map((m) => m.name).join(', ')}</div>
        </div>
      )}
      {stats.totalDeviations === 0 && missing.length === 0 && <div className="mt-4 flex items-center gap-2 text-emerald-700 font-semibold"><ClipboardList size={18} />Toutes les machines sont conformes.</div>}
    </Modal>
  );
}
