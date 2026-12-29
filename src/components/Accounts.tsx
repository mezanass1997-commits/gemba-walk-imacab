import { useEffect, useState } from 'react';
import { KeyRound, Loader2, LogOut, Pencil, Plus, ShieldCheck, UserRound } from 'lucide-react';
import { Field, Modal, Segmented, useConfirm, useToast } from './ui';
import { changeMyPassword, checkResetReady, createAccount, logout, resetPassword, RulesOutdatedError, SignupClosedError, updateAccount, watchAccounts } from '../lib/auth';
import { RulesLinks } from './ConstatParts';
import { authErrorMessage, checkIdentifiant, checkPassword } from '../lib/firebase';
import { useSession } from '../lib/session';
import { useSyncState } from '../lib/sync';
import type { Machine, Profile, Role, Zone } from '../types';
import { saveZone } from '../lib/repo';
import { cx, norm } from '../lib/utils';

const ErrorBox = ({ msg }: { msg: string }) => msg ? <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2.5 text-sm font-semibold whitespace-pre-line" role="alert">{msg}</div> : null;
export const roleLabel = (r: Role) => (r === 'admin' ? 'Administrateur' : r === 'dechet' ? 'Service déchet' : 'Agent 5S');

/** Mon compte : nom, zones, mot de passe, déconnexion */
export function MyAccount({ zones }: { zones: Zone[] }) {
  const { profile } = useSession();
  const sync = useSyncState();
  const confirm = useConfirm();
  const [pwOpen, setPwOpen] = useState(false);
  if (!profile) return null;
  const zoneNames = profile.role !== 'agent' ? 'Toutes les zones' : profile.zones.map((z) => zones.find((x) => x.id === z)?.name ?? '?').join(', ') || 'Aucune zone';
  async function doLogout() {
    if (sync.pending > 0 && !(await confirm({ title: 'Modifications pas encore envoyées', danger: true, confirmLabel: 'Se déconnecter quand même',
      message: <>{sync.pending} modification(s) attendent le réseau. Si vous vous déconnectez maintenant, elles partiront seulement à votre prochaine connexion sur cet appareil.</> }))) return;
    await logout();
  }
  return (
    <div data-testid="my-account">
      <div className="flex items-center gap-3 mb-3">
        <span className="w-11 h-11 rounded-full bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300 grid place-items-center"><UserRound size={22} /></span>
        <div className="min-w-0">
          <div className="font-bold truncate">{profile.name}</div>
          <div className="text-sm text-slate-500">{profile.identifiant} · {roleLabel(profile.role)}</div>
        </div>
      </div>
      <div className="text-sm mb-3"><span className="text-slate-500">Zones : </span><b data-testid="my-zones">{zoneNames}</b></div>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-secondary" onClick={() => setPwOpen(true)}><KeyRound size={18} />Mot de passe</button>
        <button className="btn-secondary text-red-600" onClick={doLogout} data-testid="logout"><LogOut size={18} />Déconnexion</button>
      </div>
      <PasswordModal open={pwOpen} onClose={() => setPwOpen(false)} profile={profile} />
    </div>
  );
}

function PasswordModal({ open, onClose, profile }: { open: boolean; onClose: () => void; profile: Profile }) {
  const toast = useToast();
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setCur(''); setPw(''); setPw2(''); setErr(''); setBusy(false); } }, [open]);
  async function save() {
    const e = checkPassword(pw, profile.identifiant, profile.name);
    if (e) { setErr(e); return; }
    if (pw !== pw2) { setErr('Les deux mots de passe sont différents.'); return; }
    setBusy(true); setErr('');
    try { await changeMyPassword(cur, pw); toast('Mot de passe modifié'); onClose(); } catch (ex) { setErr(authErrorMessage(ex)); setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Changer le mot de passe"
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={busy} onClick={save}>{busy && <Loader2 className="animate-spin" />}Enregistrer</button></>}>
      <div className="space-y-3">
        <Field label="Mot de passe actuel"><input type="password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="Nouveau mot de passe" hint="8 caractères minimum, lettres et chiffres"><input type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Confirmer"><input type="password" className="input" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></Field>
        <ErrorBox msg={err} />
      </div>
    </Modal>
  );
}

/** Comptes des agents 5S (administrateur) */
export function AccountsAdmin({ zones, machines }: { zones: Zone[]; machines: Machine[] }) {
  const { profile } = useSession();
  const [list, setList] = useState<Profile[] | null>(null);
  const [edit, setEdit] = useState<Profile | 'new' | null>(null);
  const [reset, setReset] = useState<Profile | null>(null);
  useEffect(() => watchAccounts(setList), []);
  const zoneNames = (ids: string[]) => ids.map((z) => zones.find((x) => x.id === z)?.name).filter(Boolean).join(', ');
  return (
    <div data-testid="accounts">
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">Chaque agent se connecte avec son identifiant et son mot de passe et ne voit que les machines de <b>ses zones</b>. Il modifie ou supprime seulement les écarts qu’il a saisis ; il peut solder tout écart de ses zones.</p>
      {!list ? <div className="flex justify-center py-4"><Loader2 className="animate-spin" /></div> : (
        <ul className="space-y-1.5 mb-3">
          {list.map((a) => (
            <li key={a.uid} className={cx('flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2', !a.actif && 'opacity-50')} data-testid="account-row">
              {a.role === 'admin' ? <ShieldCheck size={18} className="text-brand-600 shrink-0" /> : <UserRound size={18} className="text-slate-500 shrink-0" />}
              <span className="flex-1 min-w-0"><span className="font-semibold">{a.name}</span> <span className="text-xs text-slate-500">({a.identifiant})</span>
                <span className="block text-xs text-slate-500 truncate">{a.role !== 'agent' ? `${roleLabel(a.role)} · toutes les zones${a.role === 'dechet' ? ', constats déchet seulement' : ''}` : (zoneNames(a.zones) || 'Aucune zone')}{!a.actif && ' · désactivé'}</span></span>
              {a.uid !== profile?.uid && <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => setReset(a)} aria-label={`Nouveau mot de passe pour ${a.name}`}><KeyRound size={16} /></button>}
              {a.uid !== profile?.uid && <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => setEdit(a)} aria-label={`Modifier ${a.name}`}><Pencil size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
      <button className="btn-primary w-full" onClick={() => setEdit('new')} data-testid="account-new"><Plus size={18} />Créer un compte</button>
      <p className="text-xs text-slate-500 mt-2">Mot de passe oublié : touchez la clé <KeyRound size={12} className="inline" /> à côté de l’agent et donnez-lui un nouveau mot de passe. Il garde son compte et son historique.</p>
      {reset && <ResetModal key={reset.uid} account={reset} onClose={() => setReset(null)} />}
      {edit && <AccountModal key={edit === 'new' ? 'new' : edit.uid} account={edit === 'new' ? null : edit} zones={zones} machines={machines} onClose={() => setEdit(null)} />}
    </div>
  );
}

/** Mot de passe oublié : l'administrateur en donne un nouveau, le compte et l'historique ne changent pas */
function ResetModal({ account, onClose }: { account: Profile; onClose: () => void }) {
  const [pw, setPw] = useState('');
  const [state, setState] = useState<'check' | 'ready' | 'rules' | 'busy' | 'done'>('check');
  const [err, setErr] = useState('');
  const failed = (e: unknown) => { if (e instanceof RulesOutdatedError) setState('rules'); else { setErr(authErrorMessage(e)); setState('ready'); } };
  useEffect(() => { let on = true; checkResetReady(account.identifiant).then(() => on && setState('ready'), (e) => on && failed(e)); return () => { on = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    const e = checkPassword(pw, account.identifiant, account.name); if (e) { setErr(e); return; }
    setState('busy'); setErr('');
    try { await resetPassword(account, pw); setState('done'); } catch (ex) { failed(ex); }
  }
  return (
    <Modal open onClose={onClose} title={<>Nouveau mot de passe<div className="text-sm font-medium text-slate-500">{account.name}</div></>}
      footer={state === 'done' || state === 'rules' ? <button className="btn-primary flex-1" onClick={onClose}>Fermer</button>
        : <><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={state !== 'ready'} onClick={save} data-testid="reset-save">{state !== 'ready' && <Loader2 className="animate-spin" />}Changer</button></>}>
      {state === 'done' ? (
        <div className="space-y-3" data-testid="reset-done">
          <p className="font-semibold text-emerald-700 dark:text-emerald-300">Mot de passe changé. Donnez ceci à l’agent :</p>
          <div className="rounded-xl bg-slate-50 dark:bg-ink-800 p-3 text-[15px]"><div>Identifiant : <b>{account.identifiant}</b></div><div>Mot de passe : <b className="break-all">{pw}</b></div></div>
          <p className="text-sm text-slate-600 dark:text-slate-300">Son compte, ses zones et son historique n’ont pas changé. L’ancien mot de passe ne marche plus. L’agent peut choisir le sien dans Paramètres &gt; Mon compte.</p>
        </div>
      ) : state === 'rules' ? (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 p-3 text-sm" role="alert" data-testid="reset-rules"><b>À faire une seule fois : publier les nouvelles règles dans Firebase.</b> <RulesLinks /> Ensuite, revenez ici.</div>
      ) : (
        <div className="space-y-3">
          <Field label="Nouveau mot de passe" hint="8 caractères minimum, lettres et chiffres."><input className="input" value={pw} onChange={(e) => { setPw(e.target.value); setErr(''); }} autoCapitalize="none" autoCorrect="off" autoComplete="off" data-testid="reset-pw" /></Field>
          <p className="text-sm text-slate-600 dark:text-slate-300">L’agent garde le même identifiant (<b>{account.identifiant}</b>), ses zones et tout son historique.</p>
          <p className="text-xs text-slate-500">S’il est encore connecté sur un téléphone, faites-lui d’abord ouvrir l’application avec du réseau pour envoyer ses dernières saisies : il devra ensuite se reconnecter.</p>
          <ErrorBox msg={err} />
        </div>
      )}
    </Modal>
  );
}

function AccountModal({ account, zones, machines, onClose }: { account: Profile | null; zones: Zone[]; machines: Machine[]; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(account?.name ?? '');
  const [id, setId] = useState(account?.identifiant ?? '');
  const [pw, setPw] = useState('');
  const [role, setRole] = useState<Role>(account?.role ?? 'agent');
  const [zs, setZs] = useState<string[]>(account?.zones ?? []);
  const [actif, setActif] = useState(account?.actif ?? true);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [newZone, setNewZone] = useState('');
  const denied = useSyncState().reclDenied, [rules, setRules] = useState(false);
  const seen = machines.filter((m) => m.active && !!m.zoneId && zs.includes(m.zoneId));
  /** Zone écrite à la main : créée à l'enregistrement du compte (ou reprise si elle existe déjà) */
  async function allZones(): Promise<string[]> {
    const name = newZone.trim(); if (!name) return zs;
    const id = zones.find((z) => norm(z.name) === norm(name))?.id ?? await saveZone(name);
    return [...new Set([...zs, id])];
  }
  const toggle = (z: string) => setZs((l) => (l.includes(z) ? l.filter((x) => x !== z) : [...l, z]));
  async function save() {
    if (!name.trim()) { setErr('Saisissez le nom.'); return; }
    if (role === 'agent' && !zs.length && !newZone.trim()) { setErr('Choisissez au moins une zone pour l’agent.'); return; }
    if (zs.length + (newZone.trim() ? 1 : 0) > 30) { setErr('30 zones au maximum par agent.'); return; }
    if (role === 'dechet' && account?.role !== 'dechet' && denied) { setRules(true); return; }   // refusé par les anciennes règles
    setBusy(true); setErr('');
    try {
      if (account) {
        await updateAccount(account, { name: name.trim(), role, zones: role !== 'agent' ? [] : await allZones(), actif });
        toast('Compte modifié');
      } else {
        const e = checkIdentifiant(id) ?? checkPassword(pw, id, name);
        if (e) { setErr(e); setBusy(false); return; }
        await createAccount({ name, identifiant: id, password: pw, role, zones: role !== 'agent' ? [] : await allZones() });
        toast('Compte créé');
      }
      onClose();
    } catch (ex) { setErr(ex instanceof SignupClosedError ? ex.message : authErrorMessage(ex)); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={account ? `Modifier ${account.name}` : 'Nouveau compte'}
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={busy} onClick={save} data-testid="account-save">{busy && <Loader2 className="animate-spin" />}{account ? 'Enregistrer' : 'Créer le compte'}</button></>}>
      <div className="space-y-3">
        <Field label="Nom"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. K. NOM" data-testid="account-name" /></Field>
        {!account && <>
          <Field label="Identifiant" hint="Lettres sans accent, chiffres, point (ex. k.nom)"><input className="input" value={id} onChange={(e) => setId(e.target.value)} autoCapitalize="none" autoCorrect="off" data-testid="account-id" /></Field>
          <Field label="Mot de passe" hint="8 caractères minimum, lettres et chiffres. Donnez-le à l’agent : il pourra le changer."><input className="input" value={pw} onChange={(e) => setPw(e.target.value)} autoCapitalize="none" autoCorrect="off" data-testid="account-pw" /></Field>
        </>}
        <div><span className="label">Rôle</span><Segmented value={role} onChange={setRole} options={(['agent', 'dechet', 'admin'] as const).map((id) => ({ id, label: roleLabel(id) }))} testid="account-role" />
          {role === 'dechet' && <p className="text-xs text-slate-500 mt-2">Ce compte voit seulement « Constat anomalie déchet », dans toutes les zones : il traite les réclamations des agents 5S et saisit les siennes à la production.</p>}</div>
        {rules && role === 'dechet' && <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 p-3 text-sm" role="alert" data-testid="account-rules"><b>D’abord, publier les nouvelles règles dans Firebase.</b> <RulesLinks /> Ensuite, revenez ici.</div>}
        {role === 'agent' && <div>
          <span className="label">Zones de l’agent</span>
          {zones.length > 0 && <div className="flex flex-wrap gap-2" data-testid="account-zones">
            {zones.map((z) => <button type="button" key={z.id} className={zs.includes(z.id) ? 'chip-on' : 'chip-off'} onClick={() => toggle(z.id)}>{z.name}</button>)}
          </div>}
          <input className="input mt-2" value={newZone} onChange={(e) => setNewZone(e.target.value)} placeholder="+ Nouvelle zone (écrire son nom)" aria-label="Nouvelle zone" data-testid="account-new-zone" />
          <p className="text-xs text-slate-500 mt-2" data-testid="account-machines">{seen.length ? <>L’agent verra seulement <b>{seen.length} machine(s)</b> : {seen.map((m) => m.name).join(', ')}.</> : 'Aucune machine dans ce choix pour l’instant : ajoutez-les dans « Zones et machines ».'}</p>
        </div>}
        {account && <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="w-5 h-5" checked={actif} onChange={(e) => setActif(e.target.checked)} data-testid="account-actif" />Compte actif</label>}
        <ErrorBox msg={err} />
      </div>
    </Modal>
  );
}
