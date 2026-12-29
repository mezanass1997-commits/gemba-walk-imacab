import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, ClipboardCheck, Settings, WifiOff, CloudUpload, FileWarning, CalendarRange, CloudAlert, Cloud, Loader2 } from 'lucide-react';
import { useOnline } from '../hooks';
import { useSyncState } from '../lib/sync';
import { LOGO } from '../lib/app';
import { useSession } from '../lib/session';
import { roleLabel } from './Accounts';
import { cx } from '../lib/utils';
import { useEffect } from 'react';

export const NAV = [
  { to: '/', label: 'Tableau de bord', short: 'Accueil', icon: LayoutDashboard, end: true },
  { to: '/tour', label: 'Suivi journalier', short: 'Suivi', icon: ClipboardCheck },
  { to: '/hebdo', label: 'GEMBA WALK', short: 'Gemba Walk', icon: CalendarRange },
  { to: '/constats', label: 'Constat anomalie déchet', short: 'Constat', icon: FileWarning },
  { to: '/parametres', label: 'Paramètres', short: 'Paramètres', icon: Settings }
];
/** Téléphone : quatre pages dans la barre du bas ; Paramètres (comptes, zones et machines) est dans l'en-tête */
const BAR = NAV.slice(0, 4);
/** Service déchet : seulement les constats, et son compte */
const NAV_DECHET = NAV.filter((n) => n.to === '/constats' || n.to === '/parametres');

function Logo() {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <span className="bg-white rounded-lg px-1.5 py-1 shrink-0 flex items-center"><img src={LOGO} alt="IMACAB" className="h-9 lg:h-11 w-auto" /></span>
      <div className="min-w-0 font-extrabold tracking-wide text-[13px] lg:text-[15px] leading-tight text-white whitespace-nowrap" data-testid="app-name">SERVICE 5S<br />&amp; MÉTHODES</div>
    </div>
  );
}

/** État de la synchronisation avec Firebase */
function SyncBadge({ compact }: { compact?: boolean }) {
  const online = useOnline();
  const s = useSyncState();
  let icon = <Cloud size={14} />, text = 'Synchronisé', cls = 'bg-emerald-500/15 text-emerald-300';
  if (!online) { icon = <WifiOff size={14} />; text = s.pending ? `Hors ligne · ${s.pending} en attente` : 'Hors ligne'; cls = 'bg-amber-500/20 text-amber-300'; }
  else if (s.error) { icon = <CloudAlert size={14} />; text = 'Erreur'; cls = 'bg-red-500/20 text-red-300'; }
  else if (s.pending) { icon = <CloudUpload size={14} />; text = `Envoi… ${s.pending}`; cls = 'bg-sky-500/20 text-sky-300'; }
  else if (!s.loaded) { icon = <Loader2 size={14} className="animate-spin" />; text = 'Chargement'; cls = 'bg-sky-500/20 text-sky-300'; }
  return <span className={cx('flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap', cls)} title={online && s.error ? s.error : text} data-testid="sync-badge" data-pending={s.pending} data-loaded={s.loaded ? '1' : '0'}>
    {icon}{compact && text.length > 12 ? '' : text}
  </span>;
}

export default function Layout() {
  const session = useSession();
  const loc = useLocation();
  const dechet = session.profile?.role === 'dechet', nav = dechet ? NAV_DECHET : NAV, bar = dechet ? NAV_DECHET : BAR;
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const cell = 'flex flex-col items-center justify-center gap-0.5 h-16 text-[10px] min-[400px]:text-[11px] font-bold min-w-0';
  const tint = (on: boolean) => (on ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500 dark:text-slate-400');
  return (
    <div className="min-h-dvh lg:pl-64">
      {/* Barre latérale (tablette/ordinateur) */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-ink-900 border-r border-ink-800 p-4 gap-6">
        <Logo />
        <nav className="flex flex-col gap-1">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-3 font-semibold text-[15px] transition',
                isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-ink-800')}>
              <n.icon size={20} />{n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-2">
          <SyncBadge />
          <div className="text-sm text-slate-300 font-semibold truncate" data-testid="current-user">{session.profile?.name}<span className="block text-xs text-slate-500 font-medium">{roleLabel(session.profile?.role ?? 'agent')}</span></div>
        </div>
      </aside>

      {/* En-tête mobile */}
      <header className="lg:hidden sticky top-0 z-30 bg-ink-900 text-white px-4 h-14 flex items-center justify-between gap-2 shadow">
        <Logo />
        <div className="flex items-center gap-1">
          <SyncBadge compact />
          <NavLink to="/parametres" aria-label="Paramètres" className={({ isActive }) => cx('rounded-xl p-2.5', isActive ? 'bg-brand-600' : 'hover:bg-ink-800')}><Settings size={22} /></NavLink>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4 pb-28 lg:pb-10 lg:pt-8">
        <Outlet />
      </main>

      {/* Barre de navigation mobile */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-ink-900/95 backdrop-blur border-t border-slate-200 dark:border-ink-800 safe-bottom">
        <div className={cx('grid', dechet ? 'grid-cols-2' : 'grid-cols-4')}>
          {bar.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx(cell, tint(isActive))}>
              {({ isActive }) => (<>
                <span className={cx('rounded-full px-3 py-1', isActive && 'bg-brand-50 dark:bg-brand-500/15')}><n.icon size={22} /></span>
                {n.short}
              </>)}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
