import { useRef } from 'react';
import { Camera, ImageOff, Images } from 'lucide-react';
import { useToast } from './ui';
import { compressImage } from '../lib/image';

/** Photo : prise avec l'appareil photo, ou choisie parmi les photos déjà sur le téléphone (galerie) */
export default function PhotoPicker({ value, onChange, alt, takeLabel = 'Prendre une photo', testid }: {
  value: string | null; onChange: (dataUrl: string | null) => void; alt: string; takeLabel?: string; testid?: string;
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { onChange(await compressImage(f)); } catch { toast("Impossible de lire l'image", 'error'); }
  }

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} data-testid={testid} />
      {/* sans « capture » : le téléphone ouvre la galerie */}
      <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onFile} data-testid={testid && `${testid}-gallery`} />
      {value ? (
        <div className="flex items-center gap-3">
          <img src={value} alt={alt} className="w-28 h-28 object-cover rounded-xl border border-slate-200 dark:border-ink-700" />
          <div className="flex flex-col gap-1.5 flex-1">
            <button type="button" className="btn-secondary !min-h-[42px] text-sm" onClick={() => fileRef.current?.click()}><Camera size={18} />Reprendre</button>
            <button type="button" className="btn-secondary !min-h-[42px] text-sm" onClick={() => galleryRef.current?.click()}><Images size={18} />Galerie</button>
            <button type="button" className="btn-ghost !min-h-[38px] text-sm text-red-600" onClick={() => onChange(null)}><ImageOff size={18} />Retirer</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-secondary !px-2 text-sm" onClick={() => fileRef.current?.click()}><Camera size={20} className="shrink-0" />{takeLabel}</button>
          <button type="button" className="btn-secondary !px-2 text-sm" onClick={() => galleryRef.current?.click()} data-testid={testid && `${testid}-gallery-btn`}><Images size={20} className="shrink-0" />Galerie</button>
        </div>
      )}
    </>
  );
}
