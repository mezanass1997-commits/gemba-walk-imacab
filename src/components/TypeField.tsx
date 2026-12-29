import { useEffect, useId, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronDown, Plus, Search } from 'lucide-react';
import { db } from '../db';
import type { Category } from '../types';
import { canonicalType, cleanType, searchTypes, typeOptions } from '../lib/ecartTypes';
import { cx, norm } from '../lib/utils';

/**
 * Écart type : liste déroulante avec recherche. L'agent choisit, ou écrit un nouvel écart s'il n'est pas dans la liste ;
 * il y est ajouté à l'enregistrement. Le texte écrit est gardé même sans appuyer sur « Ajouter ».
 */
export default function TypeField({ category, value, onChange, open, setOpen }: { category: Category | undefined; value: string; onChange: (v: string) => void; open: boolean; setOpen: (o: boolean) => void }) {
  const id = useId();
  const catId = category?.id ?? '';
  const devs = useLiveQuery(() => (catId ? db.deviations.where('categoryId').equals(catId).toArray() : []), [catId]) ?? [];
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setQ(''); }, [open, catId]);
  // Fermeture en touchant ailleurs : au « click », pour que le bouton touché reçoive bien l'appui avant que la page remonte ;
  // posée juste après l'ouverture, sinon l'appui qui ouvre la liste la refermerait.
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const t = setTimeout(() => document.addEventListener('click', out), 0);
    return () => { clearTimeout(t); document.removeEventListener('click', out); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = category ? typeOptions(category, devs) : [];
  const shown = searchTypes(all, q), typed = cleanType(q);
  const isNew = !!typed && !all.some((o) => norm(o.label) === norm(typed));
  const pick = (v: string) => { onChange(canonicalType(all, v)); setOpen(false); };

  return (
    <div ref={box}>
      <span className="label" id={`${id}-l`}>Écart type *</span>
      <button type="button" className="input flex items-center justify-between gap-2 text-left disabled:opacity-60" disabled={!category} onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-l ${id}-v`} data-testid="dev-type">
        <span id={`${id}-v`} className={cx('min-w-0 break-words', !value && 'text-slate-400')}>{value || (category ? 'Choisir dans la liste…' : 'Choisissez d’abord la catégorie')}</span>
        <ChevronDown size={20} className={cx('shrink-0 text-slate-500 transition', open && 'rotate-180')} />
      </button>
      {open && category && (
        <div className="mt-1.5 rounded-xl border-2 border-brand-500 bg-white dark:bg-ink-850 overflow-hidden" data-testid="dev-type-panel">
          <div className="relative border-b border-slate-200 dark:border-ink-700">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="w-full bg-transparent pl-10 pr-3 py-3 text-base outline-none" placeholder="Rechercher, ou écrire un nouvel écart" value={q} maxLength={200} autoComplete="off" aria-label="Rechercher ou écrire un nouvel écart" data-testid="dev-type-search"
              onChange={(e) => { setQ(e.target.value); onChange(cleanType(e.target.value)); }} onKeyDown={(e) => { if (e.key === 'Enter' && typed) { e.preventDefault(); pick(typed); } if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } }} />
          </div>
          <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-ink-800" role="listbox" aria-labelledby={`${id}-l`}>
            {shown.map((o) => { const on = norm(o.label) === norm(value); return (
              <li key={o.label} role="option" aria-selected={on}>
                <button type="button" className={cx('w-full flex items-center gap-2 px-3 py-3 text-left text-[15px]', on ? 'font-bold text-brand-700 dark:text-brand-400' : 'font-medium')} onClick={() => pick(o.label)} data-testid="dev-type-option">
                  <span className="flex-1 min-w-0 break-words">{o.label}</span>{on && <Check size={18} className="shrink-0" />}
                </button>
              </li>
            ); })}
          </ul>
          {isNew && (
            <button type="button" className="w-full flex items-center gap-2 px-3 py-3 text-left font-bold text-brand-700 dark:text-brand-400 bg-brand-50 dark:bg-brand-500/10 border-t border-slate-200 dark:border-ink-700" onClick={() => pick(typed)} data-testid="dev-type-add">
              <Plus size={20} className="shrink-0" /><span className="min-w-0 break-words">Ajouter « {typed} » à la liste</span>
            </button>
          )}
          {!shown.length && !isNew && <p className="px-3 py-3 text-sm text-slate-500">Aucun écart type dans cette catégorie : écrivez le premier.</p>}
          {!typed && shown.length > 0 && <p className="px-3 py-2 text-xs text-slate-500 border-t border-slate-100 dark:border-ink-800">Pas dans la liste ? Écrivez-le en haut, il sera ajouté.</p>}
        </div>
      )}
    </div>
  );
}
