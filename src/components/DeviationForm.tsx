import { useEffect, useState } from 'react';
import { ChevronDown, Save, Plus } from 'lucide-react';
import { Modal, Segmented, useToast, Field } from './ui';
import type { Category, Deviation, DevStatus, Inspection, Severity } from '../types';
import { saveDeviation } from '../lib/repo';
import PhotoPicker from './PhotoPicker';
import TypeField from './TypeField';
import { db } from '../db';
import { canonicalType, typeOptions } from '../lib/ecartTypes';
import { getPhoto } from '../lib/sync';
import { cx, nowTime } from '../lib/utils';
import { STATUSES } from '../lib/defaults';

interface Props {
  open: boolean;
  onClose: () => void;
  inspection: Inspection | null;
  categories: Category[];
  editing?: Deviation | null;
}

export default function DeviationForm({ open, onClose, inspection, categories, editing }: Props) {
  const toast = useToast();
  const active = categories.filter((c) => c.active || c.id === editing?.categoryId);
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<Severity>('50');
  const [status, setStatus] = useState<DevStatus>('en_cours');
  const [correctiveAction, setCorrective] = useState('');
  const [responsible, setResponsible] = useState('');
  const [resolutionDate, setResolutionDate] = useState('');
  const [time, setTime] = useState(nowTime());
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [afterPhoto, setAfterPhoto] = useState<string | null>(null);
  const [afterChanged, setAfterChanged] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [listOpen, setListOpen] = useState(false);

  const reset = (keepCategory = false) => {
    if (!keepCategory) setCategoryId('');
    setTitle(''); setDescription(''); setSeverity('50'); setStatus('en_cours'); setCorrective(''); setResponsible('');
    setResolutionDate(''); setTime(nowTime()); setPhoto(null); setPhotoChanged(false); setAfterPhoto(null); setAfterChanged(false); setMore(false); setErr(''); setListOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setCategoryId(editing.categoryId); setTitle(editing.title); setDescription(editing.description); setSeverity(editing.severity);
      setStatus(editing.status); setCorrective(editing.correctiveAction); setResponsible(editing.responsible); setResolutionDate(editing.resolutionDate);
      setTime(editing.time); setPhotoChanged(false); setAfterChanged(false); setErr(''); setListOpen(false);
      setMore(!!(editing.correctiveAction || editing.responsible || editing.resolutionDate));
      setPhoto(null); setAfterPhoto(null);
      if (editing.photoId) getPhoto(editing.photoId, editing.zoneId).then((p) => setPhoto(p));
      if (editing.afterPhotoId) getPhoto(editing.afterPhotoId, editing.zoneId).then((p) => setAfterPhoto(p));
    } else reset();
  }, [open, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const cat = active.find((c) => c.id === categoryId);
  /** Autre catégorie : l'écart type choisi dans l'ancienne liste est retiré, et la nouvelle liste s'ouvre */
  function chooseCategory(c: Category) {
    setErr('');
    if (c.id === categoryId) return;
    if (!editing) setTitle('');
    setCategoryId(c.id); setListOpen(!editing);
  }

  async function submit(again: boolean) {
    if (!inspection) return;
    if (!categoryId) { setErr('Choisissez une catégorie.'); return; }
    if (!title.trim()) { setErr("Choisissez l'écart type dans la liste, ou écrivez-le."); return; }
    setBusy(true);
    try {
      await saveDeviation(inspection, {
        categoryId, title: cat ? canonicalType(typeOptions(cat, await db.deviations.where('categoryId').equals(categoryId).toArray()), title) : title, description, severity, status, correctiveAction, responsible, resolutionDate, time,
        photoDataUrl: photoChanged ? photo : undefined,
        afterPhotoDataUrl: afterChanged ? afterPhoto : undefined
      }, editing?.id);
      toast(editing ? 'Écart modifié' : 'Écart enregistré');
      if (again && !editing) { reset(true); setListOpen(true); } else onClose();
    } catch (e) { toast((e as Error).message || 'Erreur lors de l’enregistrement', 'error'); }
    finally { setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onClose} title={<>{editing ? 'Modifier l’écart' : 'Nouvel écart'}<div className="text-sm font-medium text-slate-500">{inspection?.machineName}</div></>}
      footer={<>
        {!editing && <button className="btn-secondary flex-1" disabled={busy} onClick={() => submit(true)} data-testid="dev-save-new"><Plus size={18} />Enreg. + nouveau</button>}
        <button className="btn-primary flex-1" disabled={busy} onClick={() => submit(false)} data-testid="dev-save"><Save size={18} />Enregistrer</button>
      </>}>
      <div className="space-y-4">
        <div>
          <span className="label">Catégorie *</span>
          <div className="grid grid-cols-2 gap-2" data-testid="dev-categories">
            {active.map((c) => (
              <button type="button" key={c.id} onClick={() => chooseCategory(c)}
                className={cx('min-h-[52px] rounded-xl border-2 px-3 text-left text-sm font-bold flex items-center gap-2 transition',
                  categoryId === c.id ? 'text-white' : 'border-slate-200 dark:border-ink-700 bg-white dark:bg-ink-850')}
                style={categoryId === c.id ? { background: c.color, borderColor: c.color } : undefined}>
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: categoryId === c.id ? '#fff' : c.color }} />{c.name}
              </button>
            ))}
          </div>
        </div>

        <TypeField category={cat} value={title} onChange={(v) => { setTitle(v); setErr(''); }} open={listOpen} setOpen={setListOpen} />

        <div>
          <span className="label">Sévérité</span>
          <Segmented value={severity} onChange={setSeverity} testid="dev-severity" options={[
            { id: '0', label: '0 %', cls: 'bg-slate-500 text-white shadow' },
            { id: '25', label: '25 %', cls: 'bg-emerald-600 text-white shadow' },
            { id: '50', label: '50 %', cls: 'bg-yellow-500 text-white shadow' },
            { id: '75', label: '75 %', cls: 'bg-orange-500 text-white shadow' },
            { id: '100', label: '100 %', cls: 'bg-red-600 text-white shadow' }
          ]} />
        </div>
        <div>
          <span className="label">Statut</span>
          <Segmented value={status} onChange={setStatus} options={STATUSES} testid="dev-status" />
        </div>

        <Field label="Description (facultatif)">
          <textarea className="input min-h-[84px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Constat, quantité, référence produit…" data-testid="dev-description" />
        </Field>

        <div>
          <span className="label">{status === 'resolu' || afterPhoto ? 'Photo avant (constat de l’écart)' : 'Photo (facultatif)'}</span>
          <PhotoPicker value={photo} onChange={(v) => { setPhoto(v); setPhotoChanged(true); }} alt="Photo de l'écart" testid="dev-photo-input" />
        </div>

        {(status === 'resolu' || afterPhoto) && (
          <div className="rounded-xl border-2 border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/5 p-3" data-testid="dev-after-section">
            <span className="label !text-emerald-700 dark:!text-emerald-300">Photo état après (action soldée)</span>
            <PhotoPicker value={afterPhoto} onChange={(v) => { setAfterPhoto(v); setAfterChanged(true); }} alt="Photo état après" takeLabel="Photo état après" testid="dev-after-photo-input" />
          </div>
        )}

        <button type="button" className="w-full flex items-center justify-between py-2 font-semibold text-brand-600 dark:text-brand-400" onClick={() => setMore((m) => !m)}>
          Action corrective, responsable, heure
          <ChevronDown size={20} className={cx('transition', more && 'rotate-180')} />
        </button>
        {more && (
          <div className="space-y-3">
            <Field label="Action corrective"><textarea className="input min-h-[70px]" value={correctiveAction} onChange={(e) => setCorrective(e.target.value)} data-testid="dev-action" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Responsable"><input className="input" value={responsible} onChange={(e) => setResponsible(e.target.value)} /></Field>
              <Field label="Soldé le"><input type="date" className="input" value={resolutionDate} onChange={(e) => setResolutionDate(e.target.value)} /></Field>
            </div>
            <Field label="Heure du constat"><input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          </div>
        )}
        {err && <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2.5 text-sm font-semibold" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}
