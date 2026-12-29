import { db } from '../db';
import type { Machine, Zone } from '../types';
import { norm, nowISO, uid } from './utils';

/** Une ligne de la base : Zone | Machine. Les autres colonnes (matricule, nom…) ne sont pas lues. */
export interface BaseRow { zone: string; machine: string; }
export interface ParsedBase { rows: BaseRow[]; ignored: number; headerFound: boolean; }

const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Repère la ligne d'en-tête (Zone, Machine) puis lit les lignes suivantes */
export function parseBaseRows(table: unknown[][]): ParsedBase {
  let h = -1; let col = { zone: -1, machine: -1 };
  for (let i = 0; i < Math.min(table.length, 30) && h < 0; i++) {
    const cells = (table[i] ?? []).map((c) => norm(clean(c)));
    const find = (...keys: string[]) => cells.findIndex((c) => keys.some((k) => c === k || c.startsWith(k)));
    const c = { zone: find('zone', 'secteur', 'atelier'), machine: find('machine', 'poste') };
    if (c.machine >= 0 && c.zone >= 0) { h = i; col = c; }
  }
  if (h < 0) return { rows: [], ignored: 0, headerFound: false };
  const rows: BaseRow[] = []; let ignored = 0;
  for (const r of table.slice(h + 1)) {
    const row = { zone: clean(r?.[col.zone]), machine: clean(r?.[col.machine]) };
    if (!row.zone && !row.machine) continue;   // ligne vide
    if (!row.machine) { ignored++; continue; }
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

export interface ImportPlan { zones: Zone[]; machines: Machine[]; summary: { zones: number; machines: number; existingMachines: number }; }

/** Calcule ce qu'il faut ajouter, sans rien supprimer : zones par nom, machines par (zone + nom) */
export function planImport(rows: BaseRow[], existing: { zones: Zone[]; machines: Machine[] }): ImportPlan {
  const now = nowISO();
  const zones = new Map(existing.zones.map((z) => [norm(z.name), z]));
  const newZones: Zone[] = [], newMachines: Machine[] = [];
  const key = (zoneId: string | null, name: string) => `${zoneId ?? ''}|${norm(name)}`;
  const machines = new Map(existing.machines.map((m) => [key(m.zoneId, m.name), m]));
  const seen = new Set<string>();
  for (const r of rows) {
    let z = r.zone ? zones.get(norm(r.zone)) : undefined;
    if (r.zone && !z) { z = { id: uid(), name: r.zone, createdAt: now }; zones.set(norm(r.zone), z); newZones.push(z); }
    const k = key(z?.id ?? null, r.machine), m = machines.get(k);
    if (m) { if (!newMachines.includes(m)) seen.add(m.id); continue; }
    const n: Machine = { id: uid(), code: '', name: r.machine, zoneId: z?.id ?? null, type: guessType(r.machine), description: '', active: true, createdAt: now };
    machines.set(k, n); newMachines.push(n);
  }
  return { zones: newZones, machines: newMachines, summary: { zones: newZones.length, machines: newMachines.length, existingMachines: seen.size } };
}

export async function applyImport(plan: ImportPlan) {
  await db.transaction('rw', db.zones, db.machines, async () => { await db.zones.bulkAdd(plan.zones); await db.machines.bulkAdd(plan.machines); });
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
