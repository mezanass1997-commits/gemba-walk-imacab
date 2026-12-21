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
  ['ZONE-B', 'TROESTER', null, null]            // incomplète → ignorée
];

beforeEach(async () => { await db.open(); await resetAllData(); });

describe('import de la base Excel', () => {
  it('lit l’en-tête et les lignes', () => {
    const p = parseBaseRows(TABLE);
    expect(p.headerFound).toBe(true);
    expect(p.rows.length).toBe(6);
    expect(p.ignored).toBe(1);
    expect(p.rows[0]).toEqual({ zone: 'ZONE-A', machine: 'ARMEUSE', matricule: '101', name: 'ALPHA. A' });
  });
  it('refuse un fichier sans en-tête', () => {
    expect(parseBaseRows([['a', 'b'], ['c', 'd']]).headerFound).toBe(false);
  });
  it('crée zones, machines (par zone) et opérateurs multi-machines ; ré-import sans doublon', async () => {
    const rows = parseBaseRows(TABLE).rows;
    const empty = { zones: [], machines: [], operators: [] };
    const plan = planImport(rows, empty);
    expect(plan.summary).toMatchObject({ zones: 2, machines: 5, operators: 5 });
    await applyImport(plan);
    const alpha = (await db.operators.toArray()).find((o) => o.matricule === '101')!;
    expect(alpha.machineIds.length).toBe(2);
    expect((await db.machines.where('name').equals('CHEF_EQP_1').toArray()).length).toBe(2);
    // l'index multi-entrées retrouve les opérateurs d'une machine
    const arm = (await db.machines.where('name').equals('ARMEUSE').first())!;
    expect((await db.operators.where('machineIds').equals(arm.id).toArray()).map((o) => o.name).sort()).toEqual(['ALPHA. A', 'BETA. B']);

    const again = planImport(rows, { zones: await db.zones.toArray(), machines: await db.machines.toArray(), operators: await db.operators.toArray() });
    expect(again.summary).toMatchObject({ zones: 0, machines: 0, operators: 0, updatedOperators: 0 });

    // nouvelle affectation d'un opérateur existant
    const more = planImport([{ zone: 'ZONE-B', machine: 'TROESTER', matricule: '101', name: 'ALPHA. A' }],
      { zones: await db.zones.toArray(), machines: await db.machines.toArray(), operators: await db.operators.toArray() });
    expect(more.summary).toMatchObject({ operators: 0, updatedOperators: 1 });
    await applyImport(more);
    expect((await db.operators.get(alpha.id))!.machineIds.length).toBe(3);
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
