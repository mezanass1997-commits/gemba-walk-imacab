import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileDown, Loader2, Pencil, Share2, Trash2 } from 'lucide-react';
import { useData } from '../hooks';
import { Empty, useConfirm, useToast } from '../components/ui';
import ReclamationForm from '../components/ReclamationForm';
import TraitementForm from '../components/TraitementForm';
import { PhotoSet } from '../components/ConstatPhotos';
import { Card, Ligne, RulesNotice, SituationBadge } from '../components/ConstatParts';
import { addReclPhotos, deleteReclamation, removeReclPhoto, saveSigne, type PhotoChamp } from '../lib/reclamationRepo';
import { canEdit, commence, jours, lieuOf, MAX_PHOTOS, PARTIES } from '../lib/reclamations';
import { useSession } from '../lib/session';
import { useSyncState } from '../lib/sync';
import { canShareFiles, downloadBlob, shareBlob } from '../lib/download';
import { frDate } from '../lib/utils';

/** Un constat : réclamation, traitement, fiche à télécharger et à faire signer */
export default function ReclamationDetail() {
  const { id = '' } = useParams(), nav = useNavigate();
  const back = (useLocation().state as { from?: string } | null)?.from ?? '/constats';   // liste d'où l'on vient
  const data = useData(), { profile } = useSession(), sync = useSyncState();
  const confirm = useConfirm(), toast = useToast();
  const [modal, setModal] = useState<'info' | 'traitement' | null>(null);
  const [busy, setBusy] = useState<'' | 'pdf' | 'share'>(''), [signe, setSigne] = useState<boolean | null>(null);   // case cochée, en cours d'enregistrement
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const r = data.reclamations.find((x) => x.id === id);
  if (!r) return sync.loaded || !sync.running
    ? <Empty icon={null} title="Constat introuvable" text="Il a été supprimé, ou il n’est pas dans vos zones." action={<button className="btn-primary" onClick={() => nav(back, { replace: true })}>Retour aux constats</button>} />
    : <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const edit = canEdit(r, profile), p = PARTIES[r.sens], traite = r.statut === 'traite', nj = jours(r);
  const photos = (champ: PhotoChamp, ok: boolean) => ({ ids: r[champ], zoneId: r.zoneId, caption: r.ref, max: MAX_PHOTOS, ...(ok ? { onAdd: (u: string[]) => addReclPhotos(r.id, champ, u), onRemove: (x: string) => removeReclPhoto(r.id, champ, x) } : {}) });

  async function fiche(mode: 'pdf' | 'share') {
    setBusy(mode);
    try {
      const { buildFicheConstat } = await import('../lib/ficheConstat');
      const f = await buildFicheConstat(r!);
      const note = f.manquantes ? ` (${f.manquantes} photo(s) pas encore reçue(s))` : '';
      if (mode === 'share') { if (!(await shareBlob(f.blob, f.filename, `Constat déchet ${r!.ref}`))) toast(`Constat enregistré dans ${await downloadBlob(f.blob, f.filename)}${note}`); }
      else toast(`Constat enregistré dans ${await downloadBlob(f.blob, f.filename)}${note}`, note ? 'info' : 'success');
    } catch (e) { console.error(e); toast('Impossible de préparer le constat', 'error'); } finally { setBusy(''); }
  }
  async function del() {
    if (!(await confirm({ title: 'Supprimer ce constat ?', message: <>Le constat <b>{r!.ref}</b> et ses photos seront supprimés pour les deux services.</>, confirmLabel: 'Supprimer', danger: true }))) return;
    try { await deleteReclamation(r!.id); toast('Constat supprimé', 'info'); nav(back, { replace: true }); } catch (e) { toast((e as Error).message, 'error'); }
  }

  return (
    <div>
      <button className="btn-ghost !px-2 -ml-2 mb-1 text-sm" onClick={() => nav(back)}><ArrowLeft size={18} />{back.endsWith('historique') ? 'Historique des constats' : 'Constat anomalie déchet'}</button>
      <RulesNotice />
      <section className="card p-4 mb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-mono font-semibold text-slate-500" data-testid="recl-ref">{r.ref}</div>
            <h1 className="text-xl font-extrabold tracking-tight break-words text-red-700 dark:text-red-400">{r.anomalie}</h1>
            <div className="text-sm text-slate-500">{p.titre} · {p.detail}</div>
          </div>
          <div className="text-right shrink-0"><SituationBadge r={r} /><div className="text-xs text-slate-500 mt-1">{traite ? `en ${nj} jour(s)` : `depuis ${nj} jour(s)`}</div></div>
        </div>
        <button className="btn-primary w-full mt-3" onClick={() => fiche('pdf')} disabled={!!busy} data-testid="recl-pdf">{busy === 'pdf' ? <Loader2 size={20} className="animate-spin" /> : <FileDown size={20} />}Télécharger le constat (PDF)</button>
        <p className="text-xs text-slate-500 mt-1.5 text-center">2 pages à imprimer : une pour {p.signatures[0]}, une pour {p.signatures[1]}.</p>
        <div className="flex gap-2 mt-3">
          {canShareFiles() && <button className="btn-secondary flex-1 !px-3" onClick={() => fiche('share')} disabled={!!busy}>{busy === 'share' ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />}Partager</button>}
          {edit && <button className="btn-secondary flex-1 !px-3" onClick={() => setModal('info')} data-testid="recl-edit"><Pencil size={18} />Modifier</button>}
          {edit && <button className="btn-secondary !px-3" onClick={del} aria-label="Supprimer le constat" data-testid="recl-delete"><Trash2 size={18} className="text-red-600" /></button>}
        </div>
      </section>

      <Card title="Anomalie constatée">
        {r.description && <p className="text-[15px] mb-3 whitespace-pre-wrap break-words">{r.description}</p>}
        <PhotoSet title="Photos avant" testid="photos-avant" {...photos('photosAvant', edit)} />
        <div className="mt-3"><Ligne k="Zone" v={r.zoneName} /><Ligne k="Machine ou zone" v={lieuOf(r)} /><Ligne k="Nom de la benne" v={r.benne} /><Ligne k="Date" v={frDate(r.date)} /><Ligne k="Signalé par" v={`${r.signalePar}${r.serviceSignale ? ` (${r.serviceSignale})` : ''}`} /></div>
      </Card>
      <Card title="Action demandée">
        {r.action && <p className="text-[15px] mb-2 whitespace-pre-wrap break-words" data-testid="recl-action-view">{r.action}</p>}
        <Ligne k="Impact attendu" v={r.impact} /><Ligne k="Service qui agit" v={<span data-testid="recl-service-view">{r.serviceAgit}</span>} /><Ligne k="À faire avant le" v={frDate(r.delai)} />
      </Card>
      <Card title="Traitement" action={commence(r) && <button className="btn-secondary !min-h-[40px] !px-3 text-sm shrink-0" onClick={() => setModal('traitement')} data-testid="trait-edit"><Pencil size={15} />Modifier</button>}>
        {!commence(r) ? <><p className="text-sm text-slate-500 mb-3">En attente du service <b>{r.serviceAgit}</b>.</p><button className="btn-success w-full" onClick={() => setModal('traitement')} data-testid="trait-open"><CheckCircle2 size={18} />Traiter ce constat</button></> : <div data-testid="trait-view">
          {r.actionRealisee && <p className="text-[15px] mb-3 whitespace-pre-wrap break-words">{r.actionRealisee}</p>}
          <PhotoSet title="Photos après traitement" testid="photos-apres" {...photos('photosApres', true)} />
          <div className="mt-3"><Ligne k="Traité par" v={r.traitePar} /><Ligne k="Traité le" v={r.traiteLe && frDate(r.traiteLe)} /></div>
        </div>}
        <label className="flex items-center gap-3 mt-4 rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-3 text-sm font-semibold"><input type="checkbox" className="w-6 h-6 accent-brand-600" checked={signe ?? r.signe} onChange={(e) => { const v = e.target.checked; setSigne(v); saveSigne(r.id, v).catch((x) => toast((x as Error).message, 'error')).finally(() => setSigne(null)); }} data-testid="recl-signe" />Fiche signée par les deux services, en 2 exemplaires</label>
      </Card>
      {r.updatedByName && <p className="text-xs text-slate-500 text-center mb-4">Dernière modification : {r.updatedByName}, {new Date(r.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</p>}
      {modal === 'info' && <ReclamationForm data={data} sens={r.sens} editing={r} onClose={() => setModal(null)} />}
      {modal === 'traitement' && <TraitementForm r={r} onClose={() => setModal(null)} />}
    </div>
  );
}
