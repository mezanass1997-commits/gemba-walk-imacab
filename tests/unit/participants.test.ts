import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { db } from '../../src/db';
import { resetAllData } from '../../src/lib/backup';
import { DEFAULT_SHIFTS } from '../../src/lib/defaults';
import { addParticipants, getOrCreateInspection, removeParticipant, roundId, saveMachine, saveZone, tourParticipants } from '../../src/lib/repo';
import { cleanNames, parseNames, participantsText, participantStats } from '../../src/lib/participants';
import { setSession } from '../../src/lib/session';
import type { Profile } from '../../src/types';

const D = '2026-12-24', S = DEFAULT_SHIFTS[0], S2 = DEFAULT_SHIFTS[1];
beforeEach(async () => { await db.open(); await resetAllData(); });
afterEach(() => setSession({ profile: null }));
const insps = (date = D, sh = S.id) => db.inspections.where('date').equals(date).filter((i) => i.shiftId === sh).toArray();

describe('participants de la tour', () => {
  it('saisie : séparateurs, espaces, doublons sans accents ni majuscules', () => {
    expect(parseNames(' Ali  Benali – Maintenance, Sara ; ALI benali – maintenance\n\nHélène, helene ')).toEqual(['Ali Benali – Maintenance', 'Sara', 'Hélène']);
    expect(cleanNames([null, 3, '', 'x'.repeat(200)])[0]).toHaveLength(80);
  });

  it('notés avant la première machine, puis recopiés sur les fiches ; ajout et retrait sur toute la tour', async () => {
    const z = await saveZone('EXT');
    const m1 = (await db.machines.get(await saveMachine({ name: 'M1', zoneId: z })))!, m2 = (await db.machines.get(await saveMachine({ name: 'M2', zoneId: z })))!;
    await addParticipants(D, S, ['Ali', 'Sara']);
    expect(tourParticipants([], await db.rounds.get(roundId(D, S.id)))).toEqual(['Ali', 'Sara']);
    const i1 = await getOrCreateInspection(D, S, m1, null);
    expect(i1.participants).toEqual(['Ali', 'Sara']);
    await addParticipants(D, S, ['Hamid', 'ali']);
    expect((await db.inspections.get(i1.id))!.participants).toEqual(['Ali', 'Sara', 'Hamid']);
    await removeParticipant(D, S, 'sara');
    const i2 = await getOrCreateInspection(D, S, m2, null);
    expect(i2.participants).toEqual(['Ali', 'Hamid']);
    // un autre poste n'est pas touché
    const other = await getOrCreateInspection(D, S2, m1, null);
    expect(other.participants).toEqual([]);
    // retirer tout le monde
    await removeParticipant(D, S, 'Ali'); await removeParticipant(D, S, 'Hamid');
    expect(tourParticipants(await insps(), await db.rounds.get(roundId(D, S.id)))).toEqual([]);
  });

  it('un collègue de la zone reprend la liste, sans mélanger avec une autre zone', async () => {
    const zA = await saveZone('A'), zB = await saveZone('B');
    const a1 = (await db.machines.get(await saveMachine({ name: 'A1', zoneId: zA })))!, a2 = (await db.machines.get(await saveMachine({ name: 'A2', zoneId: zA })))!, b1 = (await db.machines.get(await saveMachine({ name: 'B1', zoneId: zB })))!;
    await addParticipants(D, S, ['Ali']);
    await getOrCreateInspection(D, S, a1, null);
    await db.rounds.clear(); // autre compte : il n'a pas la tour du premier, seulement les fiches de la zone
    setSession({ profile: { uid: 'u2', name: 'Agent 2', identifiant: 'a2', role: 'agent', zones: [zA], actif: true } as Profile });
    expect((await getOrCreateInspection(D, S, a2, null)).participants).toEqual(['Ali']);
    expect((await getOrCreateInspection(D, S, b1, null)).participants).toEqual([]);
  });

  it('présence par personne pour les rapports', () => {
    const l = [{ date: D, shiftId: 'a', participants: ['Ali', 'Sara'] }, { date: D, shiftId: 'a', participants: ['Ali'] }, { date: '2026-12-23', shiftId: 'a', participants: ['ali'] }, { date: '2026-12-22', shiftId: 'a' }];
    expect(participantStats(l)).toEqual([{ name: 'Ali', tours: 2 }, { name: 'Sara', tours: 1 }]);
    expect(participantsText(l)).toBe('Ali (2 tours), Sara (1 tour)');
    expect(participantsText(l.slice(0, 2))).toBe('Ali, Sara');
    expect(participantsText(l, 1)).toBe('Ali (2 tours) et 1 autre(s)');
    expect(participantsText([])).toBe('');
  });
});
