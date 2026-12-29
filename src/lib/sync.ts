import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  collection, deleteDoc, doc, getDoc, getDocFromCache, onSnapshot, query, serverTimestamp, setDoc, Timestamp, where,
  type DocumentData, type DocumentReference, type Firestore, type Unsubscribe
} from 'firebase/firestore';
import { db, markRemote, onLocalChange, SYNCED_TABLES, type LocalChange, type SyncedTable } from '../db';
import type { Constat, Deviation, Profile } from '../types';
import { sanitizeConstat } from './constats';
import { sanitizeReclamation } from './reclamations';
import { normalizeSeverity } from './defaults';

/* =====================================================================
   Synchronisation copie locale (Dexie) ↔ Firestore
   - Chaque écriture locale part vers Firestore (file d'attente hors ligne gérée par Firebase).
   - Les modifications des autres appareils arrivent par des écoutes « depuis la dernière synchro »
     (champ syncAt = heure du serveur) : on ne relit pas toute la base à chaque ouverture.
   - Une suppression laisse une trace « deleted » pour que les autres appareils la reçoivent.
   - Les photos ne sont pas copiées d'avance : elles sont lues à la demande puis gardées sur l'appareil.
   ===================================================================== */

export const NO_ZONE = '_none';
const REF_TABLES = ['zones', 'machines', 'operators', 'categories', 'settings'] as const;
const ZONE_TABLES = ['inspections', 'deviations', 'constats', 'reclamations'] as const;
/** Le service déchet ne reçoit que les constats anomalie déchet, avec les zones, les machines et les réglages */
const refTables = () => (profile?.role === 'dechet' ? (['zones', 'machines', 'settings'] as const) : REF_TABLES);
const zoneTables = () => (profile?.role === 'dechet' ? (['reclamations'] as const) : ZONE_TABLES);
const MARGIN_MS = 5 * 60 * 1000;
const zk = (zoneId: string | null | undefined) => zoneId || NO_ZONE;

/* ---------- état visible (indicateur de synchronisation) ---------- */
export interface SyncState { running: boolean; loaded: boolean; pending: number; error: string | null;
  /** Le serveur refuse les constats anomalie déchet : règles Firestore pas encore republiées */
  reclDenied: boolean; }
let sstate: SyncState = { running: false, loaded: false, pending: 0, error: null, reclDenied: false };
const ssubs = new Set<() => void>();
function setSync(p: Partial<SyncState>) { sstate = { ...sstate, ...p }; ssubs.forEach((f) => f()); }
export function getSyncState() { return sstate; }
export function useSyncState(): SyncState {
  return useSyncExternalStore((cb) => { ssubs.add(cb); return () => { ssubs.delete(cb); }; }, () => sstate, () => sstate);
}
type ErrorListener = (msg: string) => void;
const errorListeners = new Set<ErrorListener>();
export function onSyncError(fn: ErrorListener) { errorListeners.add(fn); return () => { errorListeners.delete(fn); }; }
function reportError(msg: string) { setSync({ error: msg }); errorListeners.forEach((f) => f(msg)); }

/* ---------- contexte ---------- */
let fs: Firestore | null = null;
let profile: Profile | null = null;
let refSubs: Unsubscribe[] = [];
const zoneSubs = new Map<string, Unsubscribe[]>();
const loadedKeys = new Map<string, boolean>();

const lsKey = (k: string) => `gw-sync:${profile?.uid ?? '-'}:${k}`;
function getLastSync(k: string): number { try { return Number(localStorage.getItem(lsKey(k)) || 0); } catch { return 0; } }
function setLastSync(k: string, v: number) { try { localStorage.setItem(lsKey(k), String(v)); } catch { /* */ } }
function clearLastSync(prefix: string) {
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k?.startsWith(lsKey(prefix))) localStorage.removeItem(k); } } catch { /* */ }
}

/** Chemin Firestore d'un enregistrement local */
export function remotePath(table: SyncedTable, key: string, obj: any, uid: string): string {
  if ((REF_TABLES as readonly string[]).includes(table)) return `${table}/${key}`;
  if (table === 'rounds') return `users/${uid}/rounds/${key}`;
  return `zones/${zk(obj?.zoneId)}/${table}/${key}`;
}

/* ---------- envoi des écritures locales ---------- */
/* Écritures locales pas encore confirmées, par enregistrement. Tant qu'il y en a, la copie locale fait foi :
   Firestore renvoie en écho les états intermédiaires (création, puis modification…), qui écraseraient la saisie en cours.
   À la confirmation de la dernière, l'enregistrement complet (avec les ajouts des autres agents) est relu. */
const inflight = new Map<string, number>();
let stopping = false;   // déconnexion en cours : plus rien n'est écrit dans la copie locale
const inflightKey = (table: SyncedTable, key: string) => `${table}/${key}`;
async function settled(c: LocalChange, ref: DocumentReference, accepted: boolean) {
  const k = inflightKey(c.table, c.key), n = (inflight.get(k) ?? 1) - 1;
  if (n > 0) { inflight.set(k, n); return; }
  inflight.delete(k);
  const who = profile?.uid;
  if (!who || stopping) return;
  let data: DocumentData | null;
  try { const s = await getDocFromCache(ref); data = s.exists() ? s.data({ serverTimestamps: 'estimate' }) : null; }
  catch { if (accepted || c.op !== 'set') return; data = null; }   // création refusée : l'enregistrement n'existe pas sur le serveur
  if (stopping || profile?.uid !== who) return;
  try { await applyRemote(c.table, [{ id: c.key, data }]); } catch (e) { console.error('sync', c.table, e); }
}
function push(c: LocalChange) {
  if (!fs || !profile) return;
  const ref = doc(fs, remotePath(c.table, c.key, c.obj, profile.uid));
  const meta = { syncAt: serverTimestamp(), by: profile.authUid ?? profile.uid };
  let w: Promise<void> | null = null;
  if (c.table === 'photos') {
    if (c.op === 'delete') w = deleteDoc(ref);
    else if (c.op === 'set') w = setDoc(ref, {
      id: c.key, dataUrl: c.obj.dataUrl, createdAt: c.obj.createdAt, zoneId: c.obj.zoneId ?? null, createdBy: c.obj.createdBy ?? profile.uid
    });
  } else if (c.op === 'set') w = setDoc(ref, { ...c.obj, ...meta, deleted: false });
  else if (c.op === 'update') {
    const mods: DocumentData = {};
    for (const [k, v] of Object.entries(c.mods ?? {})) mods[k] = v === undefined ? null : v;
    w = setDoc(ref, { ...mods, ...meta }, { merge: true });
  } else w = setDoc(ref, { deleted: true, ...meta }, { merge: true });
  if (!w) return;
  setSync({ pending: sstate.pending + 1 });
  const tracked = c.table !== 'photos';   // les photos ne sont pas écoutées
  if (tracked) { const k = inflightKey(c.table, c.key); inflight.set(k, (inflight.get(k) ?? 0) + 1); }
  let accepted = true;
  w.then(() => { if (sstate.error) setSync({ error: null }); })
    .catch((e) => {
      accepted = false;
      const code = (e as { code?: string })?.code;
      // Photo d'un autre agent laissée en place : sans conséquence, pas de message
      if (c.table === 'photos' && c.op === 'delete') return;
      if (code === 'permission-denied') reportError(c.op === 'delete' ? 'Suppression refusée : droits insuffisants.' : 'Modification refusée par le serveur : droits insuffisants.');
      else reportError('Envoi impossible : ' + ((e as Error)?.message ?? 'erreur'));
    })
    .finally(() => { setSync({ pending: Math.max(0, sstate.pending - 1) }); if (tracked) void settled(c, ref, accepted); });
}

/* ---------- réception ---------- */
const isStr = (v: unknown): v is string => typeof v === 'string';
const isDate = (v: unknown) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** Contrôle d'un document reçu : une donnée mal formée est ignorée */
export function sanitize(table: SyncedTable, id: string, raw: DocumentData): any | null {
  const { syncAt, by, deleted, ...d } = raw; void syncAt; void by; void deleted;
  if (table === 'settings') return { key: id, value: d.value };
  const r: any = { ...d, id };
  // listes d'opérateurs et de participants : textes seulement
  for (const k of ['operatorIds', 'operatorNames', 'participants']) if (k in r) r[k] = Array.isArray(r[k]) ? r[k].filter(isStr) : [];
  switch (table) {
    case 'zones': return isStr(r.name) ? r : null;
    case 'machines': return isStr(r.name) ? { code: '', type: 'Autre', description: '', active: true, zoneId: null, ...r } : null;
    case 'operators': return isStr(r.name) ? { matricule: '', zoneId: null, active: true, ...r, machineIds: Array.isArray(r.machineIds) ? r.machineIds.filter(isStr) : [] } : null;
    case 'categories': return isStr(r.name) ? { order: 0, active: true, color: '#64748b', key: null, ...r, templates: Array.isArray(r.templates) ? r.templates.filter(isStr) : [], hidden: Array.isArray(r.hidden) ? r.hidden.filter(isStr) : [] } : null;
    case 'rounds': return isDate(r.date) && isStr(r.shiftId) ? r : null;
    case 'inspections': return isDate(r.date) && isStr(r.machineId) ? r : null;
    case 'deviations': {
      if (!isDate(r.date) || !isStr(r.machineId) || !isStr(r.categoryId) || !isStr(r.inspectionId) || !isStr(r.title)) return null;
      return { ...r, severity: normalizeSeverity(r.severity), status: r.status === 'resolu' ? 'resolu' : 'en_cours' };
    }
    case 'constats': return sanitizeConstat(r);
    case 'reclamations': return sanitizeReclamation(r);
    case 'photos': return isStr(r.dataUrl) && r.dataUrl.startsWith('data:image/') ? r : null;
  }
  return null;
}

async function applyRemote(table: SyncedTable, items: { id: string; data: DocumentData | null }[]) {
  if (!items.length) return;
  const t = db.table(table);
  await db.transaction('rw', t, async (tx) => {
    markRemote(tx);
    await t.get(items[0].id);   // attend la fin des écritures locales en cours, déjà comptées dans « inflight »
    for (const it of items) {
      if (inflight.has(inflightKey(table, it.id))) continue;
      const rec = it.data && !it.data.deleted ? sanitize(table, it.id, it.data) : null;
      if (rec) await t.put(rec);
      else await t.delete(it.id);
    }
  });
}

function listen(path: string, table: SyncedTable, key: string, after?: () => void): Unsubscribe {
  if (!fs) return () => undefined;
  let unsub: Unsubscribe | null = null;
  let stopped = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let refused = 0;
  loadedKeys.set(key, false);
  const start = () => {
    if (stopped || !fs) return;
    const since = getLastSync(key);
    const col = collection(fs, path);
    const q = since ? query(col, where('syncAt', '>', Timestamp.fromMillis(since - MARGIN_MS))) : col;
    // includeMetadataChanges : sans lui, rien ne signale que le serveur a répondu « rien de nouveau » quand la copie est déjà à jour,
    // et l'application se croirait en synchronisation sans fin.
    unsub = onSnapshot(q, { includeMetadataChanges: true }, async (snap) => {
      const changes = snap.docChanges();
      try {
        await applyRemote(table, changes.map((ch) => ({ id: ch.doc.id, data: ch.type === 'removed' ? null : ch.doc.data({ serverTimestamps: 'estimate' }) })));
      } catch (e) { console.error('sync', table, e); }
      if (!snap.metadata.fromCache) {
        refused = 0;
        if (table === 'reclamations' && sstate.reclDenied) setSync({ reclDenied: false });
        let max = since;
        for (const ch of changes) {
          if (ch.doc.metadata.hasPendingWrites) continue;
          const ts = ch.doc.get('syncAt');
          if (ts instanceof Timestamp) max = Math.max(max, ts.toMillis());
        }
        if (max > since) setLastSync(key, max);
        if (sstate.error && !sstate.pending) setSync({ error: null });
        if (!loadedKeys.get(key)) { loadedKeys.set(key, true); checkLoaded(); }
      }
      after?.();
    }, (err) => {
      // Écoute refusée ou coupée : nouvel essai un peu plus tard (droits pas encore à jour, réseau…)
      console.warn('écoute', path, err.code);
      if (loadedKeys.has(key)) { loadedKeys.set(key, true); checkLoaded(); }
      if (err.code !== 'permission-denied') reportError('Synchronisation interrompue : ' + err.message);
      unsub = null;
      const denied = err.code === 'permission-denied';
      if (denied && table === 'reclamations' && !sstate.reclDenied) setSync({ reclDenied: true });
      // de plus en plus espacé (4 s, 8 s… jusqu'à 2 min) pour ne pas solliciter le serveur sans fin
      if (!stopped) retry = setTimeout(start, denied ? Math.min(4000 * 2 ** refused++, 120000) : 10000);
    });
  };
  start();
  return () => { stopped = true; if (retry) clearTimeout(retry); unsub?.(); };
}
function checkLoaded() { const all = [...loadedKeys.values()].every(Boolean); if (all !== sstate.loaded) setSync({ loaded: all }); }

/* ---------- zones écoutées ---------- */
async function zonesToWatch(): Promise<string[]> {
  if (!profile) return [];
  if (profile.role === 'agent') return [...profile.zones];
  const ids = (await db.zones.toCollection().primaryKeys()) as string[];
  return profile.role === 'admin' ? [...ids, NO_ZONE] : ids;
}
async function refreshZoneListeners() {
  const zs = await zonesToWatch();
  for (const [z, uns] of zoneSubs) {
    if (zs.includes(z)) continue;
    uns.forEach((u) => u()); zoneSubs.delete(z);
    for (const t of ZONE_TABLES) loadedKeys.delete(`z:${z}:${t}`);
    clearLastSync(`z:${z}:`);
  }
  for (const z of zs) {
    if (zoneSubs.has(z)) continue;
    zoneSubs.set(z, zoneTables().map((t) => listen(`zones/${z}/${t}`, t, `z:${z}:${t}`)));
  }
  if (profile?.role === 'agent') await purgeOutside(new Set(zs));
  checkLoaded();
}
/** Retire de l'appareil les saisies des zones qui ne sont plus celles de l'agent */
async function purgeOutside(allowed: Set<string>) {
  await db.transaction('rw', [db.inspections, db.deviations, db.constats, db.reclamations, db.photos], async (tx) => {
    markRemote(tx);
    for (const t of [db.inspections, db.deviations, db.constats, db.reclamations, db.photos] as const) {
      const keys = await (t as any).filter((r: { zoneId?: string | null }) => !allowed.has(zk(r.zoneId))).primaryKeys();
      if (keys.length) await (t as any).bulkDelete(keys);
    }
  });
}

/* ---------- démarrage / arrêt ---------- */
const OWNER_KEY = 'gw-mirror-owner';
/** Vide la copie locale (sans rien supprimer dans Firebase) */
export async function clearMirror() {
  await db.transaction('rw', SYNCED_TABLES.map((t) => db.table(t)), async (tx) => {
    markRemote(tx);
    for (const t of SYNCED_TABLES) await db.table(t).clear();
  });
}

export async function startSync(firestore: Firestore, p: Profile) {
  stopping = false;
  const restart = !profile || profile.uid !== p.uid || profile.role !== p.role;
  const zonesChanged = !!profile && profile.zones.join('|') !== p.zones.join('|');
  fs = firestore; profile = p;
  if (!restart) { if (zonesChanged) await refreshZoneListeners(); return; }
  stopListeners();
  let owner: string | null = null;
  try { owner = localStorage.getItem(OWNER_KEY); } catch { /* */ }
  if (owner !== p.uid) {
    await clearMirror();
    clearLastSync('');
    try { localStorage.setItem(OWNER_KEY, p.uid); } catch { /* */ }
  }
  onLocalChange(push);
  setSync({ running: true, loaded: false, error: null, reclDenied: false });
  for (const t of refTables()) refSubs.push(listen(t, t, `r:${t}`, t === 'zones' && p.role !== 'agent' ? () => { refreshZoneListeners(); } : undefined));
  if (p.role !== 'dechet') refSubs.push(listen(`users/${p.uid}/rounds`, 'rounds', 'u:rounds'));
  await refreshZoneListeners();
}

function stopListeners() {
  refSubs.forEach((u) => u()); refSubs = [];
  for (const uns of zoneSubs.values()) uns.forEach((u) => u());
  zoneSubs.clear(); loadedKeys.clear();
}

/** Déconnexion : arrêt des écoutes ; la copie locale est effacée (appareil partagé) */
export async function stopSync(opts: { clear: boolean }) {
  stopping = true; inflight.clear();
  stopListeners();
  onLocalChange(null);
  if (opts.clear) {
    await clearMirror();
    clearLastSync('');
    try { localStorage.removeItem(OWNER_KEY); } catch { /* */ }
  }
  profile = null;
  setSync({ running: false, loaded: false, pending: 0, error: null, reclDenied: false });
}

/* ---------- photos à la demande ---------- */
const photoRequests = new Map<string, Promise<string | null>>();
export async function getPhoto(id: string | null | undefined, zoneId: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const local = await db.photos.get(id);
  if (local) return local.dataUrl;
  if (!fs || !profile) return null;
  if (!photoRequests.has(id)) {
    photoRequests.set(id, (async () => {
      try {
        const s = await getDoc(doc(fs!, `zones/${zk(zoneId)}/photos/${id}`));
        const rec = s.exists() ? sanitize('photos', id, s.data()) : null;
        if (!rec) return null;
        await db.transaction('rw', db.photos, async (tx) => { markRemote(tx); await db.photos.put(rec); });
        return rec.dataUrl as string;
      } catch { return null; } finally { photoRequests.delete(id); }
    })());
  }
  return photoRequests.get(id)!;
}
/** Photo d'un écart (avant ou après), chargée à la demande */
export function usePhoto(id: string | null | undefined, zoneId: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true; setUrl(null);
    if (id) getPhoto(id, zoneId).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [id, zoneId]);
  return url;
}
/** Charge sur l'appareil toutes les photos des écarts et des constats (avant une sauvegarde complète) */
export async function fetchPhotos(devs: Deviation[], constats: Pick<Constat, 'photoIds' | 'zoneId'>[] = [], onProgress?: (done: number, total: number) => void) {
  const list = [...devs.flatMap((d) => [d.photoId, d.afterPhotoId].filter(Boolean).map((p) => ({ id: p as string, zoneId: d.zoneId }))),
    ...constats.flatMap((c) => c.photoIds.map((id) => ({ id, zoneId: c.zoneId })))];
  let done = 0;
  for (const p of list) { await getPhoto(p.id, p.zoneId); onProgress?.(++done, list.length); }
}
