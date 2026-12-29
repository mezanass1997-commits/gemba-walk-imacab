import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useIsAdmin } from '../hooks';
import { useSyncState } from '../lib/sync';
import { situation, type Situation } from '../lib/reclamations';
import type { Reclamation } from '../types';
import { cx } from '../lib/utils';

const LOOK: Record<Situation, string> = {
  'Traité': 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-transparent dark:text-emerald-300 dark:ring-emerald-500/40',
  'En retard': 'bg-red-50 text-red-700 ring-red-200 dark:bg-transparent dark:text-red-300 dark:ring-red-500/40',
  'En cours': 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-transparent dark:text-amber-300 dark:ring-amber-500/40'
};
export const SituationBadge = ({ r }: { r: Reclamation }) => { const s = situation(r); return <span className={cx('rounded-md px-2 py-0.5 text-xs font-bold whitespace-nowrap ring-1', LOOK[s])} data-testid="situation">{s}</span>; };
/** Trait de couleur d'une fiche dans la liste */
export const bordOf = (r: Reclamation) => ({ 'Traité': 'border-l-emerald-500', 'En retard': 'border-l-red-600', 'En cours': 'border-l-amber-500' })[situation(r)];

/** Où copier et publier les règles Firestore */
export const RulesLinks = () => <>Copiez le fichier <a className="underline font-semibold" href="https://raw.githubusercontent.com/mezanass1997-commits/gemba-walk-imacab/main/firestore.rules" target="_blank" rel="noopener noreferrer">firestore.rules</a> dans <a className="underline font-semibold" href="https://console.firebase.google.com/project/gemba-walk-imacab/firestore/rules" target="_blank" rel="noopener noreferrer">Firestore &gt; Règles</a>, puis Publier.</>;

/** Le serveur refuse les constats tant que les nouvelles règles Firestore ne sont pas publiées */
export function RulesNotice() {
  const denied = useSyncState().reclDenied;
  const admin = useIsAdmin();
  if (!denied) return null;
  return (
    <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 p-3 mb-3 text-sm flex gap-2" role="alert" data-testid="constat-rules-notice">
      <ShieldAlert size={20} className="shrink-0 mt-0.5" />
      <div>{admin ? <><b>Dernière étape : publier les nouvelles règles dans Firebase.</b> La page Constat anomalie déchet sera ouverte juste après (moins de 2 minutes). <RulesLinks /></>
        : <><b>La page Constat anomalie déchet n’est pas encore ouverte.</b> L’administrateur doit publier les nouvelles règles dans Firebase.</>}</div>
    </div>
  );
}

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <section className="card p-4 mb-3"><div className="flex items-center justify-between gap-2 mb-3"><h2 className="font-bold">{title}</h2>{action}</div>{children}</section>;
}
export const ErrBox = ({ msg }: { msg: string }) => (msg ? <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2.5 text-sm font-semibold" role="alert">{msg}</div> : null);
/** Ligne « libellé : valeur » ; rien si la valeur est vide */
export const Ligne = ({ k, v }: { k: string; v: ReactNode }) => (v ? <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-ink-800 text-sm last:border-0"><span className="text-slate-500 shrink-0">{k}</span><span className="font-semibold text-right break-words min-w-0">{v}</span></div> : null);
