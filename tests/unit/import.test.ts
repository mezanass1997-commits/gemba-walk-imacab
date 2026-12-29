import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../src/db';
import { resetAllData } from '../../src/lib/backup';
import { parseBaseRows, planImport, applyImport, guessType } from '../../src/lib/importBase';
import { normalizeSeverity } from '../../src/lib/defaults';

// Même structure que la base fournie : titre, en-tête, une ligne par opérateur et par machine
const TABLE = [
  ['Base globale du personnel', null, null, null],
  ['Zone', 'Machine', 'Matricule', 'Nom'],
  ['ZONE-A', 'ARMEUSE', 101, 'ALPHA. A'],
  ['ZONE-A', 'ARMEUSE', 102, 'BETA. B'],
  ['ZONE-A', 'ARMEUSE2', 101, 'ALPHA. A'],      // même opérateur sur 2 machines
  ['ZONE-A', 'CHEF_EQP_1', 103, 'GAMMA. C'],
  ['ZONE-B', 'CHEF_EQP_1', 104, 'DELTA. D'],     // même nom de machine dans une autre zone
  ['ZONE-B', 'TROESTER', 105, 'EPSILON. E'],
  [null, null, null, null],
  ['ZONE-B', 'TROESTER', null, null]            // sans nom : la machine compte quand même
];

beforeEach(async () => { await db.open(); await resetAllData(); });

describe('import de la base Excel', () => {
  it('lit l’en-tête et les lignes', () => {
    const p = parseBaseRows(TABLE);
    expect(p.headerFound).toBe(true);
    expect(p.rows.length).toBe(7);
    // noms et matricules jamais lus
    expect(p.rows[0]).toEqual({ zone: 'ZONE-A', machine: 'ARMEUSE' }); expect(JSON.stringify(p.rows)).not.toMatch(/ALPHA|101/);
    expect(parseBaseRows([['Zone', 'Machine'], ['A', 'M1'], ['A', null]])).toMatchObject({ headerFound: true, ignored: 1, rows: [{ zone: 'A', machine: 'M1' }] });
  });
  it('refuse un fichier sans en-tête', () => {
    expect(parseBaseRows([['a', 'b'], ['c', 'd']]).headerFound).toBe(false);
  });
  it('crée zones et machines (par zone), aucun opérateur ; ré-import sans doublon', async () => {
    const rows = parseBaseRows(TABLE).rows;
    const plan = planImport(rows, { zones: [], machines: [] });
    expect(plan.summary).toEqual({ zones: 2, machines: 5, existingMachines: 0 });
    await applyImport(plan);
    expect((await db.machines.where('name').equals('CHEF_EQP_1').toArray()).length).toBe(2);
    expect(await db.operators.count()).toBe(0);
    expect(planImport(rows, { zones: await db.zones.toArray(), machines: await db.machines.toArray() }).summary).toEqual({ zones: 0, machines: 0, existingMachines: 5 });
  });
  it('déduit le type de machine', () => {
    expect(guessType('ARMEUSE5')).toBe('Armure');
    expect(guessType('TROESTER3')).toBe('Extrudeuse');
    expect(guessType('CH.ELEVATEUR')).toBe('Chariot élévateur');
    expect(guessType('DR TWISTER 2')).toBe('Torsadeuse');
    expect(guessType('RL1600')).toBe('Autre');
  });
  it('sévérité : conversion des anciennes valeurs', () => {
    expect(normalizeSeverity('faible')).toBe('25');
    expect(normalizeSeverity('critique')).toBe('100');
    expect(normalizeSeverity('75')).toBe('75');
    expect(normalizeSeverity(60)).toBe('50');
  });
});
