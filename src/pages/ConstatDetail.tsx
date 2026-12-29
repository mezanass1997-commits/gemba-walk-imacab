import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Gavel, Loader2, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useData } from '../hooks';
import { Empty, useConfirm, useToast } from '../components/ui';
import ConstatForm from '../components/ConstatForm';
import { ConstatPhotos } from '../components/ConstatPhotos';
import { ActionList, Card, DecisionModal, EtatBadge, ResultsModal, RulesNotice, ValidationModal } from '../components/ConstatParts';
import { deleteConstat, reopenConstat } from '../lib/constatRepo';
import { canDecide, canDeleteConstat, canEditConstat, canFollowConstat, kg, machineOf, typesText } from '../lib/constats';
import { lastNames } from './Constats';
import { useSession } from '../lib/session';
import { useSyncState } from '../lib/sync';
import { downloadBlob } from '../lib/download';
import { cx, frDate } from '../lib/utils';

export default function ConstatDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const back = (useLocation().state as { from?: string } | null)?.from ?? '/constats';   // liste d'où l'on vient
  const data = useData();
  const { profile } = useSession();
  const sync = useSyncState();
  const confirm = useConfirm(); const toast = useToast();
  const [modal, setModal] = useState<'info' | 'decision' | 'results' | 'validation' | null>(null);
  const [busy, setBusy] = useState(false);
  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const c = data.constats.find((x) => x.id === id);
  if (!c) return sync.loaded || !sync.running
    ? <Empty icon={null} title="Constat introuvable" text="Il a été supprimé, ou il n’est pas dans vos zones." action={<button className="btn-primary" onClick={() => nav(back, { replace: true })}>Retour aux constats</button>} />
    : <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  const edit = canEditConstat(c, profile), follow = canFollowConstat(c, profile), decide = canDecide(profile);
  const names = lastNames(data.constats);
  const row = (k: string, v: ReactNode) => (v ? <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-ink-800 text-sm last:border-0"><span className="text-slate-500 shrink-0">{k}</span><span className="font-semibold text-right break-words min-w-0">{v}</span></div> : null);
  const signer = (title: string, name: string, date: string) => (
    <div className={cx('rounded-xl p-3 text-sm', name ? 'bg-emerald-50 dark:bg-emerald-500/10' : 'bg-slate-50 dark:bg-ink-800')}>
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{title}</div>
      {name ? <div className="font-bold mt-0.5 break-words">{name}{date && <span className="block text-xs font-medium text-slate-500">le {frDate(date)}</span>}</div> : <div className="text-slate-500 mt-0.5">En attente</div>}
    </div>
  );
  const pos = [...c.posNum, ...c.posSpec].some(Boolean);
  const small = (onClick: () => void, label: string, testid: string) => <button className="btn-secondary !min-h-[40px] !px-3 text-sm shrink-0" onClick={onClick} data-testid={testid}><Pencil size={15} />{label}</button>;

  async function fiche() {
    setBusy(true);
    try {
      const { buildFiche } = await import('../lib/fiche');
      const r = await buildFiche(c!);
      const where = await downloadBlob(r.blob, r.filename);
      toast(`Fiche enregistrée dans ${where}${r.missing ? ` (${r.missing} photo(s) pas encore reçue(s))` : ''}`, r.missing ? 'info' : 'success');
    } catch (e) { console.error(e); toast('Impossible de préparer la fiche Word', 'error'); } finally { setBusy(false); }
  }
  async function del() {
    if (!(await confirm({ title: 'Supprimer ce constat ?', message: <>Le constat <b>{c!.ref}</b>, ses actions et ses photos seront supprimés pour tout le monde.</>, confirmLabel: 'Supprimer', danger: true }))) return;
    try { await deleteConstat(c!.id); toast('Constat supprimé', 'info'); nav(back, { replace: true }); } catch (e) { toast((e as Error).message, 'error'); }
  }
  async function reopen() {
    if (!(await confirm({ title: 'Rouvrir le constat ?', message: 'Il repassera « En cours » et pourra de nouveau être modifié.', confirmLabel: 'Rouvrir' }))) return;
    try { await reopenConstat(c!.id); toast('Constat rouvert', 'info'); } catch (e) { toast((e as Error).message, 'error'); }
  }

  return (
    <div>
      <button className="btn-ghost !px-2 -ml-2 mb-1 text-sm" onClick={() => nav(back)}><ArrowLeft size={18} />{back.endsWith('historique') ? 'Historique des constats' : 'Constat anomalie déchet'}</button>
      <RulesNotice />
      <section className="card p-4 mb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-mono font-semibold text-slate-500" data-testid="constat-ref">{c.ref}</div>
            <h1 className="text-xl font-extrabold tracking-tight break-words">{machineOf(c)}</h1>
            <div className="text-sm text-slate-500">{[c.zoneName, `${frDate(c.date)}${c.time ? ` à ${c.time}` : ''}`].filter(Boolean).join(' · ')}</div>
          </div>
          <div className="text-right shrink-0" data-testid="constat-status"><EtatBadge solde={c.status === 'solde'} />{c.soldeLe && <div className="text-xs text-slate-500 mt-1">le {frDate(c.soldeLe)}</div>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3"><span className="text-2xl font-extrabold tabular-nums text-amber-600">{kg(c.quantite)}</span>{typesText(c) && <span className="rounded-lg bg-slate-100 dark:bg-ink-800 px-2.5 py-1 text-sm font-semibold">{typesText(c)}</span>}</div>
        <div className="flex gap-2 mt-3">
          <button className="btn-primary flex-1 !px-3" onClick={fiche} disabled={busy} data-testid="constat-fiche">{busy ? <Loader2 size={18} className="animate-spin" /> : <FileText size={18} />}Fiche Word</button>
          {edit && <button className="btn-secondary flex-1 !px-3" onClick={() => setModal('info')} data-testid="constat-edit"><Pencil size={18} />Modifier</button>}
          {canDeleteConstat(c, profile) && <button className="btn-secondary !px-3" onClick={del} aria-label="Supprimer le constat" data-testid="constat-delete"><Trash2 size={18} className="text-red-600" /></button>}
        </div>
      </section>

      <Card n={1} title="Description du déchet">
        {c.description && <p className="text-[15px] mb-3 whitespace-pre-wrap break-words">{c.description}</p>}
        <ConstatPhotos c={c} canEdit={follow} />
        <div className="mt-3">
          {row('Article / Spécification', c.article)}{row('N° OF / lot', c.lot)}{row('N° contenaire', c.contenaire)}{row('Saisi par', c.createdByName)}
        </div>
        {pos && (
          <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2 font-semibold">Position</th><th className="py-1 px-2 font-semibold">Avant</th><th className="py-1 px-2 font-semibold">Le déchet</th><th className="py-1 pl-2 font-semibold">Après</th></tr></thead>
            <tbody>{([['N°', c.posNum], ['Spécification', c.posSpec]] as const).map(([k, v]) => <tr key={k} className="border-t border-slate-100 dark:border-ink-800"><td className="py-1.5 pr-2 text-slate-500">{k}</td>{v.map((x, i) => <td key={i} className="py-1.5 px-2 font-semibold break-words">{x || '—'}</td>)}</tr>)}</tbody>
          </table></div>
        )}
      </Card>

      <Card n={2} title="Plan d’action"><ActionList c={c} kind="actions" canEdit={follow} /></Card>

      <Card n={3} title="Décision de la production" action={decide && c.decision.length > 0 && small(() => setModal('decision'), 'Modifier', 'decision-edit')}>
        {c.decision.length > 0 ? (
          <div data-testid="decision-view">
            <div className="flex flex-wrap gap-2 mb-2">{c.decision.map((x) => <span key={x} className="rounded-lg bg-brand-600 text-white px-3 py-1 text-sm font-bold">{x}</span>)}{c.qteTraiter !== null && <span className="rounded-lg bg-slate-100 dark:bg-ink-800 px-3 py-1 text-sm font-bold">{kg(c.qteTraiter)} à traiter</span>}</div>
            {c.decisionNote && <p className="text-sm mb-2 whitespace-pre-wrap break-words">{c.decisionNote}</p>}
          </div>
        ) : <p className="text-sm text-slate-500 mb-3">{decide ? 'Aucune décision enregistrée.' : 'En attente de la décision. Elle est saisie par l’administrateur.'}</p>}
        <div className="grid grid-cols-2 gap-2">{signer('Responsable Production', c.decRespNom, c.decRespDate)}{signer('Directeur Production', c.decDirNom, c.decDirDate)}</div>
        {decide && !c.decision.length && <button className="btn-primary w-full mt-3" onClick={() => setModal('decision')} data-testid="decision-add"><Gavel size={18} />Saisir la décision</button>}
      </Card>

      <Card n={4} title="Résultats et actions finales" action={follow && small(() => setModal('results'), c.resultats || c.objectif ? 'Modifier' : 'Résultats', 'results-edit')}>
        {c.resultats && <p className="text-sm mb-1 whitespace-pre-wrap break-words" data-testid="results-view">{c.resultats}</p>}
        {c.objectif && <p className="text-sm text-slate-500 mb-3 whitespace-pre-wrap break-words">Objectif / Norme : <b>{c.objectif}</b></p>}
        <ActionList c={c} kind="finales" canEdit={follow} />
      </Card>

      <Card n={5} title="Validation">
        <div className="grid grid-cols-2 gap-2">{signer('Responsable Production', c.valRespNom, c.valRespDate)}{signer('Directeur Production', c.valDirNom, c.valDirDate)}</div>
        {decide && (c.status === 'solde'
          ? <div className="grid grid-cols-2 gap-2 mt-3"><button className="btn-secondary" onClick={() => setModal('validation')}><Pencil size={16} />Modifier</button><button className="btn-secondary" onClick={reopen} data-testid="constat-reopen"><RotateCcw size={16} />Rouvrir</button></div>
          : <button className="btn-success w-full mt-3" onClick={() => setModal('validation')} data-testid="validation-open"><CheckCircle2 size={18} />Valider / solder le constat</button>)}
        {!decide && c.status === 'solde' && <p className="text-sm text-slate-500 mt-3">Constat soldé : seul l’administrateur peut le modifier.</p>}
      </Card>
      {c.updatedByName && <p className="text-xs text-slate-500 text-center mb-4">Dernière modification : {c.updatedByName}, {new Date(c.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</p>}

      {modal === 'info' && <ConstatForm data={data} editing={c} onClose={() => setModal(null)} />}
      {modal === 'decision' && <DecisionModal c={c} names={names} onClose={() => setModal(null)} />}
      {modal === 'results' && <ResultsModal c={c} onClose={() => setModal(null)} />}
      {modal === 'validation' && <ValidationModal c={c} names={names} onClose={() => setModal(null)} />}
    </div>
  );
}
