import { useMemo, useState } from 'react';
import { Check, Plus, Save, Trash2, X } from 'lucide-react';
import { Field, Modal, useToast } from './ui';
import { AddPhotos } from './ConstatPhotos';
import { createConstat, updateConstatInfo, type ConstatInfo } from '../lib/constatRepo';
import { MAX_ACTIONS, MAX_PHOTOS, OTHER_TYPE, parseKg, WASTE_TYPES } from '../lib/constats';
import type { AppData } from '../hooks';
import type { Constat } from '../types';
import { cx, nowTime, today, uid } from '../lib/utils';

const PLACE = '__place__';
interface PlanRow { key: string; action: string; responsable: string; delai: string; }
const blank = (): PlanRow => ({ key: uid(), action: '', responsable: '', delai: '' });

/** Nouveau constat d'anomalie, ou modification de ses informations */
export default function ConstatForm({ data, editing, onClose, onSaved }: { data: AppData; editing?: Constat; onClose: () => void; onSaved?: (id: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState(() => ({
    date: editing?.date ?? today(), time: editing?.time ?? nowTime(),
    place: editing ? (editing.machineId ?? PLACE) : '', placeName: editing && !editing.machineId ? editing.machineName : '',
    zoneId: editing ? editing.zoneId ?? '' : data.zones.length === 1 ? data.zones[0].id : '',
    ops: editing ? editing.operatorIds.map((id, i) => ({ id, name: editing.operatorNames[i] ?? '' })) : [] as { id: string; name: string }[],
    article: editing?.article ?? '', lot: editing?.lot ?? '', contenaire: editing?.contenaire ?? '',
    quantite: editing?.quantite != null ? String(editing.quantite).replace('.', ',') : '',
    types: editing?.types ?? [] as string[], typeAutre: editing?.typeAutre ?? '',
    description: editing?.description ?? ''
  }));
  const [photos, setPhotos] = useState<string[]>([]);
  // Plan d'action : autant de lignes que nécessaire, une ligne vide est ignorée
  const [plan, setPlan] = useState<PlanRow[]>(() => [blank()]);
  const setRow = (key: string, p: Partial<PlanRow>) => { setPlan((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x))); setErr(''); };
  const filled = plan.filter((a) => a.action.trim() || a.responsable.trim() || a.delai);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErr(''); };

  // un constat reste dans sa zone : en modification, seulement les machines de cette zone
  const machines = data.machines.filter((m) => (m.active || m.id === editing?.machineId) && (!editing || (m.zoneId ?? '') === (editing.zoneId ?? '')));
  // machine inchangée : le constat garde son nom et sa zone d'origine, même si la machine a changé de zone depuis
  const kept = !!editing?.machineId && f.place === editing.machineId;
  const m = data.machines.find((x) => x.id === f.place);
  const zoneId = f.place === PLACE ? f.zoneId || null : m && !kept ? m.zoneId : editing?.zoneId ?? null;
  const groups = useMemo(() => [...data.zones.map((z) => ({ id: z.id as string | null, name: z.name })), { id: null, name: 'Sans zone' }]
    .map((z) => ({ ...z, list: machines.filter((x) => (x.zoneId ?? null) === z.id) })).filter((z) => z.list.length), [data.zones, machines]);
  const onMachine = data.operators.filter((o) => o.active && m && o.machineIds.includes(m.id));
  const extra = f.ops.filter((o) => !onMachine.some((x) => x.id === o.id));
  const others = data.operators.filter((o) => o.active && !onMachine.includes(o) && !f.ops.some((x) => x.id === o.id));
  const toggleOp = (o: { id: string; name: string }) => set({ ops: f.ops.some((x) => x.id === o.id) ? f.ops.filter((x) => x.id !== o.id) : [...f.ops, { id: o.id, name: o.name }] });
  const toggleType = (t: string) => set({ types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t] });

  async function save() {
    const q = parseKg(f.quantite);
    if (!f.date) return setErr('Indiquez la date du constat.');
    if (!f.place) return setErr('Choisissez la machine ou l’emplacement.');
    if (f.place === PLACE && !f.placeName.trim()) return setErr('Écrivez l’emplacement.');
    if (f.place === PLACE && !f.zoneId && !editing && data.zones.length) return setErr('Choisissez la zone de l’emplacement.');
    if (Number.isNaN(q)) return setErr('Quantité : écrivez un nombre en kg (ex. 12,5).');
    if (!f.types.length) return setErr('Choisissez au moins un type de déchet.');
    if (!f.description.trim() && !photos.length && !editing?.photoIds.length) return setErr('Décrivez le déchet, ou ajoutez au moins une photo.');
    const missing = plan.findIndex((a) => !a.action.trim() && (a.responsable.trim() || a.delai));
    if (!editing && missing >= 0) return setErr(`Plan d’action : écrivez l’action ${missing + 1}, ou retirez-la.`);
    setBusy(true);
    try {
      const info: ConstatInfo = {
        date: f.date, time: f.time, machineId: f.place === PLACE ? null : f.place,
        machineCode: f.place === PLACE ? '' : kept ? editing!.machineCode : m?.code ?? '', machineName: f.place === PLACE ? f.placeName.trim() : kept ? editing!.machineName : m?.name ?? '',
        zoneId, zoneName: data.zones.find((z) => z.id === zoneId)?.name ?? editing?.zoneName ?? '',
        operatorIds: f.ops.map((o) => o.id), operatorNames: f.ops.map((o) => o.name),
        article: f.article.trim(), lot: f.lot.trim(), contenaire: f.contenaire.trim(), quantite: q,
        types: f.types, typeAutre: f.types.includes(OTHER_TYPE) ? f.typeAutre.trim() : '', posNum: editing?.posNum ?? ['', '', ''], posSpec: editing?.posSpec ?? ['', '', ''], description: f.description.trim()
      };
      if (editing) { await updateConstatInfo(editing.id, info); toast('Constat modifié'); onSaved?.(editing.id); }
      else { const id = await createConstat(info, photos, filled.map((a) => ({ action: a.action.trim(), responsable: a.responsable.trim(), delai: a.delai }))); toast('Constat enregistré'); onSaved?.(id); }
      onClose();
    } catch (e) { setErr((e as Error).message || 'Erreur lors de l’enregistrement'); setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={editing ? <>Modifier le constat<div className="text-xs font-mono font-medium text-slate-500">{editing.ref}</div></> : 'Nouveau constat d’anomalie'}
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={busy} onClick={save} data-testid="constat-save"><Save size={18} />Enregistrer</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date *"><input type="date" className="input" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="Heure"><input type="time" className="input" value={f.time} onChange={(e) => set({ time: e.target.value })} /></Field>
        </div>
        <Field label="Machine / Emplacement *">
          <select className="input" value={f.place} onChange={(e) => set({ place: e.target.value })} data-testid="constat-machine">
            <option value="">— Choisir —</option>
            {groups.map((g) => <optgroup key={g.id ?? 'none'} label={g.name}>{g.list.map((x) => <option key={x.id} value={x.id}>{x.code ? `${x.code} – ` : ''}{x.name}</option>)}</optgroup>)}
            {editing?.machineId && !machines.some((x) => x.id === editing.machineId) && <option value={editing.machineId}>{editing.machineName}{m ? ' (zone d’origine)' : ' (supprimée)'}</option>}
            <option value={PLACE}>Autre emplacement…</option>
          </select>
        </Field>
        {f.place === PLACE && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Emplacement *"><input className="input" value={f.placeName} onChange={(e) => set({ placeName: e.target.value })} placeholder="Ex. Zone déchets" data-testid="constat-place" /></Field>
            <Field label="Zone *"><select className="input" value={f.zoneId} disabled={!!editing} onChange={(e) => set({ zoneId: e.target.value })} data-testid="constat-zone"><option value="">— Choisir —</option>{data.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
          </div>
        )}
        {f.place && (
          <div>
            <span className="label">Opérateur(s)</span>
            <div className="flex flex-wrap gap-1.5 mb-2" data-testid="constat-operators">
              {onMachine.map((o) => { const on = f.ops.some((x) => x.id === o.id); return <button type="button" key={o.id} aria-pressed={on} className={cx(on ? 'chip-on' : 'chip-off', '!min-h-[38px] !px-3')} onClick={() => toggleOp(o)}>{on && <Check size={15} />}{o.name}</button>; })}
              {extra.map((o) => <button type="button" key={o.id} className="chip-on !min-h-[38px] !px-3" onClick={() => toggleOp(o)} aria-label={`Retirer ${o.name}`}>{o.name}<X size={15} /></button>)}
            </div>
            <select className="input !py-2.5" value="" onChange={(e) => { const o = data.operators.find((x) => x.id === e.target.value); if (o) toggleOp(o); }} aria-label="Autre opérateur">
              <option value="">+ Autre opérateur…</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name}{o.matricule ? ` (${o.matricule})` : ''}</option>)}
            </select>
          </div>
        )}
        <div>
          <span className="label">Type de déchet *</span>
          <div className="flex flex-wrap gap-1.5" data-testid="constat-types">{[...WASTE_TYPES, OTHER_TYPE].map((t) => <button type="button" key={t} aria-pressed={f.types.includes(t)} className={cx(f.types.includes(t) ? 'chip-on' : 'chip-off', '!min-h-[40px]')} onClick={() => toggleType(t)}>{t}</button>)}</div>
          {f.types.includes(OTHER_TYPE) && <input className="input mt-2" value={f.typeAutre} onChange={(e) => set({ typeAutre: e.target.value })} placeholder="Précisez le type" aria-label="Autre type de déchet" />}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantité (kg)"><input className="input" inputMode="decimal" value={f.quantite} onChange={(e) => set({ quantite: e.target.value })} placeholder="Ex. 12,5" data-testid="constat-qte" /></Field>
          <Field label="N° contenaire"><input className="input" value={f.contenaire} onChange={(e) => set({ contenaire: e.target.value })} /></Field>
          <Field label="Article / Spécification"><input className="input" value={f.article} onChange={(e) => set({ article: e.target.value })} data-testid="constat-article" /></Field>
          <Field label="N° OF / lot"><input className="input" value={f.lot} onChange={(e) => set({ lot: e.target.value })} data-testid="constat-lot" /></Field>
        </div>
        <Field label="Description du déchet"><textarea className="input min-h-[90px]" value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Ce qui a été constaté…" data-testid="constat-desc" /></Field>

        {!editing && (
          <div>
            <span className="label">Photos de l’anomalie {photos.length > 0 && `(${photos.length})`}</span>
            {photos.length > 0 && <div className="grid grid-cols-4 gap-2 mb-2" data-testid="constat-new-photos">{photos.map((u, i) => (
              <div key={i} className="relative aspect-square"><img src={u} alt={`Nouvelle photo ${i + 1}`} className="w-full h-full object-cover rounded-xl border border-slate-200 dark:border-ink-700" />
                <button type="button" className="absolute top-1 right-1 rounded-full bg-slate-950/70 text-white p-1.5" onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label={`Retirer la photo ${i + 1}`}><X size={14} /></button></div>
            ))}</div>}
            <AddPhotos left={MAX_PHOTOS - photos.length} onAdd={(u) => { setPhotos((p) => [...p, ...u].slice(0, MAX_PHOTOS)); setErr(''); }} testid="constat-new-photo" />
          </div>
        )}

        {!editing && (
          <div data-testid="plan-action">
            <span className="label">Plan d’action {filled.length > 0 && `(${filled.length})`}</span>
            <div className="space-y-2.5">
              {plan.map((a, i) => (
                <div key={a.key} className="rounded-xl border border-slate-200 dark:border-ink-700 p-3 space-y-2" data-testid="plan-row">
                  <div className="flex items-center justify-between min-h-[32px]"><span className="text-sm font-bold">Action {i + 1}</span>
                    {plan.length > 1 && <button type="button" className="btn-ghost !min-h-[36px] !px-2 text-red-600" onClick={() => { setPlan((l) => l.filter((x) => x.key !== a.key)); setErr(''); }} aria-label={`Retirer l’action ${i + 1}`}><Trash2 size={18} /></button>}</div>
                  <input className="input" value={a.action} onChange={(e) => setRow(a.key, { action: e.target.value })} placeholder="Ce qu’il faut faire" aria-label={`Action ${i + 1}`} data-testid="plan-text" />
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Responsable"><input className="input" value={a.responsable} onChange={(e) => setRow(a.key, { responsable: e.target.value })} data-testid="plan-resp" /></Field>
                    <Field label="Délai"><input type="date" className="input" value={a.delai} onChange={(e) => setRow(a.key, { delai: e.target.value })} data-testid="plan-delai" /></Field>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="btn-secondary w-full mt-2.5" disabled={plan.length >= MAX_ACTIONS} onClick={() => setPlan((l) => [...l, blank()])} data-testid="plan-add"><Plus size={18} />Ajouter une action</button>
          </div>
        )}
        {err && <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2.5 text-sm font-semibold" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}
