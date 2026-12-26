import { NavLink, Outlet } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { cx } from '../lib/utils';

const TABS = [
  { to: '/hebdo', label: 'Saisie', end: true },
  { to: '/hebdo/indicateurs', label: 'Indicateurs' },
  { to: '/hebdo/historique', label: 'Écarts' },
  { to: '/hebdo/rapport', label: 'Rapport' }
];

/** Espace de la tour hebdomadaire : saisie, indicateurs, écarts et rapport, séparés de la tour journalière */
export default function HebdoLayout() {
  return (
    <div>
      <div className="rounded-2xl bg-teal-700 text-white p-3 mb-4" data-testid="hebdo-head">
        <div className="flex items-center gap-2 font-extrabold text-lg px-1 mb-2"><CalendarRange size={22} className="shrink-0" />Tour hebdomadaire</div>
        <nav className="grid grid-cols-4 gap-1 rounded-xl bg-teal-900/40 p-1" aria-label="Tour hebdomadaire">
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => cx('min-h-[42px] grid place-items-center rounded-lg text-[13px] font-bold text-center', isActive ? 'bg-white text-teal-800 shadow' : 'text-teal-50')}>{t.label}</NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
