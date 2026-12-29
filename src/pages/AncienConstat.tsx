import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, Loader2, Trash2 } from 'lucide-react';
import { useData, useIsAdmin } from '../hooks';
import { Empty, useConfirm, useToast } from '../components/ui';
import { PhotoSet } from '../components/ConstatPhotos';
import { Card, Ligne } from '../components/ConstatParts';
import { db } from '../db';
import { downloadBlob } from '../lib/download';
import { kg, machineOf, typesText } from '../lib/constats';
import type { WasteAction } from '../types';
import { frDate } from '../lib/utils';

/** Ancienne fiche de traitement des déchets (avant la page « réclamations ») : lecture et fiche Word seulement */
export default function AncienConstat() {
  const { id = '' } = useParams(), nav = useNavigate(), data = useData(), admin = useIsAdmin(), confirm = useConfirm(), toast = useToast();
  const [busy, setBusy] = useState(false), back = () => nav('/constats/historique');
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const c = data.constats.find((x) => x.id === id);
  if (!c) return <Empty icon={null} title="Fiche introuvable" action={<button className="btn-primary" onClick={back}>Historique</button>} />;
  async function fiche() {
    setBusy(true);
    try { const { buildFiche } = await import('../lib/fiche'); const f = await buildFiche(c!); toast(`Fiche enregistrée dans ${await downloadBlob(f.blob, f.filename)}`); }
    catch (e) { console.error(e); toast('Impossible de préparer la fiche Word', 'error'); } finally { setBusy(false); }
  }
  async function del() {
    if (!(await confirm({ title: 'Supprimer cette ancienne fiche ?', message: <>La fiche <b>{c!.ref}</b> et ses photos seront supprimées pour tout le monde.</>, confirmLabel: 'Supprimer', danger: true }))) return;
    await db.transaction('rw', db.constats, db.photos, async () => { await db.photos.bulkDelete(c!.photoIds); await db.constats.delete(c!.id); });
    toast('Fiche supprimée', 'info'); back();
  }
  const actions = (l: WasteAction[]) => l.map((a) => <li key={a.id}>{[a.cause, a.action].filter(Boolean).join(' → ')}{a.responsable && ` – ${a.responsable}`}{a.delai && ` (${frDate(a.delai)})`}{a.etat === 'solde' && ' : soldé'}</li>);
  return (
    <div>
      <button className="btn-ghost !px-2 -ml-2 mb-1 text-sm" onClick={back}><ArrowLeft size={18} />Historique des constats</button>
      <section className="card p-4 mb-3">
        <div className="text-xs font-mono font-semibold text-slate-500">{c.ref} · ancienne fiche</div>
        <h1 className="text-xl font-extrabold tracking-tight break-words">{machineOf(c)}</h1>
        <div className="flex gap-2 mt-3"><button className="btn-primary flex-1" onClick={fiche} disabled={busy} data-testid="ancien-word">{busy ? <Loader2 size={18} className="animate-spin" /> : <FileText size={18} />}Fiche Word</button>
          {admin && <button className="btn-secondary !px-3" onClick={del} aria-label="Supprimer la fiche"><Trash2 size={18} className="text-red-600" /></button>}</div>
      </section>
      <Card title="Déchet">
        {c.description && <p className="text-[15px] mb-3 whitespace-pre-wrap break-words">{c.description}</p>}
        <PhotoSet title="Photos" testid="ancien-photos" ids={c.photoIds} zoneId={c.zoneId} caption={c.ref} max={8} />
        <div className="mt-3"><Ligne k="Date" v={frDate(c.date)} /><Ligne k="Zone" v={c.zoneName} /><Ligne k="Quantité" v={c.quantite !== null && kg(c.quantite)} /><Ligne k="Type de déchet" v={typesText(c)} /><Ligne k="Article" v={c.article} /><Ligne k="N° OF / lot" v={c.lot} /><Ligne k="Saisi par" v={c.createdByName} /></div>
      </Card>
      <Card title="Suites données">
        {c.actions.length + c.finales.length > 0 && <ul className="list-disc pl-5 text-sm space-y-1 mb-3">{actions(c.actions)}{actions(c.finales)}</ul>}
        <Ligne k="Décision" v={c.decision.join(', ') || 'Aucune'} /><Ligne k="Responsable Production" v={c.decRespNom} /><Ligne k="Directeur Production" v={c.decDirNom} /><Ligne k="Résultats" v={c.resultats} /><Ligne k="Statut" v={c.status === 'solde' ? `Soldé ${frDate(c.soldeLe)}` : 'En cours'} />
      </Card>
    </div>
  );
}
