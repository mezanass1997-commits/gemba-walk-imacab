import { db } from '../db';
import type { Reclamation, Sens } from '../types';
import { ANOMALIES_KEY, MAX_PHOTOS, nextNumero, PARTIES, type Anomalie } from './reclamations';
import { currentActor } from './session';
import { nowISO, today, uid } from './utils';

/** Partie « réclamation », remplie par celui qui constate */
export type ReclInfo = Pick<Reclamation, 'date' | 'delai' | 'zoneId' | 'zoneName' | 'machineId' | 'machineCode' | 'machineName' | 'benne' | 'anomalie' | 'typeProbleme' | 'description' | 'signalePar' | 'serviceAgit' | 'action' | 'impact'>;
/** Partie « traitement », remplie par le service qui agit */
export type ReclTraitement = Pick<Reclamation, 'statut' | 'actionRealisee' | 'traitePar' | 'traiteLe'>;
export type PhotoChamp = 'photosAvant' | 'photosApres';

const stamp = () => { const me = currentActor(); return { updatedBy: me?.uid ?? null, updatedByName: me?.name ?? '', updatedAt: nowISO() }; };
async function mustGet(id: string): Promise<Reclamation> {
  const r = await db.reclamations.get(id);
  if (!r) throw new Error('Constat introuvable (supprimé ou hors de vos zones).');
  return r;
}
async function addPhotos(zoneId: string | null, urls: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const dataUrl of urls) { const id = uid(); ids.push(id); await db.photos.add({ id, dataUrl, createdAt: nowISO(), zoneId, createdBy: currentActor()?.uid ?? null }); }
  return ids;
}
const patch = async (id: string, p: Partial<Reclamation>) => { await mustGet(id); await db.reclamations.update(id, { ...p, ...stamp() }); };

export async function createReclamation(sens: Sens, info: ReclInfo, photos: string[]): Promise<string> {
  return db.transaction('rw', db.reclamations, db.photos, async () => {
    const me = currentActor();
    const deLaZone = info.zoneId ? await db.reclamations.where('zoneId').equals(info.zoneId).toArray() : [];
    const r: Reclamation = {
      ...info, id: uid(), sens, ref: nextNumero(info.zoneName, deLaZone), serviceSignale: PARTIES[sens].signale, photosAvant: await addPhotos(info.zoneId, photos.slice(0, MAX_PHOTOS)),
      statut: 'en_cours', actionRealisee: '', traitePar: '', traiteLe: '', photosApres: [], signe: false,
      createdBy: me?.uid ?? null, createdByName: me?.name ?? '', createdAt: nowISO(), ...stamp()
    };
    await db.reclamations.add(r);
    return r.id;
  });
}
/** La zone d'un constat ne change pas après sa création (il est rangé dans sa zone sur le serveur, et son N° en dépend) */
export async function updateReclamation(id: string, info: ReclInfo) {
  if (((await mustGet(id)).zoneId ?? null) !== (info.zoneId ?? null)) throw new Error('La zone du constat ne peut pas être changée : créez un nouveau constat.');
  await patch(id, info);
}
export const saveTraitement = (id: string, t: ReclTraitement) => patch(id, t.statut === 'traite' ? { ...t, traiteLe: t.traiteLe || today() } : { ...t, traiteLe: '' });
export const saveSigne = (id: string, signe: boolean) => patch(id, { signe });

export async function addReclPhotos(id: string, champ: PhotoChamp, urls: string[]) {
  await db.transaction('rw', db.reclamations, db.photos, async () => {
    const r = await mustGet(id), room = MAX_PHOTOS - r[champ].length;
    if (room <= 0) throw new Error(`${MAX_PHOTOS} photos au maximum.`);
    await db.reclamations.update(id, { [champ]: [...r[champ], ...await addPhotos(r.zoneId, urls.slice(0, room))], ...stamp() });
  });
}
export async function removeReclPhoto(id: string, champ: PhotoChamp, photoId: string) {
  await db.transaction('rw', db.reclamations, db.photos, async () => {
    const r = await mustGet(id);
    await db.reclamations.update(id, { [champ]: r[champ].filter((x) => x !== photoId), ...stamp() });
    await db.photos.delete(photoId);
  });
}
export async function deleteReclamation(id: string) {
  await db.transaction('rw', db.reclamations, db.photos, async () => {
    const r = await mustGet(id);
    await db.photos.bulkDelete([...r.photosAvant, ...r.photosApres]);
    await db.reclamations.delete(id);
  });
}
/** Liste des anomalies proposées (administrateur) */
export const saveAnomalies = (list: Anomalie[]) => db.settings.put({ key: ANOMALIES_KEY, value: list });
