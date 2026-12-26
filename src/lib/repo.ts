import type { Table } from 'dexie';
import { db } from '../db';
import type { Category, Deviation, Inspection, Machine, Operator, Round, Shift, Zone } from '../types';
import { nowISO, today, uid } from './utils';
import { currentActor } from './session';
import { HEBDO, isHebdo, weekKey } from './hebdo';
import { opIdsOf, operatorFields } from './operators';
import { addNames, cleanNames, participantsOf, removeName } from './participants';

/** Identifiant fixe d'une inspection : deux agents qui ouvrent la même machine au même poste partagent la même fiche */
export const inspectionId = (date: string, shiftId: string, machineId: string) => `${date}_${shiftId}_${machineId}`.replace(/\//g, '-');

/** Numéro suivant : EC-20261226-001, ou EC-2026S52-001 pour la tour hebdomadaire */
export async function nextRef(prefix: 'INS' | 'EC' | 'CA', date: string, shiftId = ''): Promise<string> {
  const base = `${prefix}-${shiftId === HEBDO.id ? weekKey(date).replace('-', '') : date.replace(/-/g, '')}-`;
  const table: Table<any, string> = prefix === 'INS' ? db.inspections : prefix === 'CA' ? db.constats : db.deviations;
  const sameDay = await table.where('date').equals(date).toArray();
  let max = 0;
  for (const r of sameDay as { ref: string }[]) {
    if (r.ref?.startsWith(base)) max = Math.max(max, parseInt(r.ref.slice(base.length), 10) || 0);
  }
  return base + String(max + 1).padStart(3, '0');
}

export const roundId = (date: string, shiftId: string) => `${date}|${shiftId}`;

export async function ensureRound(date: string, shift: Shift): Promise<Round> {
  const id = roundId(date, shift.id);
  const existing = await db.rounds.get(id);
  if (existing) return existing;
  const r: Round = { id, date, shiftId: shift.id, shiftName: shift.name, status: 'en_cours', startedAt: nowISO(), completedAt: null };
  await db.rounds.put(r);
  return r;
}

export async function setRoundStatus(id: string, status: Round['status']) {
  await db.rounds.update(id, { status, completedAt: status === 'terminee' ? nowISO() : null });
}

/** Ajoute ou retire des participants : sur la tour, et sur toutes ses fiches d'inspection visibles par l'utilisateur */
async function changeParticipants(date: string, shift: Shift, change: (cur: string[] | undefined) => string[]) {
  await db.transaction('rw', db.rounds, db.inspections, async () => {
    const r = await ensureRound(date, shift);
    await db.rounds.update(r.id, { participants: change(r.participants) });
    const insps = await db.inspections.where('date').equals(date).filter((i) => i.shiftId === shift.id).toArray();
    for (const i of insps) {
      const next = change(i.participants);
      if (next.join('|') !== (i.participants ?? []).join('|')) await db.inspections.update(i.id, { participants: next, updatedAt: nowISO() });
    }
  });
}
export const addParticipants = (date: string, shift: Shift, names: string[]) => changeParticipants(date, shift, (cur) => addNames(cur, names));
export const removeParticipant = (date: string, shift: Shift, name: string) => changeParticipants(date, shift, (cur) => removeName(cur, name));

/** Participants d'une tour : ceux notés sur ses fiches, sinon ceux saisis avant la première machine */
export const tourParticipants = (insps: Inspection[], round: Round | undefined): string[] => {
  const l = participantsOf(insps);
  return l.length ? l : cleanNames(round?.participants ?? []);
};

export async function findInspection(date: string, shiftId: string, machineId: string) {
  return db.inspections.where('[date+shiftId+machineId]').equals([date, shiftId, machineId]).first();
}

/** Opérateurs choisis (un ou plusieurs), dans l'ordre, sans doublon ni opérateur inconnu */
async function loadOps(ids: string[] | string | null): Promise<Operator[]> {
  const list = [...new Set(Array.isArray(ids) ? ids : ids ? [ids] : [])];
  return (await db.operators.bulkGet(list)).filter((o): o is Operator => !!o);
}

export async function getOrCreateInspection(date: string, shift: Shift, machine: Machine, operatorIds: string[] | string | null): Promise<Inspection> {
  return db.transaction('rw', [db.inspections, db.rounds, db.zones, db.operators], async () => {
    const found = await findInspection(date, shift.id, machine.id);
    if (found) return found;
    const round = await ensureRound(date, shift);
    const zone = machine.zoneId ? await db.zones.get(machine.zoneId) : undefined;
    const ops = await loadOps(operatorIds);
    const me = currentActor();
    // participants déjà notés dans cette zone pour la tour, sinon ceux saisis par l'utilisateur
    const sameZone = await db.inspections.where('date').equals(date).filter((i) => i.shiftId === shift.id && i.zoneId === machine.zoneId).toArray();
    const insp: Inspection = {
      id: inspectionId(date, shift.id, machine.id), ref: await nextRef('INS', date, shift.id), roundId: round.id, date, shiftId: shift.id, shiftName: shift.name,
      machineId: machine.id, machineCode: machine.code, machineName: machine.name,
      zoneId: machine.zoneId, zoneName: zone?.name ?? '',
      ...operatorFields(ops), participants: tourParticipants(sameZone, round),
      status: 'en_cours', createdBy: me?.uid ?? null, createdByName: me?.name ?? '', createdAt: nowISO(), updatedAt: nowISO()
    };
    await db.inspections.put(insp);
    return insp;
  });
}

/** Change les opérateurs (un ou plusieurs) pour CETTE inspection et ses écarts (la configuration machine n'est pas modifiée) */
export async function setInspectionOperators(inspectionId: string, operatorIds: string[]) {
  const ops = await loadOps(operatorIds);
  const { operatorMatricule, ...f } = operatorFields(ops);
  const patch = { ...f, updatedAt: nowISO() };
  await db.transaction('rw', db.inspections, db.deviations, async () => {
    await db.inspections.update(inspectionId, { ...patch, operatorMatricule });
    await db.deviations.where('inspectionId').equals(inspectionId).modify(patch);
  });
}
/** Un seul opérateur (ou aucun) */
export const setInspectionOperator = (inspectionId: string, operatorId: string | null) => setInspectionOperators(inspectionId, operatorId ? [operatorId] : []);

export async function markCompliant(inspectionId: string) {
  const n = await db.deviations.where('inspectionId').equals(inspectionId).count();
  if (n > 0) throw new Error('Cette machine a des écarts enregistrés.');
  await db.inspections.update(inspectionId, { status: 'conforme', updatedAt: nowISO() });
}

export async function deleteInspection(inspectionId: string) {
  await db.transaction('rw', db.inspections, db.deviations, db.photos, async () => {
    const devs = await db.deviations.where('inspectionId').equals(inspectionId).toArray();
    await db.photos.bulkDelete(devs.flatMap((d) => [d.photoId, d.afterPhotoId]).filter(Boolean) as string[]);
    await db.deviations.bulkDelete(devs.map((d) => d.id));
    await db.inspections.delete(inspectionId);
  });
}

export type DeviationInput = Pick<Deviation, 'categoryId' | 'title' | 'description' | 'severity' | 'status' | 'correctiveAction' | 'responsible' | 'resolutionDate' | 'time'> & { photoDataUrl?: string | null; afterPhotoDataUrl?: string | null };

/** Remplace une photo : undefined = inchangée, null = retirée, dataURL = nouvelle photo. À appeler dans une transaction incluant db.photos. */
async function replacePhoto(currentId: string | null, dataUrl: string | null | undefined, zoneId: string | null): Promise<string | null> {
  if (dataUrl === undefined) return currentId;
  if (currentId) await db.photos.delete(currentId);
  if (!dataUrl) return null;
  const id = uid();
  await db.photos.add({ id, dataUrl, createdAt: nowISO(), zoneId, createdBy: currentActor()?.uid ?? null });
  return id;
}

export async function saveDeviation(inspection: Inspection, input: DeviationInput, existingId?: string): Promise<string> {
  return db.transaction('rw', [db.deviations, db.inspections, db.categories, db.photos], async () => {
    const cat = (await db.categories.get(input.categoryId)) as Category | undefined;
    const existing = existingId ? await db.deviations.get(existingId) : undefined;
    const photoId = await replacePhoto(existing?.photoId ?? null, input.photoDataUrl, inspection.zoneId);
    const afterPhotoId = await replacePhoto(existing?.afterPhotoId ?? null, input.afterPhotoDataUrl, inspection.zoneId);
    const me = currentActor();
    const resolutionDate = input.status === 'resolu' && !input.resolutionDate ? (isHebdo(inspection) ? today() : inspection.date) : input.resolutionDate;
    const base = {
      categoryId: input.categoryId, categoryName: cat?.name ?? existing?.categoryName ?? '', categoryKey: cat?.key ?? existing?.categoryKey ?? null,
      title: input.title.trim(), description: input.description.trim(), severity: input.severity, status: input.status,
      correctiveAction: input.correctiveAction.trim(), responsible: input.responsible.trim(), resolutionDate,
      time: input.time, photoId, afterPhotoId, updatedBy: me?.uid ?? null, updatedByName: me?.name ?? '', updatedAt: nowISO()
    };
    let id = existingId;
    if (existing) {
      await db.deviations.update(existing.id, base);
    } else {
      id = uid();
      const d: Deviation = {
        id, ref: await nextRef('EC', inspection.date, inspection.shiftId), inspectionId: inspection.id, date: inspection.date,
        shiftId: inspection.shiftId, shiftName: inspection.shiftName,
        machineId: inspection.machineId, machineCode: inspection.machineCode, machineName: inspection.machineName,
        zoneId: inspection.zoneId, zoneName: inspection.zoneName,
        operatorId: inspection.operatorId, operatorName: inspection.operatorName,
        operatorIds: inspection.operatorIds ?? (inspection.operatorId ? [inspection.operatorId] : []),
        operatorNames: inspection.operatorNames ?? (inspection.operatorId ? [inspection.operatorName] : []),
        createdBy: me?.uid ?? null, createdByName: me?.name ?? '', createdAt: nowISO(), ...base
      };
      await db.deviations.add(d);
    }
    await db.inspections.update(inspection.id, { status: 'ecarts', updatedAt: nowISO() });
    return id!;
  });
}

export async function deleteDeviation(id: string) {
  await db.transaction('rw', db.deviations, db.photos, db.inspections, async () => {
    const d = await db.deviations.get(id);
    if (!d) return;
    await db.photos.bulkDelete([d.photoId, d.afterPhotoId].filter(Boolean) as string[]);
    await db.deviations.delete(id);
    const left = await db.deviations.where('inspectionId').equals(d.inspectionId).count();
    if (left === 0) await db.inspections.update(d.inspectionId, { status: 'en_cours', updatedAt: nowISO() });
  });
}

/** Solde un écart : statut « Soldé », date « soldé le », action corrective et photo « état après » (facultative) */
export async function resolveDeviation(id: string, input: { correctiveAction?: string; afterPhotoDataUrl?: string | null }) {
  await db.transaction('rw', db.deviations, db.photos, async () => {
    const d = await db.deviations.get(id);
    if (!d) throw new Error('Écart introuvable.');
    const afterPhotoId = await replacePhoto(d.afterPhotoId ?? null, input.afterPhotoDataUrl, d.zoneId);
    const me = currentActor();
    await db.deviations.update(id, {
      status: 'resolu', resolutionDate: d.resolutionDate || today(), afterPhotoId,
      correctiveAction: input.correctiveAction !== undefined ? input.correctiveAction.trim() : d.correctiveAction,
      updatedBy: me?.uid ?? null, updatedByName: me?.name ?? '', updatedAt: nowISO()
    });
  });
}

/* ---------- Référentiels ---------- */
export async function saveMachine(m: Partial<Machine> & { name: string }): Promise<string> {
  if (m.id) { await db.machines.update(m.id, m); return m.id; }
  const id = uid();
  await db.machines.add({ id, code: m.code ?? '', name: m.name, zoneId: m.zoneId ?? null, type: m.type ?? 'Autre', description: m.description ?? '', active: m.active ?? true, createdAt: nowISO() });
  return id;
}
export async function deleteMachine(id: string) {
  await db.transaction('rw', db.machines, db.operators, async () => {
    await db.operators.where('machineIds').equals(id).modify((o) => { o.machineIds = o.machineIds.filter((m) => m !== id); });
    await db.machines.delete(id);
  });
}
export async function saveOperator(o: Partial<Operator> & { name: string }): Promise<string> {
  if (o.id) { await db.operators.update(o.id, o); return o.id; }
  const id = uid();
  await db.operators.add({ id, name: o.name, matricule: o.matricule ?? '', machineIds: o.machineIds ?? [], zoneId: o.zoneId ?? null, active: o.active ?? true, createdAt: nowISO() });
  return id;
}
export async function deleteOperator(id: string) { await db.operators.delete(id); }

export async function saveZone(name: string, id?: string): Promise<string> {
  if (id) {
    await db.transaction('rw', db.zones, async () => { await db.zones.update(id, { name }); });
    return id;
  }
  const nid = uid();
  await db.zones.add({ id: nid, name, createdAt: nowISO() } as Zone);
  return nid;
}
export async function deleteZone(id: string) {
  await db.transaction('rw', db.zones, db.machines, db.operators, async () => {
    await db.machines.where('zoneId').equals(id).modify({ zoneId: null });
    await db.operators.where('zoneId').equals(id).modify({ zoneId: null });
    await db.zones.delete(id);
  });
}

/** Historique : nombre d'inspections liées (pour proposer la désactivation plutôt que la suppression) */
export async function historyCount(kind: 'machine' | 'operator', id: string) {
  if (kind === 'machine') return db.inspections.where('machineId').equals(id).count();
  return db.inspections.filter((i) => opIdsOf(i).includes(id)).count();
}
