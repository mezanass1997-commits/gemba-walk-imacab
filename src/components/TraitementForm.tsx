import { useState } from 'react';
import { Save } from 'lucide-react';
import { Field, Modal, Segmented, useToast } from './ui';
import { AddPhotos, NewPhotos } from './ConstatPhotos';
import { ErrBox } from './ConstatParts';
import { addReclPhotos, saveTraitement } from '../lib/reclamationRepo';
import { commence, MAX_PHOTOS, SERVICES, STATUTS } from '../lib/reclamations';
import { useSession } from '../lib/session';
import type { Reclamation, StatutRecl } from '../types';
import { today } from '../lib/utils';

/** Partie « traitement » de la fiche, remplie par le service qui agit */
export default function TraitementForm({ r, onClose }: { r: Reclamation; onClose: () => void }) {
  const toast = useToast(), { profile } = useSession();
  const [f, setF] = useState(() => ({ statut: (commence(r) ? r.statut : 'traite') as StatutRecl, actionRealisee: r.actionRealisee, traiteLe: r.traiteLe || today(), traitePar: r.traitePar || (profile?.role === 'dechet' ? `${r.serviceAgit} (${profile.name})` : r.serviceAgit) }));
  const [photos, setPhotos] = useState<string[]>([]);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setErr(''); };
  async function save() {
    if (f.statut === 'traite' && !f.traitePar.trim()) return setErr('Indiquez qui a traité.');
    if (f.statut === 'traite' && (!f.traiteLe || f.traiteLe < r.date || f.traiteLe > today())) return setErr('« Traité le » : entre la date du constat et aujourd’hui.');
    setBusy(true);
    try {
      if (photos.length) await addReclPhotos(r.id, 'photosApres', photos);
      await saveTraitement(r.id, { statut: f.statut, actionRealisee: f.actionRealisee.trim(), traitePar: f.traitePar.trim(), traiteLe: f.traiteLe });
      toast(f.statut === 'traite' ? 'Constat traité' : 'Traitement enregistré'); onClose();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={<>Traitement<div className="text-sm font-medium text-slate-500">{r.ref} · {r.anomalie}</div></>}
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={busy} onClick={save} data-testid="trait-save"><Save size={18} />Enregistrer</button></>}>
      <div className="space-y-4">
        {r.action && <p className="rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2.5 text-sm"><span className="text-slate-500">Action demandée : </span><b>{r.action}</b></p>}
        <div><span className="label">Statut</span><Segmented value={f.statut} onChange={(statut) => set({ statut })} options={STATUTS} testid="trait-statut" /></div>
        <Field label="Action réalisée"><textarea className="input min-h-[80px]" value={f.actionRealisee} maxLength={2000} onChange={(e) => set({ actionRealisee: e.target.value })} placeholder="Ex. Benne vidée et remise à sa place, sol nettoyé." data-testid="trait-action" /></Field>
        <div>
          <span className="label">Photos après traitement {photos.length > 0 && `(${photos.length})`}</span>
          <NewPhotos urls={photos} onChange={setPhotos} testid="trait-new-photos" />
          <AddPhotos left={MAX_PHOTOS - r.photosApres.length - photos.length} max={MAX_PHOTOS} onAdd={(u) => setPhotos((p) => [...p, ...u].slice(0, MAX_PHOTOS - r.photosApres.length))} testid="trait-photo" />
        </div>
        <Field label="Traité par"><input className="input" value={f.traitePar} maxLength={200} list="trait-services" onChange={(e) => set({ traitePar: e.target.value })} data-testid="trait-par" /><datalist id="trait-services">{SERVICES.map((s) => <option key={s} value={s} />)}</datalist></Field>
        {f.statut === 'traite' && <Field label="Traité le"><input type="date" className="input" value={f.traiteLe} min={r.date} max={today()} onChange={(e) => set({ traiteLe: e.target.value })} data-testid="trait-date" /></Field>}
        <ErrBox msg={err} />
      </div>
    </Modal>
  );
}
