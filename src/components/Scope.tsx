import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { AppData } from '../hooks';
import type { Profile, Zone } from '../types';
import { useSession } from '../lib/session';
import { watchAccounts } from '../lib/auth';
import { firebaseReady } from '../lib/firebase';

/** Comptes des agents (administrateur seulement) */
export function useAgents(enabled: boolean): Profile[] {
  const [list, setList] = useState<Profile[]>([]);
  useEffect(() => (enabled && firebaseReady ? watchAccounts((l) => setList(l.filter((a) => a.role === 'agent'))) : undefined), [enabled]);
  return list;
}

export interface Scope { admin: boolean; profile: Profile | null; agents: Profile[]; value: string; set: (v: string) => void; apply: (d: AppData) => AppData; }
/** Périmètre choisi par l'administrateur : '' (toutes les zones), 'z:<zone>' ou 'a:<agent>' ; gardé d'une page à l'autre */
export function useScope(): Scope {
  const { profile } = useSession();
  const admin = !profile || profile.role === 'admin';
  const agents = useAgents(!!profile && admin);
  const [value, setValue] = useState<string>(() => { try { return sessionStorage.getItem('gw-dash-scope') ?? ''; } catch { return ''; } });
  const set = (v: string) => { setValue(v); try { sessionStorage.setItem('gw-dash-scope', v); } catch { /* */ } };
  const zones = useMemo<Set<string> | null>(() => {
    if (!admin || !value) return null;
    if (value.startsWith('z:')) return new Set([value.slice(2)]);
    const a = agents.find((x) => x.uid === value.slice(2));
    return a ? new Set(a.zones) : null;
  }, [admin, value, agents]);
  const apply = (d: AppData): AppData => {
    if (!zones) return d;
    const ok = (r: { zoneId: string | null }) => !!r.zoneId && zones.has(r.zoneId);
    return { ...d, machines: d.machines.filter(ok), zones: d.zones.filter((z) => zones.has(z.id)), inspections: d.inspections.filter(ok), deviations: d.deviations.filter(ok), constats: d.constats.filter(ok), reclamations: d.reclamations.filter(ok) };
  };
  return { admin, profile, agents, value, set, apply };
}

/** Administrateur : choix du périmètre ; agent : rappel de ses zones */
export function ScopePicker({ scope, zones, machines, onChange }: { scope: Scope; zones: Zone[]; machines: number; onChange?: () => void }) {
  const { profile, admin, agents } = scope;
  const names = (ids: string[]) => ids.map((id) => zones.find((z) => z.id === id)?.name ?? '').filter(Boolean).join(', ');
  if (!profile) return null;
  if (!admin) return (
    <div className="flex items-center gap-2 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-700 dark:text-brand-300 px-3 py-2 mb-3 text-sm font-semibold" data-testid="dash-scope">
      <MapPin size={16} className="shrink-0" /><span>{profile.role === 'dechet' ? 'Toutes les zones' : `Mes zones : ${names(profile.zones) || '—'}`} · {machines} machine(s)</span>
    </div>
  );
  return (
    <label className="flex items-center gap-2 mb-3">
      <MapPin size={16} className="text-brand-600 shrink-0" />
      <span className="text-sm font-semibold text-slate-600 dark:text-slate-300 shrink-0">Périmètre</span>
      <select className="input !py-2 flex-1 min-w-0" value={scope.value} onChange={(e) => { scope.set(e.target.value); onChange?.(); }} data-testid="dash-scope-select">
        <option value="">Toutes les zones</option>
        {zones.length > 0 && <optgroup label="Zone">{zones.map((z) => <option key={z.id} value={`z:${z.id}`}>{z.name}</option>)}</optgroup>}
        {agents.length > 0 && <optgroup label="Agent 5S">{agents.map((a) => <option key={a.uid} value={`a:${a.uid}`}>{a.name} ({names(a.zones) || 'aucune zone'})</option>)}</optgroup>}
      </select>
    </label>
  );
}
