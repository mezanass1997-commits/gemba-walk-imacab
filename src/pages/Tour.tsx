import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Circle, AlertTriangle, Plus, Search, User, Flag, RotateCcw, FileSpreadsheet, Factory, Loader2, ClipboardList, Check, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '../db';
import { useData, useShifts, currentShift, type AppData } from '../hooks';
import { Modal, ProgressBar, useConfirm, useToast, Empty, Segmented } from '../components/ui';
import DeviationForm from '../components/DeviationForm';
import { DeviationCard, DeviationDetail } from '../components/DeviationViews';
import { CategoryDonut } from '../components/Charts';
import { getOrCreateInspection, markCompliant, roundId, setInspectionOperators, setRoundStatus, ensureRound, deleteInspection } from '../lib/repo';
import { canEditRecord } from '../lib/session';
import { opIdsOf } from '../lib/operators';
import { participantsOf } from '../lib/participants';
import { Participants } from '../components/Participants';
import { computeStats, EMPTY_FILTERS } from '../lib/stats';
import type { Deviation, Inspection, Machine, Shift } from '../types';
import { HEBDO, mondayOf, weekLabel, weekShort, type TourKind } from '../lib/hebdo';
import { addDays, cx, fmtPct, frDate, frDateLong, norm, toISODate, today } from '../lib/utils';
import { isCritical } from '../lib/defaults';

/** Tour de ligne : journalière (date + poste) ou hebdomadaire (une par semaine, date = lundi) */
export default function Tour({ kind = 'jour' }: { kind?: TourKind }) {
  const hebdo = kind === 'hebdo';
  const data = useData(kind);
  const dayShifts = useShifts();
  const shifts = hebdo ? [HEBDO] : dayShifts;
  const [date, setDate] = useState(hebdo ? mondayOf(today()) : today());
  const [shiftId, setShiftId] = useState<string>(() => (hebdo ? HEBDO.id : currentShift(shifts).id));
  const shift = shifts.find((s) => s.id === shiftId) ?? shifts[0];
  const [zone, setZone] = useState('');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<string | null>(null);
  const [summary, setSummary] = useState(false);
  const confirm = useConfirm();
  const rid = shift ? roundId(date, shift.id) : '';
  const round = useLiveQuery(() => (rid ? db.rounds.get(rid) : undefined), [rid]);

  const insps = useMemo(() => data.inspections.filter((i) => i.date === date && i.shiftId === shift?.id), [data.inspections, date, shift?.id]);
  const inspByMachine = useMemo(() => new Map(insps.map((i) => [i.machineId, i])), [insps]);
  const devCount = useMemo(() => {
    const ids = new Set(insps.map((i) => i.id)); const m = new Map<string, { n: number; crit: number }>();
    data.deviations.forEach((d) => { if (ids.has(d.inspectionId)) { const c = m.get(d.inspectionId) ?? { n: 0, crit: 0 }; c.n++; if (isCritical(d.severity)) c.crit++; m.set(d.inspectionId, c); } });
    return m;
  }, [data.deviations, insps]);

  const machines = data.machines.filter((m) => m.active || inspByMachine.has(m.id));
  const visible = machines.filter((m) => (!zone || m.zoneId === zone) && (!q || norm(`${m.code} ${m.name} ${m.type}`).includes(norm(q))));
  const activeMachines = data.machines.filter((m) => m.active);
  const doneCount = activeMachines.filter((m) => { const i = inspByMachine.get(m.id); return i && i.status !== 'en_cours'; }).length;
  const totalDevs = insps.reduce((s, i) => s + (devCount.get(i.id)?.n ?? 0), 0);
  const completion = activeMachines.length ? (doneCount / activeMachines.length) * 100 : 0;

  const assignedOps = (m: Machine) => data.operators.filter((o) => o.active && o.machineIds.includes(m.id));
  const lastOps = useMemo(() => lastOperatorByMachine(data.inspections, shift?.id ?? '', date), [data.inspections, shift?.id, date]);
  const cardOperator = (m: Machine, i?: Inspection) => {
    if (i?.operatorName) return i.operatorName;
    const last = (lastOps.get(m.id) ?? []).map((id) => data.operators.find((o) => o.id === id && o.active)?.name).filter(Boolean);
    if (last.length) return last.join(', ');
    const a = assignedOps(m);
    return a.length === 1 ? a[0].name : a.length ? `${a.length} opérateurs affectés` : '';
  };
  const zoneName = (id: string | null) => data.zones.find((z) => z.id === id)?.name ?? '';

  async function finish() {
    if (!shift) return;
    const left = activeMachines.length - doneCount;
    if (left > 0 && !(await confirm({ title: hebdo ? 'Terminer la tour hebdomadaire ?' : 'Terminer la Tour de Ligne ?', message: <><b>{left}</b> machine(s) active(s) n'ont pas encore été inspectées. Vous pourrez toujours compléter l'inspection plus tard.</>, confirmLabel: 'Terminer' }))) return;
    await ensureRound(date, shift);
    await setRoundStatus(roundId(date, shift.id), 'terminee');
    setSummary(true);
  }

  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;

  return (
    <div>
      {hebdo ? <WeekPicker week={date} onChange={setDate} /> : <>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Tour de ligne</h1>
          <div className="text-sm text-slate-500 dark:text-slate-400 capitalize">{frDateLong(date)}</div>
        </div>
        <input type="date" className="input !w-auto !py-2" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date d'inspection" data-testid="tour-date" />
      </div>
      <div className="mb-3"><Segmented value={shiftId} onChange={setShiftId} options={shifts.map((s) => ({ id: s.id, label: s.name }))} testid="tour-shift" /></div>
      </>}

      {shift && <Participants key={rid} date={date} shift={shift} insps={insps} all={data.inspections} people={data.allInspections} round={round} />}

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
            <span className="flex items-center gap-1.5"><Flag size={16} />Tour terminée{round.completedAt ? `${hebdo ? ` le ${frDate(toISODate(new Date(round.completedAt)))}` : ''} à ${new Date(round.completedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}</span>
            <span className="flex gap-1">
              <button className="underline" onClick={() => setSummary(true)}>Résumé</button>·
              <button className="underline" onClick={() => setRoundStatus(round.id, 'en_cours')}>Rouvrir</button>
            </span>
          </div>
        )}
      </div>

      {data.machines.length === 0 ? (
        <Empty icon={<Factory size={40} />} title="Aucune machine configurée" text="Ajoutez les machines de votre zone de production pour commencer la tour de ligne."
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
            const i = inspByMachine.get(m.id);
            const c = i ? devCount.get(i.id) : undefined;
            const op = cardOperator(m, i);
            const state = !i ? 'todo' : i.status === 'conforme' ? 'ok' : c?.n ? (c.crit ? 'crit' : 'dev') : 'progress';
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
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1"><User size={12} />{op || 'Opérateur non défini'}{zoneName(m.zoneId) && ` · ${zoneName(m.zoneId)}`}</div>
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
          <button className="btn-primary w-full !min-h-[56px] text-base shadow-lg" onClick={finish} data-testid="finish-tour"><Flag size={20} />{hebdo ? 'Terminer la tour hebdomadaire' : 'Terminer la Tour de Ligne'}</button>
        </div>
      </>)}

      {sheet && shift && (
        <MachineSheet machineId={sheet} date={date} shift={shift} data={data} inspection={inspByMachine.get(sheet) ?? null} lastOperatorIds={lastOps.get(sheet) ?? []} onClose={() => setSheet(null)} />
      )}
      {summary && shift && <RoundSummary date={date} shift={shift} data={data} onClose={() => setSummary(false)} />}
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

/** Derniers opérateurs relevés sur chaque machine pour ce poste (avant la date affichée) */
function lastOperatorByMachine(insps: Inspection[], shiftId: string, date: string) {
  const m = new Map<string, { d: string; ops: string[] }>();
  for (const i of insps) {
    if (i.shiftId !== shiftId || i.date >= date || !opIdsOf(i).length) continue;
    const cur = m.get(i.machineId);
    if (!cur || i.date + i.updatedAt > cur.d) m.set(i.machineId, { d: i.date + i.updatedAt, ops: opIdsOf(i) });
  }
  return new Map([...m].map(([k, v]) => [k, v.ops]));
}

function MachineSheet({ machineId, date, shift, data, inspection, lastOperatorIds, onClose }: { machineId: string; date: string; shift: Shift; data: AppData; inspection: Inspection | null; lastOperatorIds: string[]; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const m = data.machines.find((x) => x.id === machineId)!;
  const periodText = shift.id === HEBDO.id ? 'cette semaine' : 'ce poste';
  const assigned = data.operators.filter((o) => o.active && o.machineIds.includes(m.id));
  // Pré-sélection : opérateurs de l'inspection, sinon ceux du même poste la dernière fois, sinon l'unique opérateur affecté
  const [opIds, setOpIds] = useState<string[]>(() => {
    if (inspection) return opIdsOf(inspection);
    const last = lastOperatorIds.filter((id) => data.operators.some((o) => o.id === id && o.active));
    return last.length ? last : assigned.length === 1 ? [assigned[0].id] : [];
  });
  const [form, setForm] = useState<Inspection | null>(null);
  const [detail, setDetail] = useState<Deviation | null>(null);
  const devs = data.deviations.filter((d) => inspection && d.inspectionId === inspection.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const ops = data.operators.filter((o) => o.active || opIds.includes(o.id));
  const onMachine = ops.filter((o) => o.machineIds.includes(m.id));
  const others = ops.filter((o) => !o.machineIds.includes(m.id));
  const nameOf = (id: string) => data.operators.find((o) => o.id === id)?.name ?? inspection?.operatorNames?.[inspection.operatorIds?.indexOf(id) ?? -1] ?? '';
  const catColor = (id: string) => data.categories.find((c) => c.id === id)?.color;

  // Un ou plusieurs opérateurs sur la machine : chaque appui ajoute ou retire l'opérateur.
  // Les enregistrements se suivent (appuis rapides) : le dernier choix est toujours celui qui reste.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  function toggleOp(id: string) {
    const next = opIds.includes(id) ? opIds.filter((x) => x !== id) : [...opIds, id];
    setOpIds(next);
    saving.current = saving.current.catch(() => undefined).then(async () => {
      const i = await getOrCreateInspection(date, shift, m, next);
      await setInspectionOperators(i.id, next);
    }).catch((e) => toast((e as Error).message || 'Erreur lors de l’enregistrement', 'error'));
  }
  async function addDeviation() { await saving.current; setForm(await getOrCreateInspection(date, shift, m, opIds)); }
  async function compliant() {
    await saving.current;
    const i = await getOrCreateInspection(date, shift, m, opIds);
    await markCompliant(i.id); toast(`${m.name} : conforme`); onClose();
  }
  async function resetInspection() {
    if (!inspection) return;
    if (await confirm({ title: "Annuler l'inspection ?", message: devs.length ? <>Les <b>{devs.length}</b> écart(s) enregistrés sur cette machine pour {periodText} seront supprimés.</> : "La machine repassera à l'état « À inspecter ».", confirmLabel: 'Annuler l’inspection', danger: true })) {
      await deleteInspection(inspection.id); toast('Inspection annulée', 'info'); onClose();
    }
  }

  return (
    <>
      <Modal open={!form && !detail} onClose={onClose} title={<>{m.code && <span className="text-slate-500 mr-1">{m.code}</span>}{m.name}<div className="text-sm font-medium text-slate-500">{[m.type, data.zones.find((z) => z.id === m.zoneId)?.name, shift.id === HEBDO.id ? weekShort(date) : shift.name].filter(Boolean).join(' · ')}</div></>}
        footer={<div className="w-full flex flex-col gap-2">
          <button className="btn-primary w-full !min-h-[56px] text-base" onClick={addDeviation} data-testid="add-deviation"><Plus size={22} />Ajouter un écart</button>
          {devs.length === 0 && inspection?.status !== 'conforme' && <button className="btn-success w-full" onClick={compliant} data-testid="mark-compliant"><CheckCircle2 size={20} />Conforme – aucun écart</button>}
        </div>}>
        <div className="mb-4">
          <span className="label">Opérateurs sur la machine <span className="font-medium text-slate-500">(un ou plusieurs)</span></span>
          {onMachine.length > 0 && (
            <div className="grid grid-cols-2 gap-2 mb-2" data-testid="sheet-operator-buttons">
              {onMachine.map((o) => (
                <button type="button" key={o.id} onClick={() => toggleOp(o.id)} aria-pressed={opIds.includes(o.id)}
                  className={cx('min-h-[52px] rounded-xl border-2 px-3 py-1.5 text-left transition flex items-center gap-2', opIds.includes(o.id) ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-850')}>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm leading-tight">{o.name}</div>
                    {o.matricule && <div className={cx('text-xs', opIds.includes(o.id) ? 'text-brand-100' : 'text-slate-500')}>Mat. {o.matricule}</div>}
                  </div>
                  {opIds.includes(o.id) && <Check size={18} className="shrink-0" />}
                </button>
              ))}
            </div>
          )}
          {opIds.some((id) => !onMachine.some((o) => o.id === id)) && (
            <div className="flex flex-wrap gap-1.5 mb-2" data-testid="sheet-operator-extra">
              {opIds.filter((id) => !onMachine.some((o) => o.id === id)).map((id) => (
                <button type="button" key={id} className="chip-on !min-h-[40px]" onClick={() => toggleOp(id)} aria-label={`Retirer ${nameOf(id)}`}>{nameOf(id)}<X size={16} /></button>
              ))}
            </div>
          )}
          <select className="input" value="" onChange={(e) => e.target.value && toggleOp(e.target.value)} data-testid="sheet-operator" aria-label="Autre opérateur">
            <option value="">{onMachine.length ? '+ Autre opérateur (remplaçant)…' : '+ Choisir un opérateur'}</option>
            {others.filter((o) => !opIds.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.name}{o.matricule ? ` (${o.matricule})` : ''}</option>)}
          </select>
          <span className="block text-xs text-slate-500 mt-1.5" data-testid="sheet-operator-sel">{opIds.length ? <><b className="text-slate-700 dark:text-slate-200">{opIds.length > 1 ? `${opIds.length} sélectionnés : ` : 'Sélectionné : '}{opIds.map(nameOf).filter(Boolean).join(', ')}</b>{opIds.length > 1 && ' · les écarts comptent pour chacun'}</> : 'Aucun opérateur sélectionné. Touchez un ou plusieurs noms.'}</span>
        </div>

        {inspection?.status === 'conforme' && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 p-3 font-semibold flex items-center gap-2 mb-3"><CheckCircle2 size={20} />Machine inspectée – conforme, aucun écart.</div>
        )}
        <div className="section-title mb-2">Écarts enregistrés ({devs.length})</div>
        {devs.length === 0 ? <p className="text-sm text-slate-500 mb-2">Aucun écart enregistré sur cette machine pour {periodText}.</p> : (
          <div className="space-y-2">{devs.map((d) => <DeviationCard key={d.id} d={d} compact color={catColor(d.categoryId)} onOpen={() => setDetail(d)} />)}</div>
        )}
        {inspection && canEditRecord(inspection) && devs.every((d) => canEditRecord(d)) && <button className="btn-ghost w-full mt-3 text-sm text-slate-500" onClick={resetInspection}><RotateCcw size={16} />Annuler l'inspection de cette machine</button>}
      </Modal>
      <DeviationForm open={!!form} inspection={form} categories={data.categories} onClose={() => setForm(null)} />
      <DeviationDetail d={detail} categories={data.categories} onClose={() => setDetail(null)} />
    </>
  );
}

function RoundSummary({ date, shift, data, onClose }: { date: string; shift: Shift; data: AppData; onClose: () => void }) {
  const nav = useNavigate();
  const hebdo = shift.id === HEBDO.id;
  const stats = computeStats(data, { ...EMPTY_FILTERS, period: 'custom', from: date, to: date, shiftId: shift.id }, today());
  const doneIds = new Set(stats.insps.filter((i) => i.status !== 'en_cours').map((i) => i.machineId));
  const missing = data.machines.filter((m) => m.active && !doneIds.has(m.id));
  const who = participantsOf(stats.insps);
  return (
    <Modal open onClose={onClose} wide title={<>{hebdo ? 'Résumé de la tour hebdomadaire' : 'Résumé de la Tour de Ligne'}<div className={cx('text-sm font-medium text-slate-500', !hebdo && 'capitalize')}>{hebdo ? weekLabel(date) : `${frDateLong(date)} · ${shift.name}`}</div></>}
      footer={<>
        <button className="btn-secondary flex-1" onClick={onClose}>Fermer</button>
        <button className="btn-primary flex-1" onClick={() => nav(hebdo ? `/hebdo/rapport?semaine=${date}` : `/export?date=${date}&shift=${shift.id}`)} data-testid="summary-report"><FileSpreadsheet size={18} />{hebdo ? 'Rapport' : 'Rapport Excel'}</button>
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
            <li key={m.machineId} className="py-2 flex justify-between text-sm"><span className="font-semibold">{m.name} <span className="text-slate-500 font-normal">{m.operators.join(', ')}</span></span>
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
