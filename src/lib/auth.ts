import {
  browserSessionPersistence, createUserWithEmailAndPassword, EmailAuthProvider, indexedDBLocalPersistence, onAuthStateChanged,
  reauthenticateWithCredential, setPersistence, signInWithEmailAndPassword, signOut, updatePassword
} from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, setDoc, updateDoc, writeBatch, serverTimestamp, type Unsubscribe } from 'firebase/firestore';
import { fb, firebaseReady, toEmail, normalizeIdentifiant, withSecondaryAuth } from './firebase';
import { getSession, setSession } from './session';
import { startSync, stopSync, getSyncState } from './sync';
import { DEFAULT_CATEGORIES } from './defaults';
import type { Profile, Role } from '../types';
import { nowISO } from './utils';

let profileSub: Unsubscribe | null = null;
let installing = false;

function toProfile(uid: string, d: any): Profile {
  return {
    uid, name: String(d?.name ?? ''), identifiant: String(d?.identifiant ?? ''), role: d?.role === 'admin' ? 'admin' : 'agent',
    zones: Array.isArray(d?.zones) ? d.zones.filter((z: unknown) => typeof z === 'string') : [], actif: d?.actif !== false, createdAt: d?.createdAt
  };
}

/** Lancement : suit la connexion Firebase et le profil de l'utilisateur */
export function initAuth() {
  if (!firebaseReady) { setSession({ status: 'noConfig', profile: null }); return; }
  const { auth, fs } = fb();
  onAuthStateChanged(auth, async (user) => {
    profileSub?.(); profileSub = null;
    if (!user) {
      if (getSyncState().running) await stopSync({ clear: false });
      let setupDone = true;
      try { setupDone = (await getDoc(doc(fs, 'config/setup'))).exists(); } catch { /* hors ligne : écran de connexion */ }
      setSession({ status: setupDone ? 'signedOut' : 'firstInstall', profile: null, message: getSession().message });
      return;
    }
    if (getSession().status !== 'ready') setSession({ status: 'loading', message: undefined });
    // includeMetadataChanges : on attend que le profil soit enregistré sur le serveur (première installation)
    profileSub = onSnapshot(doc(fs, 'users', user.uid), { includeMetadataChanges: true }, async (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        if (installing) return;
        await stopSync({ clear: false });
        setSession({ status: 'blocked', profile: null, message: "Ce compte n'a pas encore de profil dans l'application. Demandez à l'administrateur de créer le compte." });
        return;
      }
      const p = toProfile(user.uid, snap.data());
      if (!p.actif) {
        await stopSync({ clear: true });
        setSession({ status: 'blocked', profile: null, message: "Ce compte est désactivé. Contactez l'administrateur." });
        return;
      }
      await startSync(fs, p);
      setSession({ status: 'ready', profile: p, message: undefined });
    }, (err) => {
      console.warn('profil', err);
      if (getSession().status !== 'ready') setSession({ status: 'blocked', profile: null, message: 'Profil inaccessible : ' + err.message });
    });
  });
}

export async function login(identifiant: string, password: string, remember: boolean) {
  const { auth } = fb();
  // IndexedDB, comme au lancement (firebase.ts) : enregistrée ailleurs, la session serait déplacée à l'ouverture
  // d'un deuxième onglet, et le premier se retrouverait déconnecté.
  await setPersistence(auth, remember ? indexedDBLocalPersistence : browserSessionPersistence);
  await signInWithEmailAndPassword(auth, toEmail(identifiant), password);
}

/** Première installation : le premier compte devient administrateur (une seule fois) */
export async function firstInstall(name: string, identifiant: string, password: string) {
  const { auth, fs } = fb();
  installing = true;
  try {
    await setPersistence(auth, indexedDBLocalPersistence);
    const cred = await createUserWithEmailAndPassword(auth, toEmail(identifiant), password);
    const uid = cred.user.uid;
    const b = writeBatch(fs);
    b.set(doc(fs, 'users', uid), { name: name.trim(), identifiant: normalizeIdentifiant(identifiant), role: 'admin', zones: [], actif: true, createdAt: nowISO() });
    b.set(doc(fs, 'config/setup'), { owner: uid, at: serverTimestamp() });
    await b.commit();
    // Référentiels par défaut (catégories d'écarts)
    const b2 = writeBatch(fs);
    const meta = { syncAt: serverTimestamp(), by: uid, deleted: false };
    for (const c of DEFAULT_CATEGORIES) b2.set(doc(fs, 'categories', c.id), { ...c, ...meta });
    b2.set(doc(fs, 'settings', 'setupDone'), { key: 'setupDone', value: false, ...meta });
    await b2.commit();
  } finally { installing = false; }
}

export async function logout() {
  const { auth } = fb();
  profileSub?.(); profileSub = null;
  await stopSync({ clear: true });
  setSession({ status: 'signedOut', profile: null, message: undefined });
  await signOut(auth);
}

export async function changeMyPassword(current: string, next: string) {
  const { auth } = fb();
  const u = auth.currentUser;
  if (!u?.email) throw new Error('Non connecté.');
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
  await updatePassword(u, next);
}

export class SignupClosedError extends Error {
  constructor(public email: string) {
    super(`La création de comptes est fermée dans Firebase. Dans la console Firebase > Authentication > Utilisateurs > « Ajouter un utilisateur », saisissez l'adresse ${email} et le même mot de passe, puis cliquez de nouveau sur « Créer le compte ».`);
  }
}

export interface AccountInput { name: string; identifiant: string; password: string; role: Role; zones: string[]; }
/**
 * Crée le compte d'un agent (administrateur seulement).
 * Si la création de comptes est fermée dans Firebase, l'administrateur ajoute d'abord l'utilisateur
 * dans la console avec le même mot de passe : l'application retrouve alors le compte et crée son profil.
 */
export async function createAccount(a: AccountInput): Promise<string> {
  const { fs } = fb();
  const email = toEmail(a.identifiant);
  const uid = await withSecondaryAuth(async (sec) => {
    try {
      return (await createUserWithEmailAndPassword(sec, email, a.password)).user.uid;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'auth/email-already-in-use') {
        try { return (await signInWithEmailAndPassword(sec, email, a.password)).user.uid; } catch {
          throw new Error("Ce compte existe déjà dans Firebase avec un autre mot de passe. Utilisez le mot de passe donné dans la console, ou supprimez l'utilisateur dans la console puis recommencez.");
        }
      }
      if (code === 'auth/admin-restricted-operation' || code === 'auth/operation-not-allowed') throw new SignupClosedError(email);
      throw e;
    }
  });
  const existing = await getDoc(doc(fs, 'users', uid));
  if (existing.exists()) throw new Error('Ce compte existe déjà dans l’application.');
  await setDoc(doc(fs, 'users', uid), { name: a.name.trim(), identifiant: normalizeIdentifiant(a.identifiant), role: a.role, zones: a.zones, actif: true, createdAt: nowISO() });
  return uid;
}

export async function updateAccount(uid: string, patch: Partial<Pick<Profile, 'name' | 'role' | 'zones' | 'actif'>>) {
  const { fs } = fb();
  await updateDoc(doc(fs, 'users', uid), patch);
}

/** Liste des comptes (administrateur) */
export function watchAccounts(cb: (list: Profile[]) => void): Unsubscribe {
  const { fs } = fb();
  return onSnapshot(collection(fs, 'users'), (s) => cb(s.docs.map((d) => toProfile(d.id, d.data())).sort((x, y) => x.name.localeCompare(y.name, 'fr'))));
}
