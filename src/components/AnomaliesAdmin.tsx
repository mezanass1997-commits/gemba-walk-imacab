import { useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAnomalies } from '../hooks';
import { saveAnomalies } from '../lib/reclamationRepo';
import { AUTRE, SERVICES, TYPES_PROBLEME, VALORISATION, type Anomalie } from '../lib/reclamations';
import { cx, norm } from '../lib/utils';
import { Field, Modal, useConfirm, useToast } from './ui';
import { ErrBox } from './ConstatParts';

/** Anomalies proposées dans « Constat anomalie déchet » (administrateur) : chacune remplit l'action demandée, l'impact et le service qui agit */
export default function AnomaliesAdmin() {
  const list = useAnomalies(), toast = useToast(), confirm = useConfirm();
  const [open, setOpen] = useState(''), [edit, setEdit] = useState<{ i: number; a: Anomalie } | null>(null), [err, setErr] = useState('');
  const set = (p: Partial<Anomalie>) => { setEdit((e) => e && { ...e, a: { ...e.a, ...p } }); setErr(''); };
  async function save() {
    if (!edit) return; const a = { ...edit.a, nom: edit.a.nom.trim(), action: edit.a.action.trim(), impact: edit.a.impact.trim() };
    if (!a.nom) return setErr('Écrivez l’anomalie.');
    if (norm(a.nom) === norm(AUTRE) || list.some((x, i) => i !== edit.i && norm(x.nom) === norm(a.nom))) return setErr('Cette anomalie existe déjà.');
    await saveAnomalies(edit.i < 0 ? [...list, a] : list.map((x, i) => (i === edit.i ? a : x))); toast(edit.i < 0 ? 'Anomalie ajoutée' : 'Anomalie modifiée'); setOpen(a.type); setEdit(null);
  }
  async function remove(i: number) {
    if (await confirm({ title: 'Retirer cette anomalie de la liste ?', message: <><b>{list[i].nom}</b> ne sera plus proposée. Les constats déjà saisis ne changent pas.</>, confirmLabel: 'Retirer', danger: true })) { await saveAnomalies(list.filter((_, j) => j !== i)); toast('Anomalie retirée', 'info'); }
  }
  return (
    <div data-testid="anomalies-admin">
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">Choisir une anomalie dans un constat remplit l’action demandée, l’impact attendu et le service qui agit.</p>
      <ul className="space-y-1.5 mb-3">{TYPES_PROBLEME.map((t) => {
        const rows = list.map((a, i) => ({ a, i })).filter((x) => x.a.type === t.id), on = open === t.id;
        if (!rows.length) return null;
        return <li key={t.id} className="rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2">
          <button type="button" className="w-full flex items-center gap-2 text-left min-h-[40px]" onClick={() => setOpen(on ? '' : t.id)} aria-expanded={on}><ChevronDown size={18} className={cx('shrink-0 text-slate-500 transition', on && 'rotate-180')} /><span className="w-3 h-3 rounded-sm shrink-0" style={{ background: t.color }} /><span className="flex-1 font-semibold">{t.label}</span><span className="text-xs text-slate-500">{rows.length}</span></button>
          {on && <ul className="divide-y divide-slate-200 dark:divide-ink-700">{rows.map(({ a, i }) => <li key={a.nom} className="flex items-center gap-2 py-1.5"><span className="flex-1 min-w-0 text-sm break-words"><b>{a.nom}</b><span className="block text-xs text-slate-500">{a.action}{a.action && ' · '}{a.service}</span></span>
            <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => { setErr(''); setEdit({ i, a }); }} aria-label={`Modifier ${a.nom}`}><Pencil size={15} /></button><button className="btn-ghost !min-h-[40px] !px-2" onClick={() => remove(i)} aria-label={`Retirer ${a.nom}`}><Trash2 size={15} className="text-red-600" /></button></li>)}</ul>}
        </li>; })}</ul>
      <button className="btn-secondary w-full" onClick={() => { setErr(''); setEdit({ i: -1, a: { nom: '', type: open || 'ramassage', action: '', impact: '', service: VALORISATION } }); }} data-testid="anomalie-new"><Plus size={18} />Ajouter une anomalie</button>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit && edit.i >= 0 ? 'Modifier l’anomalie' : 'Nouvelle anomalie'} footer={<><button className="btn-secondary flex-1" onClick={() => setEdit(null)}>Annuler</button><button className="btn-primary flex-1" onClick={save} data-testid="anomalie-save">Enregistrer</button></>}>
        {edit && <div className="space-y-3">
          <Field label="Anomalie *"><input className="input" value={edit.a.nom} maxLength={200} onChange={(e) => set({ nom: e.target.value })} data-testid="anomalie-nom" /></Field>
          <Field label="Type de problème"><select className="input" value={edit.a.type} onChange={(e) => set({ type: e.target.value })}>{TYPES_PROBLEME.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
          <Field label="Action demandée"><textarea className="input min-h-[70px]" value={edit.a.action} onChange={(e) => set({ action: e.target.value })} data-testid="anomalie-action" /></Field>
          <Field label="Impact attendu"><input className="input" value={edit.a.impact} onChange={(e) => set({ impact: e.target.value })} /></Field>
          <Field label="Service qui agit"><select className="input" value={edit.a.service} onChange={(e) => set({ service: e.target.value })}>{SERVICES.map((s) => <option key={s}>{s}</option>)}</select></Field>
          <ErrBox msg={err} />
        </div>}
      </Modal>
    </div>
  );
}
