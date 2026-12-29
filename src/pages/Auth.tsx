import { useState, type ReactNode } from 'react';
import { Eye, EyeOff, Loader2, LogIn, LogOut, ShieldCheck, CloudOff } from 'lucide-react';
import { Field } from '../components/ui';
import { firstInstall, login, logout } from '../lib/auth';
import { authErrorMessage, checkIdentifiant, checkPassword } from '../lib/firebase';
import { useSession } from '../lib/session';

/** Cadre commun des écrans de connexion */
function Shell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: ReactNode }) {
  return (
    <div className="min-h-dvh bg-ink-900 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center gap-3 mb-6 text-center">
          <span className="bg-white rounded-2xl px-4 py-2.5 shadow"><img src="./logo-imacab.png" alt="IMACAB" className="h-10 w-auto" /></span>
          <div>
            <div className="font-extrabold tracking-wide text-2xl text-white">GEMBA WALK</div>
            <div className="text-xs font-semibold uppercase tracking-widest text-slate-400">Suivi journalier · Gemba Walk</div>
          </div>
        </div>
        <div className="card p-5">
          <h1 className="text-xl font-bold mb-1">{title}</h1>
          {subtitle && <div className="text-sm text-slate-500 dark:text-slate-400 mb-4">{subtitle}</div>}
          {children}
        </div>
      </div>
    </div>
  );
}

function PasswordInput({ value, onChange, testid, autoComplete }: { value: string; onChange: (v: string) => void; testid: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className="input pr-12" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} data-testid={testid} />
      <button type="button" className="absolute right-1 top-1/2 -translate-y-1/2 p-2.5 text-slate-500" onClick={() => setShow((s) => !s)} aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}>
        {show ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </div>
  );
}

const ErrorBox = ({ msg }: { msg: string }) => msg ? <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-3 py-2.5 text-sm font-semibold" role="alert">{msg}</div> : null;

export function LoginScreen() {
  const s = useSession();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!id.trim() || !pw) { setErr('Saisissez votre identifiant et votre mot de passe.'); return; }
    setBusy(true); setErr('');
    try { await login(id, pw, remember); } catch (ex) { setErr(authErrorMessage(ex)); setBusy(false); }
  }
  return (
    <Shell title="Connexion" subtitle="Identifiant et mot de passe donnés par l’administrateur.">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Identifiant"><input className="input" value={id} onChange={(e) => setId(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="ex. a.nom" data-testid="login-id" /></Field>
        <Field label="Mot de passe"><PasswordInput value={pw} onChange={setPw} testid="login-pw" autoComplete="current-password" /></Field>
        <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="w-5 h-5" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Rester connecté sur cet appareil</label>
        <ErrorBox msg={err || s.message || ''} />
        <button className="btn-primary w-full" disabled={busy} data-testid="login-submit">{busy ? <Loader2 className="animate-spin" /> : <LogIn size={20} />}Se connecter</button>
        <p className="text-xs text-slate-500">Sur un PC partagé, décochez « Rester connecté » : la session se ferme avec le navigateur.</p>
      </form>
    </Shell>
  );
}

export function FirstInstallScreen() {
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setErr('Saisissez votre nom.'); return; }
    const e1 = checkIdentifiant(id) ?? checkPassword(pw, id, name);
    if (e1) { setErr(e1); return; }
    if (pw !== pw2) { setErr('Les deux mots de passe sont différents.'); return; }
    setBusy(true); setErr('');
    try { await firstInstall(name, id, pw); } catch (ex) { setErr(authErrorMessage(ex)); setBusy(false); }
  }
  return (
    <Shell title="Première installation" subtitle={<>Ce compte sera l’<b>administrateur</b> : il crée les zones, les machines et les comptes des agents 5S. Cet écran n’apparaît qu’une seule fois.</>}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Votre nom"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. A. NOM" data-testid="setup-name" /></Field>
        <Field label="Identifiant" hint="Lettres sans accent, chiffres, point (ex. a.nom)"><input className="input" value={id} onChange={(e) => setId(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" data-testid="setup-id" /></Field>
        <Field label="Mot de passe" hint="8 caractères minimum, lettres et chiffres"><PasswordInput value={pw} onChange={setPw} testid="setup-pw" autoComplete="new-password" /></Field>
        <Field label="Confirmer le mot de passe"><PasswordInput value={pw2} onChange={setPw2} testid="setup-pw2" autoComplete="new-password" /></Field>
        <ErrorBox msg={err} />
        <button className="btn-primary w-full" disabled={busy} data-testid="setup-submit">{busy ? <Loader2 className="animate-spin" /> : <ShieldCheck size={20} />}Créer le compte administrateur</button>
      </form>
    </Shell>
  );
}

export function BlockedScreen() {
  const s = useSession();
  return (
    <Shell title="Accès impossible">
      <p className="text-[15px] mb-4" data-testid="blocked-msg">{s.message}</p>
      <button className="btn-secondary w-full" onClick={() => logout()}><LogOut size={18} />Se déconnecter</button>
    </Shell>
  );
}

export function NoConfigScreen() {
  return (
    <Shell title="Configuration Firebase manquante">
      <div className="flex gap-3 text-[15px]"><CloudOff className="shrink-0 text-amber-500" />
        <p>L’application n’est pas encore reliée à son projet Firebase. Copiez la configuration du projet dans <code>src/firebase-config.ts</code> (voir le fichier README).</p>
      </div>
    </Shell>
  );
}

export function LoadingScreen({ text = 'Connexion…' }: { text?: string }) {
  return <div className="min-h-dvh bg-ink-900 flex flex-col items-center justify-center gap-3 text-slate-300"><Loader2 className="animate-spin" size={32} /><span className="font-semibold">{text}</span></div>;
}
