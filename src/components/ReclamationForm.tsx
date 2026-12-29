import { useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { Field, Modal, useToast } from './ui';
import { AddPhotos, NewPhotos } from './ConstatPhotos';
import { ErrBox } from './ConstatParts';
import { useAnomalies, type AppData } from '../hooks';
import { createReclamation, updateReclamation, type ReclInfo } from '../lib/reclamationRepo';
import { AUTRE, MAX_PHOTOS, PARTIES, serviceFor, SERVICES, TYPES_PROBLEME, ZONE_DECHETS } from '../lib/reclamations';
import { useSession } from '../lib/session';
import type { Reclamation, Sens } from '../types';
import { addDays, norm, today } from '../lib/utils';

const LIEU = 'zd:';   // « Zone déchets » d'une zone, dans la liste des machines
/** Partie « réclamation » de la fiche : saisie, ou modification par son auteur */
export default function ReclamationForm({ data, sens, editing, onClose, onSaved }: { data: AppData; sens: Sens; editing?: Reclamation; onClose: () => void; onSaved?: (id: string) => void }) {
  const toast = useToast(), { profile } = useSession(), anomalies = useAnomalies();
  const [f, setF] = useState(() => ({
    date: editing?.date ?? today(), delai: editing?.delai ?? addDays(today(), 1),
    lieu: editing ? editing.machineId ?? LIEU + editing.zoneId : '', benne: editing?.benne ?? '', anomalie: editing?.anomalie ?? '', description: editing?.description ?? '',
    action: editing?.action ?? '', impact: editing?.impact ?? '', serviceAgit: editing?.serviceAgit ?? serviceFor(sens), signalePar: editing?.signalePar ?? profile?.name ?? ''
  }));
  const [photos, setPhotos] = useState<string[]>([]);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErr(''); };

  // un constat reste dans sa zone : en modification, seulement les machines de cette zone
  const zones = data.zones.filter((z) => !editing || z.id === editing.zoneId);
  const garde = !!editing?.machineId && f.lieu === editing.machineId;   // machine inchangée : nom d'origine
  const m = data.machines.find((x) => x.id === f.lieu);
  const zoneId = editing ? editing.zoneId : f.lieu.startsWith(LIEU) ? f.lieu.slice(LIEU.length) : m?.zoneId ?? null;
  // noms de bennes déjà écrits pour cette machine
  const bennes = useMemo(() => [...new Map(data.reclamations.filter((r) => r.benne && (f.lieu.startsWith(LIEU) ? !r.machineId && r.zoneId === zoneId : r.machineId === f.lieu)).map((r) => [norm(r.benne), r.benne])).values()], [data.reclamations, f.lieu, zoneId]);

  /** L'anomalie choisie remplit l'action demandée, l'impact attendu et le service qui agit ; tout reste modifiable */
  function choisir(nom: string) {
    const a = anomalies.find((x) => x.nom === nom);
    set({ anomalie: nom, action: a?.action ?? '', impact: a?.impact ?? '', serviceAgit: serviceFor(sens, a) });
  }
  async function save() {
    if (!f.date || !f.delai) return setErr('Indiquez la date et « À faire avant le ».');
    if (f.delai < f.date) return setErr('« À faire avant le » doit être après la date du constat.');
    if (!f.lieu || (!zoneId && !editing)) return setErr('Choisissez la machine ou la zone déchets.');
    if (!f.anomalie) return setErr('Choisissez l’anomalie.');
    if (f.anomalie === AUTRE && !f.description.trim()) return setErr('Anomalie « Autre » : décrivez ce que vous avez constaté.');
    if (!f.signalePar.trim()) return setErr('Écrivez qui signale.');
    setBusy(true);
    try {
      const libre = f.lieu.startsWith(LIEU), type = anomalies.find((a) => a.nom === f.anomalie)?.type ?? (editing?.anomalie === f.anomalie ? editing.typeProbleme : 'autre');
      const info: ReclInfo = {
        date: f.date, delai: f.delai, zoneId, zoneName: data.zones.find((z) => z.id === zoneId)?.name ?? editing?.zoneName ?? '',
        machineId: libre ? null : f.lieu, machineCode: libre ? '' : garde ? editing!.machineCode : m?.code ?? '', machineName: libre ? ZONE_DECHETS : garde ? editing!.machineName : m?.name ?? '',
        benne: f.benne.trim(), anomalie: f.anomalie, typeProbleme: type, description: f.description.trim(), signalePar: f.signalePar.trim(), serviceAgit: f.serviceAgit, action: f.action.trim(), impact: f.impact.trim()
      };
      const id = editing ? (await updateReclamation(editing.id, info), editing.id) : await createReclamation(sens, info, photos);
      toast(editing ? 'Constat modifié' : 'Constat enregistré'); onSaved?.(id); onClose();
    } catch (e) { setErr((e as Error).message || 'Erreur lors de l’enregistrement'); setBusy(false); }
  }

  return (
    <Modal open onClose={onClose} title={<>{editing ? 'Modifier le constat' : 'Nouveau constat déchet'}<div className="text-sm font-medium text-slate-500">{editing ? editing.ref : PARTIES[sens].detail}</div></>}
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={busy} onClick={save} data-testid="recl-save"><Save size={18} />Enregistrer</button></>}>
      <div className="space-y-4">
        <Field label="Machine ou zone *">
          <select className="input" value={f.lieu} onChange={(e) => set({ lieu: e.target.value })} data-testid="recl-lieu">
            <option value="">— Choisir —</option>
            {zones.map((z) => <optgroup key={z.id} label={z.name}>
              {data.machines.filter((x) => x.zoneId === z.id && (x.active || x.id === editing?.machineId)).map((x) => <option key={x.id} value={x.id}>{x.code ? `${x.code} – ` : ''}{x.name}</option>)}
              <option value={LIEU + z.id}>{ZONE_DECHETS} ({z.name})</option>
            </optgroup>)}
            {garde && !data.machines.some((x) => x.id === editing!.machineId && x.zoneId === editing!.zoneId) && <option value={editing!.machineId!}>{editing!.machineName}</option>}
          </select>
        </Field>
        <Field label="Nom de la benne" hint="Filière, machine et N°, comme écrit sur la benne.">
          <input className="input" value={f.benne} maxLength={120} list="recl-bennes" onChange={(e) => set({ benne: e.target.value })} placeholder="Ex. BT-GAINEUSE 3-N1" data-testid="recl-benne" />
          <datalist id="recl-bennes">{bennes.map((b) => <option key={b} value={b} />)}</datalist>
        </Field>
        <Field label="Anomalie *">
          <select className="input" value={f.anomalie} onChange={(e) => choisir(e.target.value)} data-testid="recl-anomalie">
            <option value="">— Choisir —</option>
            {TYPES_PROBLEME.map((t) => { const l = anomalies.filter((a) => a.type === t.id); return l.length > 0 && <optgroup key={t.id} label={t.label}>{l.map((a) => <option key={a.nom} value={a.nom}>{a.nom}</option>)}</optgroup>; })}
            <option value={AUTRE}>Autre (à décrire)</option>
            {editing && editing.anomalie !== AUTRE && !anomalies.some((a) => a.nom === editing.anomalie) && <option value={editing.anomalie}>{editing.anomalie}</option>}
          </select>
        </Field>
        <Field label={f.anomalie === AUTRE ? 'Description *' : 'Description'}><textarea className="input min-h-[80px]" value={f.description} maxLength={2000} onChange={(e) => set({ description: e.target.value })} placeholder="Ce qui a été constaté…" data-testid="recl-desc" /></Field>
        {!editing && (
          <div>
            <span className="label">Photos avant {photos.length > 0 && `(${photos.length})`}</span>
            <NewPhotos urls={photos} onChange={setPhotos} testid="recl-new-photos" />
            <AddPhotos left={MAX_PHOTOS - photos.length} max={MAX_PHOTOS} onAdd={(u) => setPhotos((p) => [...p, ...u].slice(0, MAX_PHOTOS))} testid="recl-new-photo" />
          </div>
        )}
        <Field label="Action demandée" hint={f.impact ? `Impact attendu : ${f.impact}` : undefined}><textarea className="input min-h-[70px]" value={f.action} maxLength={2000} onChange={(e) => set({ action: e.target.value })} placeholder="Se remplit avec l’anomalie" data-testid="recl-action" /></Field>
        <Field label="Service qui agit *"><select className="input" value={f.serviceAgit} onChange={(e) => set({ serviceAgit: e.target.value })} data-testid="recl-service">{SERVICES.map((s) => <option key={s}>{s}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date *"><input type="date" className="input" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} data-testid="recl-date" /></Field>
          <Field label="À faire avant le *"><input type="date" className="input" value={f.delai} min={f.date} onChange={(e) => set({ delai: e.target.value })} data-testid="recl-delai" /></Field>
        </div>
        <Field label={`Signalé par * (${PARTIES[sens].signale})`}><input className="input" value={f.signalePar} maxLength={120} onChange={(e) => set({ signalePar: e.target.value })} data-testid="recl-signale" /></Field>
        <ErrBox msg={err} />
      </div>
    </Modal>
  );
}
