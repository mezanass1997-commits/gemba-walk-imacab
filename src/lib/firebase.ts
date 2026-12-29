import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { initializeAuth, connectAuthEmulator, inMemoryPersistence, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, type Auth } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager, type Firestore } from 'firebase/firestore';
import { FIREBASE_CONFIG, LOGIN_DOMAIN } from '../firebase-config';

const EMULATOR = import.meta.env?.VITE_EMULATOR === '1';
const CONFIG = EMULATOR
  ? { apiKey: 'demo-key', authDomain: 'demo-gemba.firebaseapp.com', projectId: 'demo-gemba', appId: 'demo-app' }
  : FIREBASE_CONFIG;

/** Firebase est-il configuré (firebase-config.ts rempli) ? */
export const firebaseReady = !!CONFIG.apiKey && !!CONFIG.projectId;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let fs: Firestore | null = null;

export function fb(): { app: FirebaseApp; auth: Auth; fs: Firestore } {
  if (!firebaseReady) throw new Error('Configuration Firebase manquante.');
  if (!app) {
    app = initializeApp(CONFIG);
    // Sans module « popup / redirection » (connexion Google non utilisée) : aucun script externe chargé
    auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence] });
    // Cache local persistant : les saisies faites sans réseau partent quand la connexion revient, même après fermeture
    let cache;
    try { cache = persistentLocalCache({ tabManager: persistentMultipleTabManager() }); } catch { cache = undefined; }
    fs = initializeFirestore(app, { ignoreUndefinedProperties: true, ...(cache ? { localCache: cache } : {}) });
    if (EMULATOR) {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(fs, '127.0.0.1', 8080);
    }
  }
  return { app: app!, auth: auth!, fs: fs! };
}

/** Identifiant (ex. « a.nom ») → adresse utilisée par Firebase ; avec une clé après un changement de mot de passe par l'administrateur.
    « + » est interdit dans un identifiant : deux agents ne peuvent pas avoir la même adresse. */
export const toEmail = (identifiant: string, cle = '') => `${normalizeIdentifiant(identifiant)}${cle && `+${cle}`}@${LOGIN_DOMAIN}`;
export function normalizeIdentifiant(s: string): string { return s.trim().toLowerCase(); }
export function checkIdentifiant(s: string): string | null {
  const v = normalizeIdentifiant(s);
  if (v.length < 2 || v.length > 40) return "L'identifiant doit contenir de 2 à 40 caractères.";
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(v)) return "Identifiant : lettres sans accent, chiffres, point, tiret (ex. a.nom).";
  return null;
}
export function checkPassword(pw: string, identifiant: string, name = ''): string | null {
  if (pw.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) return 'Le mot de passe doit contenir des lettres et des chiffres.';
  const low = pw.toLowerCase();
  const id = normalizeIdentifiant(identifiant);
  if (id && low.includes(id)) return "Le mot de passe ne doit pas contenir l'identifiant.";
  const nm = name.trim().toLowerCase();
  if (nm.length >= 3 && low.includes(nm)) return 'Le mot de passe ne doit pas contenir le nom.';
  return null;
}

/** Application Firebase secondaire (création de comptes sans déconnecter l'administrateur) */
export async function withSecondaryAuth<T>(fn: (a: Auth) => Promise<T>): Promise<T> {
  const sec = initializeApp(CONFIG, 'secondaire-' + Date.now());
  try {
    const a = initializeAuth(sec, { persistence: inMemoryPersistence });
    if (EMULATOR) connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true });
    return await fn(a);
  } finally { await deleteApp(sec).catch(() => undefined); }
}

/** Messages d'erreur Firebase en français */
export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential': case 'auth/wrong-password': case 'auth/user-not-found': case 'auth/invalid-email':
      return 'Identifiant ou mot de passe incorrect.';
    case 'auth/too-many-requests': return 'Trop d’essais. Attendez quelques minutes puis réessayez.';
    case 'auth/network-request-failed': return 'Pas de connexion internet. La première connexion demande le réseau.';
    case 'auth/user-disabled': return 'Ce compte est désactivé.';
    case 'auth/email-already-in-use': return 'Cet identifiant existe déjà.';
    case 'auth/weak-password': return 'Mot de passe trop faible.';
    case 'auth/requires-recent-login': return 'Reconnectez-vous puis recommencez.';
    case 'permission-denied': return 'Action refusée : droits insuffisants.';
    default: return (e as Error)?.message || 'Erreur inconnue.';
  }
}
