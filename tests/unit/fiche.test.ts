import { readFileSync, writeFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { makeFiche, readPhoto } from '../../src/lib/fiche';
import { sanitizeConstat } from '../../src/lib/constats';

const tpl = readFileSync('src/assets/fiche-dechets.docx');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
const base = { id: 'c', ref: 'CA-20261226-001', date: '2026-12-26', time: '08:30', machineName: 'Extrudeuse 1', machineCode: 'EXT-01' };
const full = sanitizeConstat({ ...base, zoneName: 'Extrusion', operatorNames: ['Ali Test', 'Sara Test'], article: 'U1000 R2V 3G2,5', lot: 'OF-4587', contenaire: 'C12', quantite: 42.5,
  types: ['PVC', 'Autre'], typeAutre: 'Mélange', posNum: ['T-101', 'T-102', 'T-103'], posSpec: ['OK', 'Diamètre < 5 & rayures', 'OK'], description: 'Purge de démarrage trop longue.\nGaine non conforme.',
  actions: [{ id: '1', cause: 'Température mal réglée {{lot}}', action: 'Former les opérateurs au réglage', responsable: 'Ali', delai: '2026-12-28', etat: 'solde', soldeLe: '2026-12-27' }, { id: '2', cause: 'Filtre usé', action: 'Changer le filtre', responsable: 'Maintenance', delai: '2027-01-05', etat: 'en_cours' }],
  qteTraiter: 40, decision: ['Recycler', 'Vendre'], decisionNote: 'Broyage puis réutilisation à 10 %.', decRespNom: 'Resp Test', decRespDate: '2026-12-26', decDirNom: 'Dir Test', decDirDate: '2026-12-26',
  resultats: 'Déchet réduit de 42 kg à 8 kg.', objectif: 'Moins de 10 kg par démarrage', finales: [{ id: '3', action: 'Mettre à jour le standard', responsable: 'Méthodes', delai: '2027-01-10', etat: 'en_cours' }],
  valRespNom: 'Resp Test', valRespDate: '2026-12-30' })!;
const text = (x: string) => x.replace(/<w:br\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '');
const xmlOf = async (b: Uint8Array) => (await JSZip.loadAsync(b)).file('word/document.xml')!.async('string');

describe('fiche Word du constat', () => {
  it('remplit tous les champs, coche les cases, garde trois lignes par tableau', async () => {
    const b = await makeFiche(tpl, full, []);
    const x = await xmlOf(b), t = text(x);
    for (const s of ['CA-20261226-001', '26/12/2026', 'EXT-01 – Extrudeuse 1', 'U1000 R2V 3G2,5', 'OF-4587', '42,5', 'T-102', 'Diamètre &lt; 5 &amp; rayures', 'Gaine non conforme.', 'Changer le filtre', 'Soldé\n27/12/2026', '40 kg', 'Broyage puis', 'Resp Test', 'Dir Test', 'Moins de 10 kg', 'Mettre à jour le standard', '30/12/2026']) expect(t).toContain(s);
    expect(t).toMatch(/PVC ☒.*PR \/ PE ☐.*Câble ☐.*Autre ☒ : Mélange/); expect(t).toMatch(/Recycler ☒.*Réutiliser ☐.*Vendre ☒.*Éliminer ☐/);
    expect(t).not.toMatch(/Opérateur|Ali Test/);   // ancien constat avec opérateurs : ils n'apparaissent plus
    // le texte saisi n'est jamais relu comme un repère ; aucun repère du modèle ne reste
    expect(t).toContain('Température mal réglée {{lot}}'); expect(x.replace('{{lot}}', '')).not.toContain('{{');
    if (process.env.FICHE_OUT) writeFileSync(process.env.FICHE_OUT + '/texte.docx', b);
  });
  it('fiche presque vide : pointillés à compléter à la main', async () => {
    const b = await makeFiche(tpl, sanitizeConstat(base)!, []); const x = await xmlOf(b);
    expect(x).not.toContain('{{'); expect(text(x)).toContain('…./…./…….'); expect(text(x)).not.toContain('☒');
    if (process.env.FICHE_OUT) writeFileSync(process.env.FICHE_OUT + '/vide.docx', b);
  });
  it('photos : annexe, fichiers et liens ; caractères interdits retirés', async () => {
    const p = readPhoto(PNG)!; expect([p.ext, p.w, p.h]).toEqual(['png', 2, 1]);
    expect(readPhoto('data:image/webp;base64,AAAA')).toBeNull(); expect(readPhoto('data:image/jpeg;base64,AAAA')).toBeNull();
    const extra = process.env.FICHE_JPG ? process.env.FICHE_JPG.split(',').map((f) => readPhoto('data:image/jpeg;base64,' + readFileSync(f).toString('base64'))!) : [];
    const b = await makeFiche(tpl, { ...full, description: 'A\u0001B 😀 \ud800C' }, [...extra, p, p, p]);
    const z = await JSZip.loadAsync(b), x = await xmlOf(b), rels = await z.file('word/_rels/document.xml.rels')!.async('string');
    expect(Object.values(z.files).some((f) => f.dir)).toBe(false); expect(text(x)).toContain('AB 😀 C'); expect(x).toContain('Photos de l’anomalie');
    for (const id of x.match(/r:embed="(rIdPhoto\d+)"/g)!) { const k = id.slice(9, -1); const target = new RegExp(`Id="${k}"[^>]*Target="([^"]+)"`).exec(rels)![1]; expect(z.file('word/' + target)).toBeTruthy(); }
    if (process.env.FICHE_OUT) writeFileSync(process.env.FICHE_OUT + '/photos.docx', b);
  });
  it('le modèle public ne contient aucune donnée personnelle', async () => {
    const z = await JSZip.loadAsync(tpl); expect(z.file('docProps/custom.xml')).toBeNull();
    expect(await z.file('docProps/core.xml')!.async('string')).toContain('<dc:creator>IMACAB Service 5S &amp; Méthodes</dc:creator>');
    for (const f of Object.values(z.files)) if (/\.(xml|rels)$/.test(f.name)) expect(await f.async('string')).not.toMatch(/@[a-z-]+\.(ma|com)/i);
  });
});
