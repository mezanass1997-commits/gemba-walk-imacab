import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { ANOMALIES, ANOMALIES_KEY, sanitizeAnomalies, type Anomalie } from './lib/reclamations';
import { allowedZones, useSession } from './lib/session';
import { ofKind, type TourKind } from './lib/hebdo';

/** L'utilisateur connecté est-il administrateur ? (true sans compte, ex. tests) */
export function useIsAdmin(): boolean { const s = useSession(); return !s.profile || s.profile.role === 'admin'; }

/** Données de l'utilisateur (ses zones). Inspections et écarts : suivi journalier par défaut, Gemba Walk ou les deux sur demande ;
    les deux tours ne se mélangent donc dans aucun écran ni rapport. */
export function useData(kind: TourKind | 'tout' = 'jour') {
  const machines = useLiveQuery(() => db.machines.toArray(), []);
  const zones = useLiveQuery(() => db.zones.toArray(), []);
  const categories = useLiveQuery(() => db.categories.orderBy('order').toArray(), []);
  const inspections = useLiveQuery(() => db.inspections.toArray(), []);
  const deviations = useLiveQuery(() => db.deviations.toArray(), []);
  const constats = useLiveQuery(() => db.constats.toArray(), []);
  const reclamations = useLiveQuery(() => db.reclamations.toArray(), []);
  const session = useSession();
  const loading = !machines || !zones || !categories || !inspections || !deviations || !constats || !reclamations;
  const sortByName = <T extends { name: string }>(a: T[]) => [...a].sort((x, y) => x.name.localeCompare(y.name, 'fr', { numeric: true }));
  // Agent 5S : seulement les zones de son compte (l'administrateur voit tout)
  const allowed = allowedZones(session.profile);
  const inZone = (z: string | null | undefined) => !allowed || (!!z && allowed.has(z));
  const ms = (machines ?? []).filter((m) => inZone(m.zoneId));
  const allInspections = (inspections ?? []).filter((i) => inZone(i.zoneId));
  // ancien statut « Ouvert » lu comme « En cours »
  const allDeviations = (deviations ?? []).filter((d) => inZone(d.zoneId)).map((d) => (d.status === 'ouvert' ? { ...d, status: 'en_cours' as const } : d));
  return {
    loading, allInspections,
    machines: sortByName(ms),
    zones: sortByName((zones ?? []).filter((z) => inZone(z.id))),
    categories: categories ?? [],
    inspections: kind === 'tout' ? allInspections : ofKind(allInspections, kind),
    deviations: kind === 'tout' ? allDeviations : ofKind(allDeviations, kind),
    constats: (constats ?? []).filter((c) => inZone(c.zoneId)),
    reclamations: (reclamations ?? []).filter((c) => inZone(c.zoneId))
  };
}
export type AppData = ReturnType<typeof useData>;

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export type Theme = 'light' | 'dark' | 'system';
export function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b1220' : '#0f172a');
}
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(() => { try { return (localStorage.getItem('tdl-theme') as Theme) || 'system'; } catch { return 'system'; } });
  useEffect(() => {
    applyTheme(theme);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = () => theme === 'system' && applyTheme('system');
    mq.addEventListener('change', fn); return () => mq.removeEventListener('change', fn);
  }, [theme]);
  const setTheme = (t: Theme) => { try { localStorage.setItem('tdl-theme', t); } catch { /* */ } setThemeState(t); };
  return [theme, setTheme];
}

/** État mémorisé par appareil (filtres) — tolère un stockage indisponible */
export function useStoredState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { const s = sessionStorage.getItem(key); return s ? { ...initial, ...JSON.parse(s) } : initial; } catch { return initial; } });
  const set = (nv: T) => { setV(nv); try { sessionStorage.setItem(key, JSON.stringify(nv)); } catch { /* */ } };
  return [v, set];
}

/** Anomalies proposées : la liste de l'administrateur si elle existe, sinon celle du classeur « Suivi des réclamations déchets » */
export function useAnomalies(): Anomalie[] {
  const v = useLiveQuery(() => db.settings.get(ANOMALIES_KEY), []);
  return useMemo(() => (v ? sanitizeAnomalies(v.value) : ANOMALIES), [v]);
}
