import { db } from '../db';
import type { Constat, WasteAction } from '../types';
import { MAX_ACTIONS, MAX_PHOTOS, type ActionKind } from './constats';
import { nextRef } from './repo';
import { currentActor } from './session';
import { nowISO, today, uid } from './utils';

/** Informations saisies par l'agent (partie haute de la fiche et description) */
export type ConstatInfo = Pick<Constat, 'date' | 'time' | 'machineId' | 'machineCode' | 'machineName' | 'zoneId' | 'zoneName'
  | 'article' | 'lot' | 'contenaire' | 'quantite' | 'types' | 'typeAutre' | 'posNum' | 'posSpec' | 'description'>;
export type ConstatDecision = Pick<Constat, 'qteTraiter' | 'decision' | 'decisionNote' | 'decRespNom' | 'decRespDate' | 'decDirNom' | 'decDirDate'>;
export type ConstatValidation = Pick<Constat, 'valRespNom' | 'valRespDate' | 'valDirNom' | 'valDirDate'>;

const stamp = () => { const me = currentActor(); return { updatedBy: me?.uid ?? null, updatedByName: me?.name ?? '', updatedAt: nowISO() }; };
async function mustGet(id: string): Promise<Constat> {
  const c = await db.constats.get(id);
  if (!c) throw new Error('Constat introuvable (supprimé ou hors de vos zones).');
  return c;
}
async function addPhotos(zoneId: string | null, urls: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const dataUrl of urls) {
    const id = uid(); ids.push(id);
    await db.photos.add({ id, dataUrl, createdAt: nowISO(), zoneId, createdBy: currentActor()?.uid ?? null });
  }
  return ids;
}

export async function createConstat(info: ConstatInfo, photos: string[], plan: Pick<WasteAction, 'action' | 'responsable' | 'delai'>[] = []): Promise<string> {
  return db.transaction('rw', db.constats, db.photos, async () => {
    const me = currentActor();
    const photoIds = await addPhotos(info.zoneId, photos.slice(0, MAX_PHOTOS));
    const c: Constat = {
      ...info, operatorIds: [], operatorNames: [], id: uid(), ref: await nextRef('CA', info.date), photoIds,
      actions: plan.slice(0, MAX_ACTIONS).map((a) => ({ id: uid(), cause: '', action: a.action, responsable: a.responsable, delai: a.delai, etat: 'en_cours', soldeLe: '' })),
      qteTraiter: null, decision: [], decisionNote: '', decRespNom: '', decRespDate: '', decDirNom: '', decDirDate: '',
      resultats: '', objectif: '', finales: [], valRespNom: '', valRespDate: '', valDirNom: '', valDirDate: '',
      status: 'en_cours', soldeLe: '', createdBy: me?.uid ?? null, createdByName: me?.name ?? '', createdAt: nowISO(), ...stamp()
    };
    await db.constats.add(c);
    return c.id;
  });
}
async function patch(id: string, p: Partial<Constat>) { await mustGet(id); await db.constats.update(id, { ...p, ...stamp() }); }
/** La zone d'un constat ne change pas après sa création (il est rangé dans sa zone sur le serveur) */
export async function updateConstatInfo(id: string, info: ConstatInfo) {
  const c = await mustGet(id);
  if ((c.zoneId ?? null) !== (info.zoneId ?? null)) throw new Error('La zone du constat ne peut pas être changée : créez un nouveau constat.');
  await patch(id, info);
}
export const saveDecision = (id: string, d: ConstatDecision) => patch(id, d);
export const saveResults = (id: string, r: Pick<Constat, 'resultats' | 'objectif'>) => patch(id, r);
export const saveValidation = (id: string, v: ConstatValidation, solde: boolean) => patch(id, solde ? { ...v, status: 'solde', soldeLe: today() } : v);
export const reopenConstat = (id: string) => patch(id, { status: 'en_cours', soldeLe: '' });

/* ---------- photos ---------- */
export async function addConstatPhotos(id: string, urls: string[]) {
  await db.transaction('rw', db.constats, db.photos, async () => {
    const c = await mustGet(id);
    const room = MAX_PHOTOS - c.photoIds.length;
    if (room <= 0) throw new Error(`${MAX_PHOTOS} photos au maximum par constat.`);
    const ids = await addPhotos(c.zoneId, urls.slice(0, room));
    await db.constats.update(id, { photoIds: [...c.photoIds, ...ids], ...stamp() });
  });
}
export async function removeConstatPhoto(id: string, photoId: string) {
  await db.transaction('rw', db.constats, db.photos, async () => {
    const c = await mustGet(id);
    await db.constats.update(id, { photoIds: c.photoIds.filter((x) => x !== photoId), ...stamp() });
    await db.photos.delete(photoId);
  });
}

/* ---------- actions ---------- */
async function changeActions(id: string, kind: ActionKind, change: (l: WasteAction[]) => WasteAction[]) {
  await db.transaction('rw', db.constats, async () => { const c = await mustGet(id); await db.constats.update(id, { [kind]: change(c[kind]), ...stamp() }); });
}
export const saveAction = (id: string, kind: ActionKind, a: Omit<WasteAction, 'id'> & { id?: string }) =>
  changeActions(id, kind, (l) => { if (!a.id && l.length >= MAX_ACTIONS) throw new Error(`${MAX_ACTIONS} actions au maximum.`); return (a.id ? l.map((x) => (x.id === a.id ? { ...x, ...a, id: x.id } : x)) : [...l, { ...a, id: uid() }]); });
export const setActionDone = (id: string, kind: ActionKind, actionId: string, done: boolean) =>
  changeActions(id, kind, (l) => l.map((x) => (x.id === actionId ? { ...x, etat: done ? 'solde' : 'en_cours', soldeLe: done ? today() : '' } : x)));
export const deleteAction = (id: string, kind: ActionKind, actionId: string) => changeActions(id, kind, (l) => l.filter((x) => x.id !== actionId));

export async function deleteConstat(id: string) {
  await db.transaction('rw', db.constats, db.photos, async () => {
    const c = await mustGet(id);
    await db.photos.bulkDelete(c.photoIds);
    await db.constats.delete(id);
  });
}
