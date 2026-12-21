import { useRef } from 'react';
import { Camera, ImageOff } from 'lucide-react';
import { useToast } from './ui';
import { compressImage } from '../lib/image';

/** Prise / remplacement / retrait d'une photo (appareil photo arrière sur téléphone) */
export default function PhotoPicker({ value, onChange, alt, takeLabel = 'Prendre une photo', testid }: {
  value: string | null; onChange: (dataUrl: string | null) => void; alt: string; takeLabel?: string; testid?: string;
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { onChange(await compressImage(f)); } catch { toast("Impossible de lire l'image", 'error'); }
  }

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} data-testid={testid} />
      {value ? (
        <div className="flex items-center gap-3">
          <img src={value} alt={alt} className="w-28 h-28 object-cover rounded-xl border border-slate-200 dark:border-ink-700" />
          <div className="flex flex-col gap-2">
            <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}><Camera size={18} />Remplacer</button>
            <button type="button" className="btn-ghost text-red-600" onClick={() => onChange(null)}><ImageOff size={18} />Retirer</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-secondary w-full" onClick={() => fileRef.current?.click()}><Camera size={20} />{takeLabel}</button>
      )}
    </>
  );
}
