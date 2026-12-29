import Dexie, { type Table, type Transaction } from 'dexie';
import type { Zone, Machine, Operator, Category, Round, Inspection, Deviation, Photo, Setting, Constat, Reclamation } from './types';
import { normalizeSeverity } from './lib/defaults';

/* ---------- Copie locale synchronisée avec Firebase ----------
   L'application lit et écrit dans cette base locale (rapide, utilisable hors réseau).
   Chaque écriture locale est transmise au module de synchronisation (envoi vers Firestore) ;
   les données reçues de Firestore sont écrites dans une transaction « distante » qui n'est pas renvoyée. */
export const SYNCED_TABLES = ['zones', 'machines', 'operators', 'categories', 'rounds', 'inspections', 'deviations', 'constats', 'reclamations', 'photos', 'settings'] as const;
export type SyncedTable = typeof SYNCED_TABLES[number];
export interface LocalChange { table: SyncedTable; op: 'set' | 'update' | 'delete'; key: string; obj: any; mods?: Record<string, unknown>; }
let changeHandler: ((c: LocalChange) => void) | null = null;
/** Le module de synchronisation reçoit ici chaque écriture locale, une fois la transaction validée */
export function onLocalChange(fn: ((c: LocalChange) => void) | null) { changeHandler = fn; }
/** Marque une transaction comme venant du serveur : ses écritures ne sont pas renvoyées */
export function markRemote(tx: Transaction) { (tx as any).__remote = true; }
const isRemote = (tx: Transaction | undefined) => !!(tx as any)?.__remote;
/** Paramètres propres à l'appareil, jamais envoyés */
export const LOCAL_SETTINGS = new Set(['lastBackupAt']);

export class TdlDB extends Dexie {
  zones!: Table<Zone, string>;
  machines!: Table<Machine, string>;
  operators!: Table<Operator, string>;
  categories!: Table<Category, string>;
  rounds!: Table<Round, string>;
  inspections!: Table<Inspection, string>;
  deviations!: Table<Deviation, string>;
  constats!: Table<Constat, string>;
  reclamations!: Table<Reclamation, string>;
  photos!: Table<Photo, string>;
  settings!: Table<Setting, string>;

  constructor() {
    super('gemba-walk-online');
    this.version(1).stores({
      zones: 'id, name',
      machines: 'id, code, name, zoneId, active',
      operators: 'id, name, machineId, zoneId, active',
      categories: 'id, order, active',
      rounds: 'id, date, shiftId, status',
      inspections: 'id, roundId, date, shiftId, machineId, operatorId, [date+shiftId+machineId]',
      deviations: 'id, inspectionId, date, machineId, operatorId, categoryId, severity, status',
      photos: 'id',
      settings: 'key'
    });
    // v2 : sévérité en pourcentage + opérateur affecté à plusieurs machines
    this.version(2).stores({
      operators: 'id, name, *machineIds, zoneId, active'
    }).upgrade(async (tx) => {
      await tx.table('deviations').toCollection().modify((d: any) => { d.severity = normalizeSeverity(d.severity); });
      await tx.table('operators').toCollection().modify((o: any) => { o.machineIds = o.machineIds ?? (o.machineId ? [o.machineId] : []); delete o.machineId; });
    });
    // v3 : constats d'anomalie (déchets)
    this.version(3).stores({ constats: 'id, date, machineId, status' });
    // v4 : réclamations déchets (constat anomalie déchet)
    this.version(4).stores({ reclamations: 'id, date, zoneId, statut' });
    // Pas de données initiales ici : les catégories par défaut sont créées une seule fois
    // dans Firebase à la première installation, puis reçus par chaque appareil.
    for (const name of SYNCED_TABLES) {
      const table = this.table(name);
      const pk = name === 'settings' ? 'key' : 'id';
      const emit = (tx: Transaction, c: LocalChange) => {
        if (name === 'settings' && LOCAL_SETTINGS.has(c.key)) return;
        // File d'attente par transaction, envoyée dans l'ordre des écritures : Dexie appelle les abonnés
        // « complete » du dernier au premier, une création suivie d'une modification partirait à l'envers.
        let root: any = tx;
        while (root.parent) root = root.parent;
        if (!root.__changes) {
          const queue: LocalChange[] = (root.__changes = []);
          root.on('complete', () => { for (const x of queue) changeHandler?.(x); });
        }
        root.__changes.push(c);
      };
      table.hook('creating', function (primKey, obj, tx) {
        if (isRemote(tx) || !changeHandler) return;
        emit(tx, { table: name, op: 'set', key: String(primKey ?? obj[pk]), obj: { ...obj } });
      });
      table.hook('updating', function (mods, primKey, obj, tx) {
        if (isRemote(tx) || !changeHandler) return;
        const next: any = { ...obj };
        const real: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(mods)) {
          if (v === undefined) delete next[k]; else next[k] = v;
          // Dexie signale toute liste comme modifiée, même identique : ne pas renvoyer une copie peut-être périmée
          if (typeof v === 'object' && v !== null && JSON.stringify(v) === JSON.stringify((obj as any)[k])) continue;
          real[k] = v;
        }
        if (Object.keys(real).length) emit(tx, { table: name, op: 'update', key: String(primKey), obj: next, mods: real });
      });
      table.hook('deleting', function (primKey, obj, tx) {
        if (isRemote(tx) || !changeHandler) return;
        emit(tx, { table: name, op: 'delete', key: String(primKey), obj: obj ? { ...obj } : { [pk]: primKey } });
      });
    }
  }
}

export const db = new TdlDB();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}
export async function setSetting(key: string, value: unknown) { await db.settings.put({ key, value }); }


/** Demande au navigateur de ne pas effacer les données (stockage persistant) */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch { /* ignore */ }
  return false;
}
