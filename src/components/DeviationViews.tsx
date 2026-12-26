import { useEffect, useState } from 'react';
import { Pencil, Trash2, Clock, Factory, User, CheckCircle2, Camera } from 'lucide-react';
import { Field, Modal, SevBadge, StatusBadge, useConfirm, useToast } from './ui';
import type { Category, Deviation, Inspection } from '../types';
import { db } from '../db';
import { deleteDeviation, resolveDeviation } from '../lib/repo';
import { getPhoto, usePhoto } from '../lib/sync';
import { canEditRecord } from '../lib/session';
import { enteredOn, isHebdo, weekLabel, weekShort } from '../lib/hebdo';
import { frDate } from '../lib/utils';
import DeviationForm from './DeviationForm';
import PhotoPicker from './PhotoPicker';

export function DeviationCard({ d, color, onOpen, compact }: { d: Deviation; color?: string; onOpen: () => void; compact?: boolean }) {
  return (
    <button onClick={onOpen} className="card w-full text-left p-3.5 flex gap-3 active:scale-[.995] transition" data-testid="deviation-card">
      <span className="w-1.5 rounded-full self-stretch shrink-0" style={{ background: color ?? '#94a3b8' }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="font-bold leading-snug">{d.title}</div>
          <SevBadge s={d.severity} />
        </div>
        <div className="text-xs font-semibold mt-0.5" style={{ color }}>{d.categoryName}</div>
        {d.description && <div className="text-sm text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">{d.description}</div>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-slate-500 dark:text-slate-400">
          {!compact && <span className="flex items-center gap-1"><Factory size={13} />{d.machineName}</span>}
          {!compact && d.operatorName && <span className="flex items-center gap-1"><User size={13} />{d.operatorName}</span>}
          <span className="flex items-center gap-1"><Clock size={13} />{isHebdo(d) ? `${weekShort(d.date)} · saisi le ${frDate(enteredOn(d))}` : `${frDate(d.date)} ${d.time} · ${d.shiftName}`}</span>
          <span className="ml-auto"><StatusBadge s={d.status} /></span>
        </div>
      </div>
    </button>
  );
}

/** Retrouve l'inspection d'un écart (ou en reconstitue l'en-tête si elle a disparu) */
export async function inspectionFor(d: Deviation): Promise<Inspection> {
  const i = await db.inspections.get(d.inspectionId);
  if (i) return i;
  return { id: d.inspectionId, ref: '', roundId: '', date: d.date, shiftId: d.shiftId, shiftName: d.shiftName, machineId: d.machineId, machineCode: d.machineCode,
    machineName: d.machineName, zoneId: d.zoneId, zoneName: d.zoneName, operatorId: d.operatorId, operatorName: d.operatorName, operatorMatricule: '', operatorIds: d.operatorIds, operatorNames: d.operatorNames,
    status: 'ecarts', createdAt: d.createdAt, updatedAt: d.updatedAt };
}

export function DeviationDetail({ d, categories, onClose }: { d: Deviation | null; categories: Category[]; onClose: () => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  const photo = usePhoto(d?.photoId, d?.zoneId);
  const afterPhoto = usePhoto(d?.afterPhotoId, d?.zoneId);
  const [edit, setEdit] = useState<{ insp: Inspection; dev: Deviation } | null>(null);
  const [solder, setSolder] = useState(false);
  useEffect(() => { if (!d) setSolder(false); }, [d]);
  if (!d && !edit) return null;
  const cat = categories.find((c) => c.id === d?.categoryId);
  const row = (k: string, v: React.ReactNode) => v ? <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-ink-800 text-sm"><span className="text-slate-500">{k}</span><span className="font-semibold text-right">{v}</span></div> : null;

  async function remove() {
    if (!d) return;
    if (await confirm({ title: 'Supprimer cet écart ?', message: <>L'écart <b>{d.title}</b> ({d.machineName}) sera définitivement supprimé.</>, confirmLabel: 'Supprimer', danger: true })) {
      await deleteDeviation(d.id); toast('Écart supprimé'); onClose();
    }
  }

  return (
    <>
      <Modal open={!!d && !edit && !solder} onClose={onClose} title={<>{d?.title}<div className="text-xs font-mono font-medium text-slate-500">{d?.ref}</div></>}
        footer={<>
          {d && canEditRecord(d) && <button className="btn-secondary !px-3" onClick={remove} aria-label="Supprimer" data-testid="dev-delete"><Trash2 size={18} className="text-red-600" /></button>}
          {d?.status !== 'resolu' && <button className="btn-success flex-1" onClick={() => setSolder(true)} data-testid="dev-resolve"><CheckCircle2 size={18} />Solder</button>}
          {d && canEditRecord(d) && <button className="btn-primary flex-1" onClick={async () => d && setEdit({ insp: await inspectionFor(d), dev: d })} data-testid="dev-edit"><Pencil size={18} />Modifier</button>}
        </>}>
        {d && <div>
          <div className="flex gap-2 mb-3"><span className="rounded-md px-2 py-0.5 text-xs font-bold text-white" style={{ background: cat?.color ?? '#64748b' }}>{d.categoryName}</span><SevBadge s={d.severity} /><StatusBadge s={d.status} /></div>
          {d.description && <p className="text-[15px] mb-3 whitespace-pre-wrap">{d.description}</p>}
          {afterPhoto ? (
            <div className="grid grid-cols-2 gap-2 mb-3" data-testid="dev-before-after">
              <figure>
                <figcaption className="text-xs font-bold uppercase text-red-600 mb-1">Avant</figcaption>
                {photo ? <img src={photo} alt="Photo de l'écart" className="w-full h-44 object-contain rounded-xl bg-slate-100 dark:bg-ink-800" />
                  : <div className="h-44 rounded-xl bg-slate-100 dark:bg-ink-800 grid place-items-center text-xs text-slate-500">Pas de photo</div>}
              </figure>
              <figure>
                <figcaption className="text-xs font-bold uppercase text-emerald-600 mb-1">Après</figcaption>
                <img src={afterPhoto} alt="Photo état après" className="w-full h-44 object-contain rounded-xl bg-slate-100 dark:bg-ink-800" />
              </figure>
            </div>
          ) : photo && <img src={photo} alt="Photo de l'écart" className="w-full max-h-72 object-contain rounded-xl bg-slate-100 dark:bg-ink-800 mb-3" />}
          {d.status === 'resolu' && !d.afterPhotoId && (
            <button className="btn-secondary w-full mb-3 !border-emerald-300 !text-emerald-700 dark:!text-emerald-300" onClick={() => setSolder(true)} data-testid="dev-add-after">
              <Camera size={18} />Ajouter la photo état après
            </button>
          )}
          {isHebdo(d) ? <>{row('Tour hebdomadaire', weekLabel(d.date))}{row('Saisi le', `${frDate(enteredOn(d))} à ${d.time}`)}</> : <>{row('Date', `${frDate(d.date)} à ${d.time}`)}{row('Poste', d.shiftName)}</>}
          {row('Machine', d.machineCode ? `${d.machineCode} – ${d.machineName}` : d.machineName)}
          {row('Zone', d.zoneName)}
          {row((d.operatorIds?.length ?? 0) > 1 ? 'Opérateurs' : 'Opérateur', d.operatorName || '—')}
          {row('Action corrective', d.correctiveAction)}
          {row('Responsable', d.responsible)}
          {row('Soldé le', frDate(d.resolutionDate))}
          {row('Saisi par', d.createdByName)}
          {d.updatedByName && d.updatedBy !== d.createdBy && row('Dernière modification', d.updatedByName)}
        </div>}
      </Modal>
      {d && <SolderModal open={solder} d={d} onCancel={() => setSolder(false)} onDone={() => { setSolder(false); onClose(); }} />}
      <DeviationForm open={!!edit} inspection={edit?.insp ?? null} editing={edit?.dev} categories={categories} onClose={() => { setEdit(null); onClose(); }} />
    </>
  );
}

/** Solder un écart : photo « état après » + action corrective, puis statut Soldé */
function SolderModal({ open, d, onCancel, onDone }: { open: boolean; d: Deviation; onCancel: () => void; onDone: () => void }) {
  const toast = useToast();
  const [after, setAfter] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [action, setAction] = useState('');
  const [busy, setBusy] = useState(false);
  const already = d.status === 'resolu';
  useEffect(() => {
    if (!open) return;
    setAfter(null); setChanged(false); setAction(d.correctiveAction); setBusy(false);
    if (d.afterPhotoId) getPhoto(d.afterPhotoId, d.zoneId).then((p) => setAfter(p));
  }, [open, d.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm() {
    setBusy(true);
    try {
      await resolveDeviation(d.id, { correctiveAction: action, afterPhotoDataUrl: changed ? after : undefined });
      toast(already ? 'Photo état après enregistrée' : after ? 'Écart soldé avec photo état après' : 'Écart soldé');
      onDone();
    } catch (e) { toast((e as Error).message || 'Erreur lors de l’enregistrement', 'error'); setBusy(false); }
  }

  return (
    <Modal open={open} onClose={onCancel} title={<>{already ? 'Photo état après' : 'Solder l’écart'}<div className="text-sm font-medium text-slate-500">{d.title} · {d.machineName}</div></>}
      footer={<>
        <button className="btn-secondary flex-1" disabled={busy} onClick={onCancel}>Annuler</button>
        <button className="btn-success flex-1" disabled={busy} onClick={confirm} data-testid="resolve-confirm"><CheckCircle2 size={18} />{already ? 'Enregistrer' : 'Valider : Soldé'}</button>
      </>}>
      <div className="space-y-4">
        <div>
          <span className="label">Photo état après (facultatif)</span>
          <p className="text-sm text-slate-500 mb-2">Photographiez le poste une fois l’action réalisée : elle apparaîtra à côté de la photo de l’écart et dans le rapport Excel.</p>
          <PhotoPicker value={after} onChange={(v) => { setAfter(v); setChanged(true); }} alt="Photo état après" takeLabel="Prendre la photo état après" testid="resolve-photo-input" />
        </div>
        <Field label="Action corrective réalisée"><textarea className="input min-h-[70px]" value={action} onChange={(e) => setAction(e.target.value)} placeholder="Ex. Zone rangée, câble évacué…" data-testid="resolve-action" /></Field>
      </div>
    </Modal>
  );
}
