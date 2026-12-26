import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, ImageOff, Images, Loader2, Trash2 } from 'lucide-react';
import { Modal, useConfirm, useToast } from './ui';
import { compressImage } from '../lib/image';
import { addConstatPhotos, removeConstatPhoto } from '../lib/constatRepo';
import { MAX_PHOTOS } from '../lib/constats';
import { usePhoto } from '../lib/sync';
import type { Constat } from '../types';

/** Ajout de photos : appareil photo, ou une ou plusieurs photos de la galerie */
export function AddPhotos({ left, onAdd, testid }: { left: number; onAdd: (urls: string[]) => void | Promise<void>; testid: string }) {
  const toast = useToast();
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]; e.target.value = '';
    if (!files.length) return;
    if (files.length > left) toast(`${MAX_PHOTOS} photos au maximum : ${left} ajoutée(s)`, 'info');
    setBusy(true);
    try {
      const urls: string[] = [];
      for (const f of files.slice(0, left)) { try { urls.push(await compressImage(f)); } catch { toast(`Image illisible : ${f.name}`, 'error'); } }
      if (urls.length) await onAdd(urls);
    } catch (x) { toast((x as Error).message || 'Photo non enregistrée', 'error'); } finally { setBusy(false); }
  }
  if (left <= 0) return <p className="text-xs text-slate-500">{MAX_PHOTOS} photos : maximum atteint.</p>;
  return (
    <div className="grid grid-cols-2 gap-2">
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFiles} data-testid={testid} />
      <input ref={gal} type="file" accept="image/*" multiple className="hidden" onChange={onFiles} data-testid={`${testid}-gallery`} />
      <button type="button" className="btn-secondary !px-2 text-sm" disabled={busy} onClick={() => cam.current?.click()}>{busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} className="shrink-0" />}Prendre une photo</button>
      <button type="button" className="btn-secondary !px-2 text-sm" disabled={busy} onClick={() => gal.current?.click()}><Images size={18} className="shrink-0" />Galerie</button>
    </div>
  );
}

function Thumb({ id, zoneId, onClick, n }: { id: string; zoneId: string | null; onClick: () => void; n: number }) {
  const url = usePhoto(id, zoneId);
  return (
    <button type="button" onClick={onClick} aria-label={`Photo ${n}`} data-testid="constat-photo" className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-ink-800 border border-slate-200 dark:border-ink-700 grid place-items-center">
      {url ? <img src={url} alt={`Photo ${n} de l'anomalie`} className="w-full h-full object-cover" /> : <Loader2 size={20} className="animate-spin text-slate-400" />}
    </button>
  );
}

function Viewer({ c, start, canEdit, onClose }: { c: Constat; start: number; canEdit: boolean; onClose: () => void }) {
  const [i, setI] = useState(start);
  const confirm = useConfirm(); const toast = useToast();
  const n = c.photoIds.length;
  const idx = Math.min(i, n - 1);
  const url = usePhoto(c.photoIds[idx], c.zoneId);
  useEffect(() => { if (!n) onClose(); }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return null;
  async function del() {
    if (!(await confirm({ title: 'Supprimer cette photo ?', message: 'Elle sera retirée du constat.', confirmLabel: 'Supprimer', danger: true }))) return;
    try { await removeConstatPhoto(c.id, c.photoIds[idx]); toast('Photo supprimée', 'info'); } catch (e) { toast((e as Error).message, 'error'); }
  }
  return (
    <Modal open wide onClose={onClose} title={<>Photo {idx + 1}/{n}<div className="text-sm font-medium text-slate-500">{c.ref}</div></>}
      footer={<>
        {canEdit && <button className="btn-secondary !px-3" onClick={del} aria-label="Supprimer la photo" data-testid="photo-delete"><Trash2 size={18} className="text-red-600" /></button>}
        <button className="btn-secondary flex-1" disabled={idx === 0} onClick={() => setI(idx - 1)}><ChevronLeft size={18} />Précédente</button>
        <button className="btn-secondary flex-1" disabled={idx >= n - 1} onClick={() => setI(idx + 1)}>Suivante<ChevronRight size={18} /></button>
      </>}>
      {url ? <img src={url} alt={`Photo ${idx + 1} de l'anomalie`} className="w-full max-h-[65dvh] object-contain rounded-xl bg-slate-100 dark:bg-ink-800" />
        : <div className="h-64 grid place-items-center text-slate-500"><Loader2 className="animate-spin" /></div>}
    </Modal>
  );
}

/** Photos de l'anomalie d'un constat */
export function ConstatPhotos({ c, canEdit }: { c: Constat; canEdit: boolean }) {
  const [view, setView] = useState<number | null>(null);
  return (
    <div data-testid="constat-photos">
      <div className="section-title mb-2">Photos de l’anomalie ({c.photoIds.length})</div>
      {c.photoIds.length > 0 ? (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-2">{c.photoIds.map((id, i) => <Thumb key={id} id={id} zoneId={c.zoneId} n={i + 1} onClick={() => setView(i)} />)}</div>
      ) : <p className="text-sm text-slate-500 mb-2 flex items-center gap-1.5"><ImageOff size={16} />Aucune photo.</p>}
      {canEdit && <AddPhotos left={MAX_PHOTOS - c.photoIds.length} onAdd={(u) => addConstatPhotos(c.id, u)} testid="constat-photo-input" />}
      {view !== null && <Viewer c={c} start={view} canEdit={canEdit} onClose={() => setView(null)} />}
    </div>
  );
}
