import {
  browserSessionPersistence, createUserWithEmailAndPassword, EmailAuthProvider, indexedDBLocalPersistence, onAuthStateChanged,
  reauthenticateWithCredential, setPersistence, signInWithEmailAndPassword, signOut, updatePassword
} from 'firebase/auth';
import { collection, doc, getDoc, getDocFromServer, getDocs, limit, onSnapshot, query, updateDoc, where, writeBatch, serverTimestamp, type Unsubscribe } from 'firebase/firestore';
import { fb, firebaseReady, toEmail, normalizeIdentifiant, withSecondaryAuth } from './firebase';
import { getSession, setSession } from './session';
import { startSync, stopSync, getSyncState } from './sync';
import { DEFAULT_CATEGORIES } from './defaults';
import type { Profile, Role } from '../types';
import { nowISO } from './utils';

let profileSub: Unsubscribe | null = null;
let installing = false;

function toProfile(authUid: string, d: any): Profile {
  return {
    uid: typeof d?.ident === 'string' && d.ident ? d.ident : authUid, authUid, name: String(d?.name ?? ''), identifiant: String(d?.identifiant ?? ''), role: d?.role === 'admin' || d?.role === 'dechet' ? d.role : 'agent',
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
        setSession({ status: 'blocked', profile: null, message: await keyChanged(user.email)
          ? "Votre mot de passe a été changé par l'administrateur. Déconnectez-vous, puis reconnectez-vous avec le nouveau mot de passe."
          : "Ce compte n'a pas encore de profil dans l'application. Demandez à l'administrateur de créer le compte." });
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

const codeOf = (e: unknown) => (e as { code?: string })?.code;
const KEY = /^[a-z0-9]{8,20}$/;
const newKey = () => [...crypto.getRandomValues(new Uint8Array(12))].map((n) => (n % 36).toString(36)).join('');
/** Clé de connexion d'un identifiant (posée par « Nouveau mot de passe ») ; vide pour un compte qui n'a jamais été changé */
async function loginKey(identifiant: string): Promise<{ cle: string; unsure: boolean }> {
  try {
    const cle = (await getDoc(doc(fb().fs, 'logins', normalizeIdentifiant(identifiant)))).data()?.cle;
    return { cle: typeof cle === 'string' && KEY.test(cle) ? cle : '', unsure: false };
  } catch (e) { return { cle: '', unsure: codeOf(e) !== 'permission-denied' }; }   // refus : règles pas encore publiées, donc aucune clé
}
/** Connexion d'un compte dont l'administrateur a changé le mot de passe depuis ? */
async function keyChanged(email: string | null): Promise<boolean> {
  const [identifiant, old = ''] = (email ?? '').split('@')[0].split('+');
  if (!identifiant) return false;
  const { cle } = await loginKey(identifiant);
  return !!cle && cle !== old;
}

export async function login(identifiant: string, password: string, remember: boolean) {
  const { auth } = fb();
  // IndexedDB, comme au lancement (firebase.ts) : enregistrée ailleurs, la session serait déplacée à l'ouverture
  // d'un deuxième onglet, et le premier se retrouverait déconnecté.
  await setPersistence(auth, remember ? indexedDBLocalPersistence : browserSessionPersistence);
  const k = await loginKey(identifiant);
  try { await signInWithEmailAndPassword(auth, toEmail(identifiant, k.cle), password); } catch (e) {
    // clé illisible faute de réseau : « mot de passe incorrect » serait trompeur
    if (k.unsure && (e as { code?: string }).code === 'auth/invalid-credential') throw new Error('Connexion au serveur impossible. Vérifiez le réseau puis réessayez.');
    throw e;
  }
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

/** Les règles Firestore publiées ne connaissent pas encore les clés de connexion */
export class RulesOutdatedError extends Error { constructor() { super('Les nouvelles règles ne sont pas encore publiées dans Firebase.'); } }
/** « Nouveau mot de passe » est-il possible ? (règles publiées, réseau) — à vérifier avant de créer quoi que ce soit */
export async function checkResetReady(identifiant: string): Promise<void> {
  try { await getDocFromServer(doc(fb().fs, 'logins', normalizeIdentifiant(identifiant))); }
  catch (e) { if (codeOf(e) === 'permission-denied') throw new RulesOutdatedError(); throw new Error('Pas de connexion internet. Réessayez avec du réseau.'); }
}
const closed = (e: unknown) => codeOf(e) === 'auth/admin-restricted-operation' || codeOf(e) === 'auth/operation-not-allowed';

export interface AccountInput { name: string; identifiant: string; password: string; role: Role; zones: string[]; }
/**
 * Crée le compte d'un agent (administrateur seulement).
 * Si la création de comptes est fermée dans Firebase, l'administrateur ajoute d'abord l'utilisateur
 * dans la console avec le même mot de passe : l'application retrouve alors le compte et crée son profil.
 */
export async function createAccount(a: AccountInput): Promise<string> {
  const { fs } = fb();
  const id = normalizeIdentifiant(a.identifiant);
  if (!(await getDocs(query(collection(fs, 'users'), where('identifiant', '==', id), limit(1)))).empty) throw new Error('Cet identifiant est déjà utilisé par un autre compte.');
  const link = await getDoc(doc(fs, 'logins', id)).catch(() => null);   // null : règles pas encore publiées
  let cle = link?.exists() ? newKey() : '';
  const uid = await withSecondaryAuth(async (sec) => {
    const create = async () => (await createUserWithEmailAndPassword(sec, toEmail(id, cle), a.password)).user.uid;
    try { return await create(); } catch (e) {
      if (codeOf(e) === 'auth/email-already-in-use') {
        // ajouté dans la console avec le même mot de passe, ou ancien compte sans profil : nouvelle clé
        try { return (await signInWithEmailAndPassword(sec, toEmail(id, cle), a.password)).user.uid; } catch {
          if (link) { cle = newKey(); return create(); }
          throw new Error("Ce compte existe déjà dans Firebase avec un autre mot de passe. Utilisez le mot de passe donné dans la console, ou supprimez l'utilisateur dans la console puis recommencez.");
        }
      }
      if (closed(e)) throw new SignupClosedError(toEmail(id, cle));
      throw e;
    }
  });
  const existing = await getDoc(doc(fs, 'users', uid));
  if (existing.exists()) throw new Error('Ce compte existe déjà dans l’application.');
  const b = writeBatch(fs);
  b.set(doc(fs, 'users', uid), { name: a.name.trim(), identifiant: id, role: a.role, zones: a.zones, actif: true, createdAt: nowISO() });
  if (cle) b.set(doc(fs, 'logins', id), { cle, at: serverTimestamp() });
  await b.commit();
  return uid;
}

/**
 * Nouveau mot de passe donné par l'administrateur (mot de passe oublié). Firebase ne laisse pas l'application changer celui d'un autre :
 * une nouvelle connexion est créée et le profil y est déplacé en une seule fois, avec la même identité (« ident »).
 * L'agent garde donc son identifiant, ses zones, ses écarts et ses droits dessus ; l'ancien mot de passe ne donne plus accès à rien.
 */
export async function resetPassword(account: Profile, password: string): Promise<void> {
  const { fs } = fb();
  const id = normalizeIdentifiant(account.identifiant);
  await checkResetReady(id);
  const oldRef = doc(fs, 'users', account.authUid ?? account.uid);
  if (!(await getDocFromServer(oldRef)).exists()) throw new Error('Ce compte vient d’être changé. Fermez puis recommencez.');
  const cle = newKey();
  const uid = await withSecondaryAuth(async (sec) => {
    try { return (await createUserWithEmailAndPassword(sec, toEmail(id, cle), password)).user.uid; } catch (e) {
      if (closed(e)) throw new Error('La création de comptes est fermée dans Firebase. Dans la console : Authentication > Paramètres > Actions des utilisateurs, cochez « Activer la création », puis recommencez.');
      throw e;
    }
  });
  const data = (await getDocFromServer(oldRef)).data();
  if (!data) throw new Error('Ce compte vient d’être changé. Fermez puis recommencez.');
  const b = writeBatch(fs);
  b.set(doc(fs, 'users', uid), { ...data, ident: account.uid });
  b.delete(oldRef);
  b.set(doc(fs, 'logins', id), { cle, at: serverTimestamp() });
  await b.commit();
}

export async function updateAccount(account: Profile, patch: Partial<Pick<Profile, 'name' | 'role' | 'zones' | 'actif'>>) {
  const { fs } = fb();
  await updateDoc(doc(fs, 'users', account.authUid ?? account.uid), patch);
}

/** Liste des comptes (administrateur) */
export function watchAccounts(cb: (list: Profile[]) => void): Unsubscribe {
  const { fs } = fb();
  return onSnapshot(collection(fs, 'users'), (s) => cb(s.docs.map((d) => toProfile(d.id, d.data())).sort((x, y) => x.name.localeCompare(y.name, 'fr'))));
}
