import { db } from '../db';
import type { Machine, Operator, Zone } from '../types';
import { norm, nowISO, uid } from './utils';

/** Une ligne de la base : Zone | Machine | Matricule | Nom */
export interface BaseRow { zone: string; machine: string; matricule: string; name: string; }
export interface ParsedBase { rows: BaseRow[]; ignored: number; headerFound: boolean; }

const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Repère la ligne d'en-tête (Zone, Machine, Matricule, Nom) puis lit les lignes suivantes */
export function parseBaseRows(table: unknown[][]): ParsedBase {
  let h = -1; let col = { zone: -1, machine: -1, matricule: -1, name: -1 };
  for (let i = 0; i < Math.min(table.length, 30) && h < 0; i++) {
    const cells = (table[i] ?? []).map((c) => norm(clean(c)));
    const find = (...keys: string[]) => cells.findIndex((c) => keys.some((k) => c === k || c.startsWith(k)));
    const c = { zone: find('zone', 'secteur', 'atelier'), machine: find('machine', 'poste'), matricule: find('matricule', 'mat'), name: find('nom', 'operateur', 'personnel', 'nom et prenom') };
    if (c.machine >= 0 && c.name >= 0) { h = i; col = c; }
  }
  if (h < 0) return { rows: [], ignored: 0, headerFound: false };
  const rows: BaseRow[] = []; let ignored = 0;
  for (const r of table.slice(h + 1)) {
    const get = (k: number) => (k >= 0 ? clean(r?.[k]) : '');
    const row = { zone: get(col.zone), machine: get(col.machine), matricule: get(col.matricule).replace(/\.0$/, ''), name: get(col.name) };
    if (!row.zone && !row.machine && !row.name && !row.matricule) continue;   // ligne vide
    if (!row.machine || (!row.name && !row.matricule)) { ignored++; continue; }
    rows.push(row);
  }
  return { rows, ignored, headerFound: true };
}

/** Type de machine déduit du nom (modifiable ensuite dans l'application) */
export function guessType(name: string): string {
  const n = norm(name);
  if (/elev/.test(n)) return 'Chariot élévateur';
  if (/chef/.test(n)) return "Chef d'équipe";
  if (/armeu|armure/.test(n)) return 'Armure';
  if (/gaine/.test(n)) return 'Gaineuse';
  if (/troester|monosil|extru/.test(n)) return 'Extrudeuse';
  if (/twist|torsad/.test(n)) return 'Torsadeuse';
  if (/survid/.test(n)) return 'Survideuse';
  if (/cortinovis|cableu/.test(n)) return 'Câbleuse';
  if (/devid/.test(n)) return 'Dévidage';
  if (/tref/.test(n)) return 'Tréfileuse';
  if (/ruban/.test(n)) return 'Rubanage';
  return 'Autre';
}

export interface ImportPlan {
  zones: Zone[];
  machines: Machine[];
  operators: Operator[];
  operatorUpdates: { id: string; machineIds: string[]; zoneId: string | null }[];
  summary: { zones: number; machines: number; operators: number; updatedOperators: number; existingMachines: number; existingOperators: number };
}

/**
 * Calcule ce qu'il faut ajouter sans rien supprimer :
 * zones par nom, machines par (zone + nom), opérateurs par matricule (sinon par nom).
 * Un opérateur présent sur plusieurs machines est affecté à toutes.
 */
export function planImport(rows: BaseRow[], existing: { zones: Zone[]; machines: Machine[]; operators: Operator[] }): ImportPlan {
  const now = nowISO();
  const zones = new Map(existing.zones.map((z) => [norm(z.name), z]));
  const newZones: Zone[] = [];
  const zoneFor = (name: string): Zone | null => {
    if (!name) return null;
    let z = zones.get(norm(name));
    if (!z) { z = { id: uid(), name, createdAt: now }; zones.set(norm(name), z); newZones.push(z); }
    return z;
  };
  const mKey = (zoneId: string | null, name: string) => `${zoneId ?? ''}|${norm(name)}`;
  const machines = new Map(existing.machines.map((m) => [mKey(m.zoneId, m.name), m]));
  const newMachines: Machine[] = []; const seenExistingM = new Set<string>();
  const machineFor = (zone: Zone | null, name: string): Machine => {
    const k = mKey(zone?.id ?? null, name);
    let m = machines.get(k);
    if (!m) { m = { id: uid(), code: '', name, zoneId: zone?.id ?? null, type: guessType(name), description: '', active: true, createdAt: now }; machines.set(k, m); newMachines.push(m); }
    else if (!newMachines.includes(m)) seenExistingM.add(m.id);
    return m;
  };
  const opKey = (mat: string, name: string) => (mat ? `M:${norm(mat)}` : `N:${norm(name)}`);
  const ops = new Map<string, Operator>();
  existing.operators.forEach((o) => { ops.set(opKey(o.matricule, o.name), o); if (o.matricule) ops.set(opKey('', o.name), ops.get(opKey('', o.name)) ?? o); });
  const newOps: Operator[] = [];
  const updates = new Map<string, { id: string; machineIds: string[]; zoneId: string | null }>();
  const touched = new Set<string>();
  for (const r of rows) {
    const z = zoneFor(r.zone);
    const m = machineFor(z, r.machine);
    let o = ops.get(opKey(r.matricule, r.name));
    if (!o) {
      o = { id: uid(), name: r.name || `Matricule ${r.matricule}`, matricule: r.matricule, machineIds: [], zoneId: z?.id ?? null, active: true, createdAt: now };
      ops.set(opKey(r.matricule, r.name), o);
      newOps.push(o);
    }
    if (newOps.includes(o)) {
      if (!o.machineIds.includes(m.id)) o.machineIds.push(m.id);
    } else {
      touched.add(o.id);
      const u = updates.get(o.id) ?? { id: o.id, machineIds: [...(o.machineIds ?? [])], zoneId: o.zoneId ?? z?.id ?? null };
      if (!u.machineIds.includes(m.id)) { u.machineIds.push(m.id); updates.set(o.id, u); }
    }
  }
  const realUpdates = [...updates.values()];
  return {
    zones: newZones, machines: newMachines, operators: newOps, operatorUpdates: realUpdates,
    summary: { zones: newZones.length, machines: newMachines.length, operators: newOps.length, updatedOperators: realUpdates.length,
      existingMachines: seenExistingM.size, existingOperators: touched.size }
  };
}

export async function applyImport(plan: ImportPlan) {
  await db.transaction('rw', db.zones, db.machines, db.operators, async () => {
    await db.zones.bulkAdd(plan.zones);
    await db.machines.bulkAdd(plan.machines);
    await db.operators.bulkAdd(plan.operators);
    for (const u of plan.operatorUpdates) await db.operators.update(u.id, { machineIds: u.machineIds, zoneId: u.zoneId });
  });
}

/** Lit la première feuille d'un fichier .xlsx contenant un en-tête reconnu */
export async function readBaseFile(file: File): Promise<ParsedBase> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  let best: ParsedBase = { rows: [], ignored: 0, headerFound: false };
  wb.eachSheet((ws) => {
    if (best.rows.length) return;
    const table: unknown[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, i) => {
      const vals: unknown[] = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => { vals[c - 1] = cell.text; });
      table[i - 1] = vals;
    });
    const p = parseBaseRows(table.map((r) => r ?? []));
    if (p.rows.length > best.rows.length || (!best.headerFound && p.headerFound)) best = p;
  });
  return best;
}
