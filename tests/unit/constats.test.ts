import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../src/db';
import { buildBackup, resetAllData, restoreBackup, validateBackup } from '../../src/lib/backup';
import { kg, sanitizeConstat, typesText } from '../../src/lib/constats';

beforeEach(async () => { await db.open(); await resetAllData(); });
describe('anciennes fiches déchet (lecture seulement)', () => {
  it('textes, données mal formées', () => {
    expect(kg(null)).toBe('—'); expect(typesText({ types: ['PVC', 'Autre'], typeAutre: 'Mélange' })).toBe('PVC, Mélange');
    expect(sanitizeConstat({ id: 'x', date: 'hier', machineName: 'M' })).toBeNull();
    const c = sanitizeConstat({ id: 'x', date: '2026-12-26', machineName: 'M', quantite: '12', actions: [null, { action: 'A', etat: '?' }], photoIds: 'non', status: '??', evil: 1 })!;
    expect(c).toMatchObject({ quantite: null, photoIds: [], status: 'en_cours', posNum: ['', '', ''] }); expect(c.actions).toHaveLength(1); expect('evil' in c).toBe(false);
  });
  it('gardées dans les sauvegardes, avec leurs photos', async () => {
    await db.photos.add({ id: 'p', dataUrl: 'data:image/jpeg;base64,A', createdAt: '', zoneId: 'z1' } as never); await db.constats.add(sanitizeConstat({ id: 'c', date: '2026-12-26', machineName: 'M', zoneId: 'z1', description: 'Purge', photoIds: ['p'] })!);
    const b = JSON.parse(JSON.stringify(await buildBackup())); b.data.photos.forEach((p: any) => { delete p.zoneId; }); await resetAllData();
    const v = validateBackup(b); expect(v.ok).toBe(true); await restoreBackup(v.backup!, 'merge'); expect((await db.constats.get('c'))!.description).toBe('Purge'); expect((await db.photos.get('p'))!.zoneId).toBe('z1');
    delete b.data.constats; delete b.data.reclamations; expect(validateBackup(b).ok).toBe(true);
  });
});
