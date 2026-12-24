import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db, onLocalChange, markRemote, type LocalChange } from '../../src/db';
import { remotePath, sanitize } from '../../src/lib/sync';
import { resetAllData } from '../../src/lib/backup';

let changes: LocalChange[] = [];
beforeEach(async () => { await db.open(); onLocalChange(null); await resetAllData(); changes = []; onLocalChange((c) => changes.push(c)); });
afterEach(() => onLocalChange(null));
const flush = () => new Promise((r) => setTimeout(r, 20));

describe('envoi des écritures locales', () => {
  it('création, modification et suppression sont transmises après validation', async () => {
    await db.machines.add({ id: 'm1', code: 'EXT-01', name: 'Extrudeuse 1', zoneId: 'z1', type: 'Extrudeuse', description: '', active: true, createdAt: '' });
    await db.machines.update('m1', { name: 'Extrudeuse 1 bis' });
    await db.machines.delete('m1');
    await flush();
    expect(changes.map((c) => `${c.table}:${c.op}:${c.key}`)).toEqual(['machines:set:m1', 'machines:update:m1', 'machines:delete:m1']);
    expect(changes[1].mods).toEqual({ name: 'Extrudeuse 1 bis' });
    expect(changes[1].obj.name).toBe('Extrudeuse 1 bis');
  });
  it('plusieurs écritures dans une même transaction : envoyées dans l’ordre (création puis modification)', async () => {
    await db.transaction('rw', db.rounds, db.zones, async () => {
      await db.rounds.put({ id: 'r1', date: '2026-12-24', shiftId: 's', shiftName: 'Matin', status: 'en_cours', startedAt: '', completedAt: null });
      await db.transaction('rw', db.zones, async () => { await db.zones.add({ id: 'z1', name: 'Z', createdAt: '' }); });
      await db.rounds.update('r1', { participants: ['Ali'] });
      await db.rounds.update('r1', { participants: ['Ali', 'Sara'] });
    });
    await flush();
    expect(changes.map((c) => `${c.table}:${c.op}`)).toEqual(['rounds:set', 'zones:set', 'rounds:update', 'rounds:update']);
    expect(changes[3].mods).toEqual({ participants: ['Ali', 'Sara'] });
  });
  it('transaction annulée : rien n’est envoyé', async () => {
    await db.transaction('rw', db.zones, async () => { await db.zones.add({ id: 'z9', name: 'X', createdAt: '' }); throw new Error('stop'); }).catch(() => undefined);
    await flush();
    expect(changes).toEqual([]);
  });
  it('données reçues du serveur : jamais renvoyées', async () => {
    await db.transaction('rw', db.deviations, async (tx) => { markRemote(tx); await db.deviations.put({ id: 'd1' } as any); await db.deviations.delete('d1'); });
    await flush();
    expect(changes).toEqual([]);
  });
  it('paramètres propres à l’appareil : non envoyés', async () => {
    await db.settings.put({ key: 'lastBackupAt', value: 'x' });
    await db.settings.put({ key: 'shifts', value: [] });
    await flush();
    expect(changes.map((c) => c.key)).toEqual(['shifts']);
  });
});

describe('chemins et contrôle des données', () => {
  it('chemins Firestore', () => {
    expect(remotePath('machines', 'm1', {}, 'u')).toBe('machines/m1');
    expect(remotePath('deviations', 'd1', { zoneId: 'z1' }, 'u')).toBe('zones/z1/deviations/d1');
    expect(remotePath('photos', 'p1', { zoneId: null }, 'u')).toBe('zones/_none/photos/p1');
    expect(remotePath('rounds', 'r1', {}, 'u42')).toBe('users/u42/rounds/r1');
  });
  it('document mal formé ignoré, champs techniques retirés', () => {
    expect(sanitize('deviations', 'd1', { date: 'pas une date', title: 'x' })).toBeNull();
    expect(sanitize('photos', 'p1', { dataUrl: 'javascript:alert(1)' })).toBeNull();
    const d = sanitize('deviations', 'd2', { date: '2026-12-21', machineId: 'm', categoryId: 'c', inspectionId: 'i', title: 'T', severity: 'critique', status: '??', syncAt: 1, by: 'u', deleted: false });
    expect(d).toMatchObject({ id: 'd2', severity: '100', status: 'en_cours' });
    expect('syncAt' in d && 'by' in d).toBe(false);
  });
});
