import { useState, type ReactNode } from 'react';
import { Check, CheckCircle2, Circle, Loader2, Pencil, Plus, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { Field, Modal, useConfirm, useToast } from './ui';
import { deleteAction, saveAction, saveDecision, saveResults, saveValidation, setActionDone } from '../lib/constatRepo';
import { DECISIONS, isLate, parseKg, type ActionKind } from '../lib/constats';
import { useIsAdmin } from '../hooks';
import { useSyncState } from '../lib/sync';
import type { Constat, WasteAction } from '../types';
import { cx, frDate, today } from '../lib/utils';

const Err = ({ msg }: { msg: string }) => (msg ? <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2.5 text-sm font-semibold" role="alert">{msg}</div> : null);
const Foot = ({ busy, onClose, onSave, testid, label = 'Enregistrer' }: { busy: boolean; onClose: () => void; onSave: () => void; testid: string; label?: string }) => (
  <><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={busy} onClick={onSave} data-testid={testid}>{busy ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}{label}</button></>
);

/** Statut d'un constat ou d'une action */
export const EtatBadge = ({ solde, late }: { solde: boolean; late?: boolean }) => (
  <span className={cx('rounded-md px-2 py-0.5 text-xs font-bold whitespace-nowrap ring-1', solde ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-transparent dark:text-emerald-300 dark:ring-emerald-500/40'
    : late ? 'bg-red-50 text-red-700 ring-red-200 dark:bg-transparent dark:text-red-300 dark:ring-red-500/40' : 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-transparent dark:text-amber-300 dark:ring-amber-500/40')}>
    {solde ? 'Soldé' : late ? 'En retard' : 'En cours'}
  </span>
);

/** Où copier et publier les règles Firestore */
export const RulesLinks = () => <>Copiez le fichier <a className="underline font-semibold" href="https://raw.githubusercontent.com/mezanass1997-commits/gemba-walk-imacab/main/firestore.rules" target="_blank" rel="noopener noreferrer">firestore.rules</a> dans <a className="underline font-semibold" href="https://console.firebase.google.com/project/gemba-walk-imacab/firestore/rules" target="_blank" rel="noopener noreferrer">Firestore &gt; Règles</a>, puis Publier.</>;

/** Le serveur refuse les constats tant que les nouvelles règles Firestore ne sont pas publiées */
export function RulesNotice() {
  const denied = useSyncState().constatsDenied;
  const admin = useIsAdmin();
  if (!denied) return null;
  return (
    <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 p-3 mb-3 text-sm flex gap-2" role="alert" data-testid="constat-rules-notice">
      <ShieldAlert size={20} className="shrink-0 mt-0.5" />
      <div>{admin ? <><b>Dernière étape : publier les nouvelles règles dans Firebase.</b> La page Constat anomalie déchet sera ouverte juste après (moins de 2 minutes). <RulesLinks /></>
        : <><b>La page Constat anomalie déchet n’est pas encore ouverte.</b> L’administrateur doit publier les nouvelles règles dans Firebase.</>}</div>
    </div>
  );
}

/** Cause / action : ajout ou modification */
function ActionModal({ c, kind, a, onClose }: { c: Constat; kind: ActionKind; a?: WasteAction; onClose: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const [f, setF] = useState({ cause: a?.cause ?? '', action: a?.action ?? '', responsable: a?.responsable ?? '', delai: a?.delai ?? '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save() {
    if (!f.action.trim() && !(kind === 'actions' && f.cause.trim())) return setErr(kind === 'actions' ? 'Écrivez la cause ou l’action.' : 'Écrivez l’action.');
    setBusy(true);
    try {
      await saveAction(c.id, kind, { ...(a ?? { etat: 'en_cours' as const, soldeLe: '' }), cause: f.cause.trim(), action: f.action.trim(), responsable: f.responsable.trim(), delai: f.delai });
      toast(a ? 'Action modifiée' : 'Action ajoutée'); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  async function del() {
    if (!a || !(await confirm({ title: 'Supprimer cette action ?', message: a.action || a.cause, confirmLabel: 'Supprimer', danger: true }))) return;
    try { await deleteAction(c.id, kind, a.id); toast('Action supprimée', 'info'); onClose(); } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal open onClose={onClose} title={<>{a ? 'Modifier l’action' : kind === 'actions' ? 'Nouvelle action' : 'Action finale'}<div className="text-xs font-mono font-medium text-slate-500">{c.ref}</div></>}
      footer={<>{a && <button className="btn-secondary !px-3" onClick={del} aria-label="Supprimer l’action"><Trash2 size={18} className="text-red-600" /></button>}<Foot busy={busy} onClose={onClose} onSave={save} testid="action-save" /></>}>
      <div className="space-y-3">
        <Field label="Action"><textarea className="input min-h-[64px]" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} data-testid="action-text" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Responsable"><input className="input" value={f.responsable} onChange={(e) => setF({ ...f, responsable: e.target.value })} data-testid="action-resp" /></Field>
          <Field label="Délai"><input type="date" className="input" value={f.delai} onChange={(e) => setF({ ...f, delai: e.target.value })} data-testid="action-delai" /></Field>
        </div>
        {kind === 'actions' && <Field label="Cause probable (facultatif)"><textarea className="input min-h-[64px]" value={f.cause} onChange={(e) => setF({ ...f, cause: e.target.value })} data-testid="action-cause" /></Field>}
        <Err msg={err} />
      </div>
    </Modal>
  );
}

/** Bouton rond : solder ou rouvrir une action d'un appui */
export function DoneToggle({ c, kind, a, disabled }: { c: Constat; kind: ActionKind; a: WasteAction; disabled?: boolean }) {
  const toast = useToast();
  const done = a.etat === 'solde';
  return (
    <button type="button" disabled={disabled} className="p-1.5 -m-1.5 shrink-0 disabled:opacity-60" aria-pressed={done} aria-label={done ? 'Rouvrir l’action' : 'Solder l’action'} data-testid="action-toggle"
      onClick={async () => { try { await setActionDone(c.id, kind, a.id, !done); toast(done ? 'Action rouverte' : 'Action soldée', done ? 'info' : 'success'); } catch (e) { toast((e as Error).message, 'error'); } }}>
      {done ? <CheckCircle2 size={26} className="text-emerald-600" /> : <Circle size={26} className={isLate(a) ? 'text-red-500' : 'text-slate-400'} />}
    </button>
  );
}

export function ActionList({ c, kind, canEdit }: { c: Constat; kind: ActionKind; canEdit: boolean }) {
  const [edit, setEdit] = useState<WasteAction | 'new' | null>(null);
  const list = c[kind];
  return (
    <div data-testid={`constat-${kind}`}>
      {list.length > 0 ? (
        <ul className="divide-y divide-slate-100 dark:divide-ink-800 mb-2">
          {list.map((a) => { const late = isLate(a); return (
            <li key={a.id} className="py-2.5 flex gap-3 items-start" data-testid="action-row">
              <DoneToggle c={c} kind={kind} a={a} disabled={!canEdit} />
              <div className="min-w-0 flex-1 text-sm">
                {a.cause && <div className="text-slate-500 break-words">Cause : {a.cause}</div>}
                {a.action && <div className={cx('font-semibold break-words', a.etat === 'solde' && 'line-through decoration-slate-400')}>{a.action}</div>}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-500">
                  <EtatBadge solde={a.etat === 'solde'} late={late} />
                  {a.responsable && <span>Resp. : <b>{a.responsable}</b></span>}
                  {a.delai && <span className={cx(late && 'text-red-600 font-bold')}>Délai : {frDate(a.delai)}</span>}
                  {a.soldeLe && <span>Soldée le {frDate(a.soldeLe)}</span>}
                </div>
              </div>
              {canEdit && <button className="btn-ghost !min-h-[40px] !px-2 shrink-0" onClick={() => setEdit(a)} aria-label="Modifier l’action"><Pencil size={16} /></button>}
            </li>
          ); })}
        </ul>
      ) : <p className="text-sm text-slate-500 mb-2">Aucune action.</p>}
      {canEdit && <button className="btn-secondary w-full" onClick={() => setEdit('new')} data-testid={`add-${kind}`}><Plus size={18} />{kind === 'actions' ? 'Ajouter une action' : 'Ajouter une action finale'}</button>}
      {edit && <ActionModal key={edit === 'new' ? 'new' : edit.id} c={c} kind={kind} a={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

/** Nom et date d'un responsable (décision ou validation) */
function Signer({ title, name, date, onName, onDate, testid }: { title: string; name: string; date: string; onName: (v: string) => void; onDate: (v: string) => void; testid: string }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-ink-700 p-3">
      <div className="font-bold text-sm mb-2">{title}</div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom"><input className="input" value={name} onChange={(e) => { onName(e.target.value); if (e.target.value && !date) onDate(today()); }} data-testid={`${testid}-nom`} /></Field>
        <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => onDate(e.target.value)} data-testid={`${testid}-date`} /></Field>
      </div>
    </div>
  );
}
export interface Names { resp: string; dir: string; }

export function DecisionModal({ c, names, onClose }: { c: Constat; names: Names; onClose: () => void }) {
  const toast = useToast();
  const first = !c.decision.length;
  const [f, setF] = useState({ q: (c.qteTraiter ?? c.quantite) != null ? String(c.qteTraiter ?? c.quantite).replace('.', ',') : '', decision: c.decision, note: c.decisionNote,
    rn: c.decRespNom || (first ? names.resp : ''), rd: c.decRespDate || (first && names.resp ? today() : ''), dn: c.decDirNom || (first ? names.dir : ''), dd: c.decDirDate || (first && names.dir ? today() : '') });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save() {
    const q = parseKg(f.q);
    if (!f.decision.length) return setErr('Choisissez au moins une décision.');
    if (Number.isNaN(q)) return setErr('Quantité à traiter : écrivez un nombre en kg.');
    if (!f.rn.trim() && !f.dn.trim()) return setErr('Indiquez qui a pris la décision (Responsable Production ou Directeur Production).');
    setBusy(true);
    try {
      await saveDecision(c.id, { qteTraiter: q, decision: f.decision, decisionNote: f.note.trim(), decRespNom: f.rn.trim(), decRespDate: f.rn.trim() ? f.rd : '', decDirNom: f.dn.trim(), decDirDate: f.dn.trim() ? f.dd : '' });
      toast('Décision enregistrée'); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={<>Décision de la production<div className="text-xs font-mono font-medium text-slate-500">{c.ref}</div></>} footer={<Foot busy={busy} onClose={onClose} onSave={save} testid="decision-save" />}>
      <div className="space-y-4">
        <div>
          <span className="label">Décision *</span>
          <div className="grid grid-cols-2 gap-2" data-testid="decision-choices">{DECISIONS.map((x) => { const on = f.decision.includes(x); return (
            <button type="button" key={x} aria-pressed={on} onClick={() => { setErr(''); setF({ ...f, decision: on ? f.decision.filter((y) => y !== x) : [...f.decision, x] }); }}
              className={cx('min-h-[50px] rounded-xl border-2 px-3 font-bold text-sm flex items-center justify-between', on ? 'bg-brand-600 border-brand-600 text-white' : 'border-slate-200 dark:border-ink-700')}>{x}{on && <Check size={18} />}</button>
          ); })}</div>
        </div>
        <Field label="Quantité à traiter (kg)"><input className="input" inputMode="decimal" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="decision-qte" /></Field>
        <Field label="Description de la décision"><textarea className="input min-h-[70px]" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} data-testid="decision-note" /></Field>
        <Signer title="Responsable Production" name={f.rn} date={f.rd} onName={(v) => setF((x) => ({ ...x, rn: v }))} onDate={(v) => setF((x) => ({ ...x, rd: v }))} testid="dec-resp" />
        <Signer title="Directeur Production" name={f.dn} date={f.dd} onName={(v) => setF((x) => ({ ...x, dn: v }))} onDate={(v) => setF((x) => ({ ...x, dd: v }))} testid="dec-dir" />
        <Err msg={err} />
      </div>
    </Modal>
  );
}

export function ResultsModal({ c, onClose }: { c: Constat; onClose: () => void }) {
  const toast = useToast();
  const [r, setR] = useState(c.resultats); const [o, setO] = useState(c.objectif); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function save() { setBusy(true); try { await saveResults(c.id, { resultats: r.trim(), objectif: o.trim() }); toast('Résultats enregistrés'); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); } }
  return (
    <Modal open onClose={onClose} title={<>Résultats<div className="text-xs font-mono font-medium text-slate-500">{c.ref}</div></>} footer={<Foot busy={busy} onClose={onClose} onSave={save} testid="results-save" />}>
      <div className="space-y-3">
        <Field label="Résultats"><textarea className="input min-h-[100px]" value={r} onChange={(e) => setR(e.target.value)} data-testid="results-text" /></Field>
        <Field label="Objectif / Norme"><textarea className="input min-h-[60px]" value={o} onChange={(e) => setO(e.target.value)} data-testid="results-obj" /></Field>
        <Err msg={err} />
      </div>
    </Modal>
  );
}

export function ValidationModal({ c, names, onClose }: { c: Constat; names: Names; onClose: () => void }) {
  const toast = useToast(); const confirm = useConfirm();
  const first = !c.valRespNom && !c.valDirNom;
  const [f, setF] = useState({ rn: c.valRespNom || (first ? c.decRespNom || names.resp : ''), rd: c.valRespDate, dn: c.valDirNom || (first ? c.decDirNom || names.dir : ''), dd: c.valDirDate });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const open = [...c.actions, ...c.finales].filter((a) => a.etat !== 'solde').length;
  async function save(solde: boolean) {
    const rn = f.rn.trim(), dn = f.dn.trim();
    if (solde && !rn && !dn) return setErr('Indiquez qui valide (Responsable Production ou Directeur Production).');
    const warn = [!c.decision.length && 'aucune décision n’est enregistrée', open > 0 && `${open} action(s) ne sont pas soldées`, (!rn || !dn) && `il manque la validation du ${!rn ? 'Responsable' : 'Directeur'} Production`].filter(Boolean);
    if (solde && warn.length && !(await confirm({ title: 'Solder quand même ?', message: <>Attention : {warn.join(' ; ')}.</>, confirmLabel: 'Solder' }))) return;
    setBusy(true);
    try {
      await saveValidation(c.id, { valRespNom: rn, valRespDate: rn ? f.rd || today() : '', valDirNom: dn, valDirDate: dn ? f.dd || today() : '' }, solde);
      toast(solde ? 'Constat soldé' : 'Validation enregistrée'); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={<>Validation<div className="text-xs font-mono font-medium text-slate-500">{c.ref}</div></>}
      footer={<><button className="btn-secondary flex-1" disabled={busy} onClick={() => save(false)} data-testid="validation-save"><Save size={18} />Enregistrer</button>{c.status !== 'solde' && <button className="btn-success flex-1" disabled={busy} onClick={() => save(true)} data-testid="validation-solder"><CheckCircle2 size={18} />Valider et solder</button>}</>}>
      <div className="space-y-3">
        <Signer title="Validation Responsable Production" name={f.rn} date={f.rd} onName={(v) => setF((x) => ({ ...x, rn: v }))} onDate={(v) => setF((x) => ({ ...x, rd: v }))} testid="val-resp" />
        <Signer title="Validation Directeur Production" name={f.dn} date={f.dd} onName={(v) => setF((x) => ({ ...x, dn: v }))} onDate={(v) => setF((x) => ({ ...x, dd: v }))} testid="val-dir" />
        {open > 0 && <p className="text-sm text-amber-700 dark:text-amber-300 font-semibold">{open} action(s) encore en cours.</p>}
        <Err msg={err} />
      </div>
    </Modal>
  );
}

export function Card({ n, title, action, children }: { n?: number; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-4 mb-3">
      <div className="flex items-center justify-between gap-2 mb-3"><h2 className="font-bold flex items-center gap-2">{n && <span className="w-6 h-6 rounded-md bg-brand-600 text-white text-xs font-extrabold grid place-items-center">{n}</span>}{title}</h2>{action}</div>
      {children}
    </section>
  );
}
