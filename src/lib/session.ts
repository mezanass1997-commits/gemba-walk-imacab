import { useSyncExternalStore } from 'react';
import type { Profile } from '../types';

/** État de connexion partagé par toute l'application */
export type SessionStatus = 'noConfig' | 'loading' | 'signedOut' | 'firstInstall' | 'ready' | 'blocked';
export interface SessionState { status: SessionStatus; profile: Profile | null; message?: string; }

let state: SessionState = { status: 'loading', profile: null };
const subs = new Set<() => void>();

export function getSession(): SessionState { return state; }
export function setSession(p: Partial<SessionState>) { state = { ...state, ...p }; subs.forEach((f) => f()); }
export function useSession(): SessionState {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => state, () => state);
}

/** Auteur des saisies (null hors connexion, par ex. dans les tests unitaires) */
export function currentActor(): { uid: string; name: string } | null {
  return state.profile ? { uid: state.profile.uid, name: state.profile.name } : null;
}
export const isAdminProfile = (p: Profile | null | undefined) => p?.role === 'admin';
/** Zones visibles : null = toutes (administrateur, ou application sans compte dans les tests) */
export function allowedZones(p: Profile | null = state.profile): Set<string> | null {
  if (!p || p.role === 'admin') return null;
  return new Set(p.zones);
}
/** L'utilisateur peut-il modifier / supprimer cette saisie ? (auteur ou administrateur) */
export function canEditRecord(rec: { createdBy?: string | null }, p: Profile | null = state.profile): boolean {
  if (!p) return true;
  return p.role === 'admin' || (!!rec.createdBy && rec.createdBy === p.uid);
}
/** Opérateurs : l'administrateur gère tout ; un agent 5S gère les opérateurs de ses zones */
export function canManageOperator(o: { zoneId: string | null }, p: Profile | null = state.profile): boolean {
  if (!p || p.role === 'admin') return true;
  return !!o.zoneId && p.zones.includes(o.zoneId);
}
