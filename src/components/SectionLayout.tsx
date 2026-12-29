import { NavLink, Outlet } from 'react-router-dom';
import { CalendarRange, ClipboardCheck, FileWarning } from 'lucide-react';
import { cx } from '../lib/utils';

/** Les trois espaces de l'application : chacun a sa saisie, ses indicateurs, son historique et son rapport */
const SECTIONS = {
  jour: { base: '/tour', title: 'SUIVI JOURNALIER', icon: ClipboardCheck, box: 'bg-brand-700', bar: 'bg-black/20', on: 'text-brand-700', off: 'text-brand-50' },
  hebdo: { base: '/hebdo', title: 'GEMBA WALK', icon: CalendarRange, box: 'bg-teal-700', bar: 'bg-teal-900/40', on: 'text-teal-800', off: 'text-teal-50' },
  constats: { base: '/constats', title: 'CONSTAT ANOMALIE DÉCHET', icon: FileWarning, box: 'bg-amber-700', bar: 'bg-amber-900/40', on: 'text-amber-800', off: 'text-amber-50' }
};
const TABS = [{ path: '', label: 'Saisie' }, { path: '/indicateurs', label: 'Indicateurs' }, { path: '/historique', label: 'Historique' }, { path: '/rapport', label: 'Rapport' }];

export default function SectionLayout({ id }: { id: keyof typeof SECTIONS }) {
  const s = SECTIONS[id];
  return (
    <div>
      <div className={cx('rounded-2xl text-white p-3 mb-4', s.box)} data-testid="section-head">
        <h1 className="flex items-center gap-2 font-extrabold text-lg px-1 mb-2"><s.icon size={22} className="shrink-0" />{s.title}</h1>
        <nav className={cx('grid grid-cols-4 gap-1 rounded-xl p-1', s.bar)} aria-label={s.title} data-testid="section-tabs">
          {TABS.map((t) => (
            <NavLink key={t.path} to={s.base + t.path} end={!t.path} className={({ isActive }) => cx('min-h-[42px] grid place-items-center rounded-lg text-[13px] font-bold text-center', isActive ? cx('bg-white shadow', s.on) : s.off)}>{t.label}</NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  );
}
