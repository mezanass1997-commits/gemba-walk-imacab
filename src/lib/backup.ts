import { db } from '../db';
import { allowedZones } from './session';
import { sanitizeConstat } from './constats';
import { sanitizeReclamation } from './reclamations';
import { DEFAULT_CATEGORIES, normalizeSeverity } from './defaults';

export const BACKUP_APP = 'tour-de-ligne';
export const BACKUP_VERSION = 1;
export const TABLES = ['zones', 'machines', 'operators', 'categories', 'rounds', 'inspections', 'deviations', 'constats', 'reclamations', 'photos', 'settings'] as const;
export type TableName = typeof TABLES[number];
export type BackupData = Record<TableName, any[]>;
export interface Backup { app: string; version: number; exportedAt: string; data: BackupData; }

export const TABLE_LABELS: Record<TableName, string> = {
  zones: 'Zones', machines: 'Machines', operators: 'Opérateurs', categories: 'Catégories', rounds: 'Tours',
  inspections: 'Inspections', deviations: 'Écarts', constats: 'Anciennes fiches déchet', reclamations: 'Constats anomalie déchet', photos: 'Photos', settings: 'Paramètres'
};

export async function buildBackup(): Promise<Backup> {
  const data = {} as BackupData;
  // un agent 5S n'emporte que ses zones (machines, zones, saisies) ; l'administrateur a tout
  const allowed = allowedZones();
  const mine = (t: TableName, r: any) => !allowed || t === 'categories' || t === 'settings' || t === 'rounds' || allowed.has(t === 'zones' ? r.id : r.zoneId);
  for (const t of TABLES) data[t] = (await (db as any)[t].toArray()).filter((r: any) => mine(t, r));
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
}

export interface Validation { ok: boolean; errors: string[]; counts: Partial<Record<TableName, number>>; backup?: Backup; }

const REQUIRED: Partial<Record<TableName, string[]>> = {
  zones: ['id', 'name'],
  machines: ['id', 'name'],
  operators: ['id', 'name'],
  categories: ['id', 'name'],
  inspections: ['id', 'date', 'machineId'],
  deviations: ['id', 'date', 'machineId', 'categoryId', 'inspectionId'],
  constats: ['id', 'date', 'machineName'],
  reclamations: ['id', 'date', 'anomalie'],
  settings: ['key']
};

/** Vérifie la structure d'un fichier de sauvegarde avant toute restauration */
export function validateBackup(raw: unknown): Validation {
  const errors: string[] = [];
  const counts: Partial<Record<TableName, number>> = {};
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Le fichier ne contient pas de données JSON valides.'], counts };
  const b = raw as Partial<Backup>;
  if (b.app !== BACKUP_APP) errors.push("Ce fichier n'est pas une sauvegarde de l'application.");
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION) errors.push('Version de sauvegarde non prise en charge.');
  if (!b.data || typeof b.data !== 'object') { errors.push('Section « data » absente.'); return { ok: false, errors, counts }; }
  for (const t of TABLES) {
    const arr = (b.data as any)[t];
    if (arr === undefined) { (b.data as any)[t] = []; counts[t] = 0; continue; }
    if (!Array.isArray(arr)) { errors.push(`${TABLE_LABELS[t]} : format invalide.`); continue; }
    const req = REQUIRED[t];
    if (req) {
      const bad = arr.findIndex((r) => !r || typeof r !== 'object' || req.some((k) => r[k] === undefined || r[k] === null || r[k] === ''));
      if (bad >= 0) errors.push(`${TABLE_LABELS[t]} : enregistrement n°${bad + 1} incomplet (${req.join(', ')} requis).`);
    }
    counts[t] = arr.length;
  }
  if (!errors.length) {
    // Compatibilité avec les sauvegardes des versions précédentes
    b.data.deviations?.forEach((d: any) => { d.severity = normalizeSeverity(d.severity); if (d.afterPhotoId === undefined) d.afterPhotoId = null; d.status = d.status === 'resolu' ? 'resolu' : 'en_cours'; });
    b.data.operators?.forEach((o: any) => { if (!Array.isArray(o.machineIds)) { o.machineIds = o.machineId ? [o.machineId] : []; delete o.machineId; } });
    b.data.constats = (b.data.constats ?? []).map((c: any) => sanitizeConstat(c)).filter(Boolean);
    b.data.reclamations = (b.data.reclamations ?? []).map((c: any) => sanitizeReclamation(c)).filter(Boolean);
  }
  return { ok: errors.length === 0, errors, counts, backup: errors.length ? undefined : (b as Backup) };
}

export interface RestoreResult { added: number; updated: number; kept: number; }

/**
 * mode « merge » : ajoute les enregistrements absents ; pour un même identifiant,
 *   conserve la version la plus récente (updatedAt) — rien n'est supprimé.
 * mode « replace » : remplace intégralement les données actuelles.
 */
export async function restoreBackup(b: Backup, mode: 'merge' | 'replace'): Promise<RestoreResult> {
  const res: RestoreResult = { added: 0, updated: 0, kept: 0 };
  // Version en ligne : chaque photo est rangée dans la zone de son écart
  const photoZone = new Map<string, string | null>();
  for (const d of b.data.deviations ?? []) {
    if (d.photoId) photoZone.set(d.photoId, d.zoneId ?? null);
    if (d.afterPhotoId) photoZone.set(d.afterPhotoId, d.zoneId ?? null);
  }
  for (const c of b.data.constats ?? []) for (const id of c.photoIds ?? []) photoZone.set(id, c.zoneId ?? null);
  for (const c of b.data.reclamations ?? []) for (const id of [...(c.photosAvant ?? []), ...(c.photosApres ?? [])]) photoZone.set(id, c.zoneId ?? null);
  b = { ...b, data: { ...b.data, photos: (b.data.photos ?? []).map((p: any) => (p.zoneId !== undefined ? p : { ...p, zoneId: photoZone.get(p.id) ?? null })) } };
  const tables = TABLES.map((t) => (db as any)[t]);
  await db.transaction('rw', tables, async () => {
    for (const t of TABLES) {
      const table = (db as any)[t];
      const rows = b.data[t] ?? [];
      if (mode === 'replace') {
        await table.clear();
        await table.bulkPut(rows);
        res.added += rows.length;
        continue;
      }
      const pk = t === 'settings' ? 'key' : 'id';
      for (const row of rows) {
        const cur = await table.get(row[pk]);
        if (!cur) { await table.put(row); res.added++; continue; }
        if (t === 'settings') { res.kept++; continue; }
        if (row.updatedAt && cur.updatedAt && row.updatedAt > cur.updatedAt) { await table.put(row); res.updated++; }
        else res.kept++;
      }
    }
  });
  return res;
}

export async function resetAllData() {
  const tables = TABLES.map((t) => (db as any)[t]);
  await db.transaction('rw', tables, async () => {
    for (const t of TABLES) await (db as any)[t].clear();
  });
  // réinstalle les référentiels par défaut (catégories)
  await db.categories.bulkAdd(DEFAULT_CATEGORIES);
  await db.settings.bulkPut([{ key: 'setupDone', value: false }]);
}
