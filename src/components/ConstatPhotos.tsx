import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, ImageOff, Images, Loader2, Trash2, X } from 'lucide-react';
import { Modal, useConfirm, useToast } from './ui';
import { compressImage } from '../lib/image';
import { usePhoto } from '../lib/sync';

/** Ajout de photos : appareil photo, ou une ou plusieurs photos de la galerie */
export function AddPhotos({ left, max, onAdd, testid }: { left: number; max: number; onAdd: (urls: string[]) => void | Promise<void>; testid: string }) {
  const toast = useToast();
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]; e.target.value = '';
    if (!files.length) return;
    if (files.length > left) toast(`${max} photos au maximum : ${left} ajoutée(s)`, 'info');
    setBusy(true);
    try {
      const urls: string[] = [];
      for (const f of files.slice(0, left)) { try { urls.push(await compressImage(f)); } catch { toast(`Image illisible : ${f.name}`, 'error'); } }
      if (urls.length) await onAdd(urls);
    } catch (x) { toast((x as Error).message || 'Photo non enregistrée', 'error'); } finally { setBusy(false); }
  }
  if (left <= 0) return <p className="text-xs text-slate-500">{max} photos : maximum atteint.</p>;
  return (
    <div className="grid grid-cols-2 gap-2">
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFiles} data-testid={testid} />
      <input ref={gal} type="file" accept="image/*" multiple className="hidden" onChange={onFiles} data-testid={`${testid}-gallery`} />
      <button type="button" className="btn-secondary !px-2 text-sm" disabled={busy} onClick={() => cam.current?.click()}>{busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} className="shrink-0" />}Prendre une photo</button>
      <button type="button" className="btn-secondary !px-2 text-sm" disabled={busy} onClick={() => gal.current?.click()}><Images size={18} className="shrink-0" />Galerie</button>
    </div>
  );
}

/** Photos choisies dans un formulaire, pas encore enregistrées */
export const NewPhotos = ({ urls, onChange, testid }: { urls: string[]; onChange: (u: string[]) => void; testid: string }) => (urls.length ? (
  <div className="grid grid-cols-4 gap-2 mb-2" data-testid={testid}>{urls.map((u, i) => (
    <div key={i} className="relative aspect-square"><img src={u} alt={`Nouvelle photo ${i + 1}`} className="w-full h-full object-cover rounded-xl border border-slate-200 dark:border-ink-700" />
      <button type="button" className="absolute top-1 right-1 rounded-full bg-slate-950/70 text-white p-1.5" onClick={() => onChange(urls.filter((_, j) => j !== i))} aria-label={`Retirer la photo ${i + 1}`}><X size={14} /></button></div>
  ))}</div>
) : null);

function Thumb({ id, zoneId, onClick, n }: { id: string; zoneId: string | null; onClick: () => void; n: number }) {
  const url = usePhoto(id, zoneId);
  return (
    <button type="button" onClick={onClick} aria-label={`Photo ${n}`} data-testid="constat-photo" className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-ink-800 border border-slate-200 dark:border-ink-700 grid place-items-center">
      {url ? <img src={url} alt={`Photo ${n}`} className="w-full h-full object-cover" /> : <Loader2 size={20} className="animate-spin text-slate-400" />}
    </button>
  );
}

interface SetProps { ids: string[]; zoneId: string | null; caption: string; onRemove?: (id: string) => Promise<void>; }
function Viewer({ ids, zoneId, caption, onRemove, start, onClose }: SetProps & { start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const confirm = useConfirm(); const toast = useToast();
  const n = ids.length, idx = Math.min(i, n - 1);
  const url = usePhoto(ids[idx], zoneId);
  useEffect(() => { if (!n) onClose(); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return null;
  async function del() {
    if (!(await confirm({ title: 'Supprimer cette photo ?', message: 'Elle sera retirée du constat.', confirmLabel: 'Supprimer', danger: true }))) return;
    try { await onRemove!(ids[idx]); toast('Photo supprimée', 'info'); } catch (e) { toast((e as Error).message, 'error'); }
  }
  return (
    <Modal open wide onClose={onClose} title={<>Photo {idx + 1}/{n}<div className="text-sm font-medium text-slate-500">{caption}</div></>}
      footer={<>
        {onRemove && <button className="btn-secondary !px-3" onClick={del} aria-label="Supprimer la photo" data-testid="photo-delete"><Trash2 size={18} className="text-red-600" /></button>}
        <button className="btn-secondary flex-1" disabled={idx === 0} onClick={() => setI(idx - 1)}><ChevronLeft size={18} />Précédente</button>
        <button className="btn-secondary flex-1" disabled={idx >= n - 1} onClick={() => setI(idx + 1)}>Suivante<ChevronRight size={18} /></button>
      </>}>
      {url ? <img src={url} alt={`Photo ${idx + 1}`} className="w-full max-h-[65dvh] object-contain rounded-xl bg-slate-100 dark:bg-ink-800" />
        : <div className="h-64 grid place-items-center text-slate-500"><Loader2 className="animate-spin" /></div>}
    </Modal>
  );
}

/** Photos enregistrées d'un constat (avant, ou après traitement) */
export function PhotoSet({ title, max, onAdd, testid, ...p }: SetProps & { title: string; max: number; onAdd?: (urls: string[]) => Promise<void>; testid: string }) {
  const [view, setView] = useState<number | null>(null);
  return (
    <div data-testid={testid}>
      <div className="section-title mb-2">{title} ({p.ids.length})</div>
      {p.ids.length > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-2">{p.ids.map((id, i) => <Thumb key={id} id={id} zoneId={p.zoneId} n={i + 1} onClick={() => setView(i)} />)}</div>
      ) : <p className="text-sm text-slate-500 mb-2 flex items-center gap-1.5"><ImageOff size={16} />Aucune photo.</p>}
      {onAdd && <AddPhotos left={max - p.ids.length} max={max} onAdd={onAdd} testid={`${testid}-input`} />}
      {view !== null && <Viewer {...p} start={view} onClose={() => setView(null)} />}
    </div>
  );
}
