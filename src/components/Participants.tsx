import { useMemo, useState } from 'react';
import { Check, History, Plus, UserPlus, UsersRound, X } from 'lucide-react';
import { Modal, useToast } from './ui';
import { addParticipants, removeParticipant, tourParticipants } from '../lib/repo';
import { parseNames, participantsOf, participantStats } from '../lib/participants';
import { useSession } from '../lib/session';
import type { Inspection, Round, Shift } from '../types';
import { whenText } from '../lib/hebdo';
import { cx, norm } from '../lib/utils';

/** Participants de la tour de ligne (date + poste) : liste, et fenêtre pour ajouter ou retirer des personnes */
export function Participants({ date, shift, insps, all, people, round }: { date: string; shift: Shift; insps: Inspection[]; all: Inspection[]; /** fiches où chercher les noms déjà connus (toutes les tours) */ people: Inspection[]; round: Round | undefined }) {
  const [open, setOpen] = useState(false);
  const list = tourParticipants(insps, round);
  return (
    <div className="card p-4 mb-3" data-testid="participants">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="section-title flex items-center gap-1.5"><UsersRound size={15} />Participants{list.length > 0 && ` (${list.length})`}</div>
          {list.length ? <div className="text-sm font-semibold mt-1 break-words" data-testid="participants-names">{list.join(', ')}</div>
            : <div className="text-sm text-slate-500 mt-1">Qui fait la tour avec vous ?</div>}
        </div>
        <button className="btn-secondary !min-h-[44px] !px-3.5 shrink-0" onClick={() => setOpen(true)} data-testid="participants-edit"><UserPlus size={18} />{list.length ? 'Modifier' : 'Ajouter'}</button>
      </div>
      {open && <ParticipantsModal date={date} shift={shift} list={list} all={all} people={people} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ParticipantsModal({ date, shift, list, all, people, onClose }: { date: string; shift: Shift; list: string[]; all: Inspection[]; people: Inspection[]; onClose: () => void }) {
  const toast = useToast();
  const { profile } = useSession();
  const [text, setText] = useState('');
  const has = (n: string) => list.some((x) => norm(x) === norm(n));
  // Personnes déjà venues (les plus présentes d'abord), précédées de l'utilisateur
  const known = useMemo(() => {
    const names = participantStats(people).map((p) => p.name);
    return profile?.name && !names.some((n) => norm(n) === norm(profile.name)) ? [profile.name, ...names] : names;
  }, [people, profile?.name]);
  // Dernière tour précédente avec des participants
  const last = useMemo(() => {
    const prev = all.filter((i) => (i.participants?.length ?? 0) > 0 && (i.date < date || (i.date === date && i.shiftId !== shift.id)));
    if (!prev.length) return null;
    const ref = prev.reduce((a, b) => (b.date + b.createdAt > a.date + a.createdAt ? b : a));
    return { when: whenText(ref), names: participantsOf(prev.filter((i) => i.date === ref.date && i.shiftId === ref.shiftId)) };
  }, [all, date, shift.id]);
  const missing = last?.names.filter((n) => !has(n)) ?? [];
  const typed = parseNames(text);
  const q = norm(text.trim());
  const suggestions = known.filter((n) => !q || typed.length > 1 || norm(n).includes(q)).slice(0, 24);

  const run = (p: Promise<unknown>) => p.catch((e) => toast((e as Error).message || 'Erreur lors de l’enregistrement', 'error'));
  async function add(names: string[]) { if (names.length) await run(addParticipants(date, shift, names)); }
  async function addTyped() { await add(typed); setText(''); }
  async function done() { await addTyped(); onClose(); } // un nom tapé sans « Ajouter » n'est pas perdu

  return (
    <Modal open onClose={onClose} title={<>Participants de la tour<div className="text-sm font-medium text-slate-500">{whenText({ date, shiftId: shift.id, shiftName: shift.name, createdAt: '' })}</div></>}
      footer={<button className="btn-primary flex-1" onClick={done} data-testid="participants-done"><Check size={18} />Terminé</button>}>
      <div className="space-y-4">
        <form onSubmit={(e) => { e.preventDefault(); addTyped(); }}>
          <label className="label" htmlFor="participant-input">Nom (et fonction)</label>
          <div className="flex gap-2">
            <input id="participant-input" className="input flex-1 min-w-0" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex. A. Nom – Maintenance" autoComplete="off" data-testid="participant-input" />
            <button type="submit" className="btn-primary !px-4 shrink-0" disabled={!typed.length} data-testid="participant-add"><Plus size={18} />Ajouter</button>
          </div>
          <span className="block text-xs text-slate-500 mt-1">Plusieurs personnes : séparez les noms par une virgule.</span>
        </form>

        <div>
          <div className="section-title mb-2">Présents ({list.length})</div>
          {list.length ? (
            <div className="flex flex-wrap gap-1.5" data-testid="participant-list">
              {list.map((n) => <button type="button" key={n} className="chip-on !min-h-[40px] max-w-full" onClick={() => run(removeParticipant(date, shift, n))} aria-label={`Retirer ${n}`}><span className="truncate">{n}</span><X size={16} className="shrink-0" /></button>)}
            </div>
          ) : <p className="text-sm text-slate-500">Personne pour l’instant.</p>}
        </div>

        {last && missing.length > 0 && (
          <button type="button" className="btn-secondary w-full !justify-start text-left !py-2" onClick={() => add(missing)} data-testid="participants-last">
            <History size={18} className="shrink-0" /><span className="min-w-0"><span className="block">Reprendre la dernière tour ({last.when})</span><span className="block text-xs font-medium text-slate-500 truncate">{missing.join(', ')}</span></span>
          </button>
        )}

        {suggestions.length > 0 && (
          <div>
            <div className="section-title mb-2">Ajout rapide</div>
            <div className="flex flex-wrap gap-1.5" data-testid="participant-known">
              {suggestions.map((n) => { const on = has(n); return (
                <button type="button" key={n} aria-pressed={on} className={cx(on ? 'chip-on opacity-60' : 'chip-off', '!min-h-[40px] max-w-full')}
                  onClick={async () => { await run(on ? removeParticipant(date, shift, n) : addParticipants(date, shift, [n])); if (typed.length <= 1) setText(''); }}>
                  {on ? <Check size={16} className="shrink-0" /> : <Plus size={16} className="shrink-0" />}<span className="truncate">{n}</span></button>
              ); })}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
