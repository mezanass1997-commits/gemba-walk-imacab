import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Pencil, Trash2, Download, Upload, Factory, Users, ChevronRight, Wand2, Clock, Smartphone, Loader2 } from 'lucide-react';
import { db, setSetting } from '../db';
import { useData, useIsAdmin, useShifts, useTheme } from '../hooks';
import { PageHeader, Modal, Segmented, Field, useConfirm, useToast } from '../components/ui';
import { deleteZone, saveZone } from '../lib/repo';
import { buildBackup, restoreBackup, validateBackup, TABLE_LABELS, type Validation, type TableName } from '../lib/backup';
import { fetchPhotos } from '../lib/sync';
import { AccountsAdmin, MyAccount } from '../components/Accounts';
import type { Constat, Deviation } from '../types';
import { downloadBlob } from '../lib/download';
import { EXTRA_COLORS, SEVERITIES } from '../lib/defaults';
import type { Category, Shift } from '../types';
import { cx, uid } from '../lib/utils';
import ImportBase from '../components/ImportBase';

async function exportBackupFile(devs: Deviation[], constats: Constat[]) {
  await fetchPhotos(devs, constats); // photos chargées depuis Firebase pour qu'elles soient dans le fichier
  const b = await buildBackup();
  const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
  const stamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', 'h');
  await downloadBlob(blob, `Sauvegarde_IMACAB_Gemba_Walk_${stamp}.json`);
  await setSetting('lastBackupAt', new Date().toISOString());
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return <section id={id} className="card p-4 mb-3"><h2 className="font-bold text-lg mb-3">{title}</h2>{children}</section>;
}

export default function Parametres() {
  const data = useData('tout');
  const admin = useIsAdmin();
  const shifts = useShifts();
  const [theme, setTheme] = useTheme();
  const toast = useToast();
  const confirm = useConfirm();
  const lastBackup = useLiveQuery(() => db.settings.get('lastBackupAt'), []);
  const android = (window as any).GembaAndroid as { version(): number; versionName?(): string; openMigration?(): void } | undefined;
  const [busy, setBusy] = useState<'' | 'export' | 'import'>('');

  const [zoneEdit, setZoneEdit] = useState<{ id?: string; name: string } | null>(null);
  const [catEdit, setCatEdit] = useState<Category | null>(null);
  const [shiftList, setShiftList] = useState<Shift[] | null>(null);
  const [restore, setRestore] = useState<Validation | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try { setRestore(validateBackup(JSON.parse(await f.text()))); }
    catch { setRestore({ ok: false, errors: ['Fichier illisible : ce n’est pas un fichier JSON valide.'], counts: {} }); }
  }
  async function doRestore() {
    if (!restore?.backup) return;
    setBusy('import');
    try {
      const r = await restoreBackup(restore.backup, 'merge');
      setRestore(null);
      toast(`Import terminé : ${r.added} ajout(s), ${r.updated} mise(s) à jour. Envoi vers le serveur en cours.`);
    } catch (e) { toast((e as Error).message || 'Import impossible', 'error'); } finally { setBusy(''); }
  }
  async function doExport() {
    setBusy('export');
    try { await exportBackupFile(data.deviations, data.constats); toast('Sauvegarde exportée'); } catch (e) { toast((e as Error).message || 'Export impossible', 'error'); } finally { setBusy(''); }
  }

  return (
    <div>
      <PageHeader title="Paramètres" />

      <Section title="Mon compte"><MyAccount zones={data.zones} /></Section>

      {admin && <Section title="Comptes des agents 5S" id="comptes"><AccountsAdmin zones={data.zones} /></Section>}

      <Section title="Apparence">
        <Segmented value={theme} onChange={setTheme} options={[{ id: 'light', label: '☀ Clair' }, { id: 'dark', label: '☾ Sombre' }, { id: 'system', label: 'Système' }]} testid="theme" />
      </Section>

      {admin && <>
      <Section title="Référentiels">
        <button className="btn-primary w-full mb-3" onClick={() => setImportOpen(true)} data-testid="open-import"><Upload size={18} />Importer la base (Excel : zones, machines, opérateurs)</button>
        <div className="divide-y divide-slate-100 dark:divide-ink-800 -my-2">
          {[{ to: '/machines', icon: Factory, label: 'Machines', n: data.machines.length }, { to: '/operateurs', icon: Users, label: 'Opérateurs', n: data.operators.length }, { to: '/configuration', icon: Wand2, label: 'Assistant de configuration rapide', n: null }].map((l) => (
            <Link key={l.to} to={l.to} className="flex items-center gap-3 py-3 font-semibold"><l.icon size={20} className="text-brand-600" /><span className="flex-1">{l.label}</span>{l.n !== null && <span className="text-slate-500 tabular-nums">{l.n}</span>}<ChevronRight size={18} className="text-slate-400" /></Link>
          ))}
        </div>
      </Section>

      <Section title="Zones de production">
        <ul className="space-y-1.5 mb-3">
          {data.zones.map((z) => (
            <li key={z.id} className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2">
              <span className="flex-1 font-semibold">{z.name}</span>
              <span className="text-xs text-slate-500">{data.machines.filter((m) => m.zoneId === z.id).length} machine(s)</span>
              <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => setZoneEdit({ id: z.id, name: z.name })} aria-label="Renommer"><Pencil size={16} /></button>
              <button className="btn-ghost !min-h-[40px] !px-2" aria-label="Supprimer" onClick={async () => { if (await confirm({ title: 'Supprimer la zone ?', danger: true, confirmLabel: 'Supprimer', message: <>Les machines de <b>{z.name}</b> passeront « sans zone ». L'historique conserve le nom de la zone.</> })) { await deleteZone(z.id); toast('Zone supprimée'); } }}><Trash2 size={16} className="text-red-600" /></button>
            </li>
          ))}
          {!data.zones.length && <li className="text-sm text-slate-500">Aucune zone.</li>}
        </ul>
        <button className="btn-secondary w-full" onClick={() => setZoneEdit({ name: '' })} data-testid="add-zone"><Plus size={18} />Ajouter une zone</button>
      </Section>

      <Section title="Catégories d'écarts">
        <ul className="space-y-1.5 mb-3">
          {data.categories.map((c) => (
            <li key={c.id} className={cx('flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2', !c.active && 'opacity-50')}>
              <span className="w-4 h-4 rounded" style={{ background: c.color }} />
              <span className="flex-1 font-semibold">{c.name}<span className="block text-xs text-slate-500 font-normal">{c.templates.length} écart(s) type{!c.active && ' · désactivée'}</span></span>
              <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => setCatEdit({ ...c })} aria-label="Modifier"><Pencil size={16} /></button>
            </li>
          ))}
        </ul>
        <button className="btn-secondary w-full" onClick={() => setCatEdit({ id: '', key: null, name: '', color: EXTRA_COLORS[data.categories.length % EXTRA_COLORS.length], order: data.categories.length + 1, active: true, templates: [] })}><Plus size={18} />Ajouter une catégorie</button>
      </Section>

      <Section title="Postes (équipes)">
        <ul className="space-y-1.5 mb-3">{shifts.map((s) => <li key={s.id} className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2.5"><Clock size={16} className="text-slate-500" /><span className="flex-1 font-semibold">{s.name}</span><span className="text-sm text-slate-500 tabular-nums">dès {s.start}</span></li>)}</ul>
        <button className="btn-secondary w-full" onClick={() => setShiftList(shifts.map((s) => ({ ...s })))}><Pencil size={18} />Modifier les postes</button>
      </Section>
      </>}

      <Section title="Niveaux de sévérité">
        <div className="flex gap-2">{SEVERITIES.map((s) => <span key={s.id} className="rounded-lg px-3 py-1.5 text-sm font-bold text-white" style={{ background: s.color }}>{s.label}</span>)}</div>
        <p className="text-xs text-slate-500 mt-2">Sévérité en pourcentage (0 à 100 %). Un écart est compté « critique » à partir de 75 %.</p>
      </Section>

      <Section title="Sauvegarde" id="backup">
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">Les données sont enregistrées <b>en ligne (Firebase)</b> et sur cet appareil. Vous pouvez aussi télécharger une copie (fichier JSON{admin ? '' : ' de vos zones'}) de temps en temps.</p>
        <div className="text-sm mb-3">Dernière copie sur cet appareil : <b>{lastBackup?.value ? new Date(lastBackup.value as string).toLocaleString('fr-FR') : 'jamais'}</b></div>
        <div className={cx('grid gap-2', admin && 'sm:grid-cols-2')}>
          <button className="btn-primary" disabled={!!busy} onClick={doExport} data-testid="backup-export">{busy === 'export' ? <Loader2 className="animate-spin" /> : <Download size={18} />}Télécharger une sauvegarde</button>
          {admin && <button className="btn-secondary" disabled={!!busy} onClick={() => fileRef.current?.click()} data-testid="backup-restore"><Upload size={18} />Importer une sauvegarde</button>}
        </div>
        {admin && <p className="text-xs text-slate-500 mt-2">Importer : reprend les données de l’ancienne application (hors ligne) ou d’une sauvegarde. Ajoute ce qui manque et met à jour ce qui est plus récent, sans rien supprimer.</p>}
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} data-testid="backup-file" />
      </Section>

      <Section title="Application sur téléphone">
        <div className="space-y-3 text-sm">
          <div className="flex gap-3"><Smartphone size={20} className="text-emerald-600 shrink-0" /><div><b>Android :</b> téléchargez et installez l’application. Elle s’ouvre en ligne : les mises à jour arrivent seules.
            {android ? <>
              <div className="text-xs text-slate-500 mt-1">Application installée : version {android.versionName?.() ?? android.version()}</div>
              {admin && android.openMigration && <button className="btn-secondary !min-h-[40px] mt-2 w-full" onClick={() => android.openMigration!()}><Upload size={16} />Récupérer les données de l’ancienne version</button>}
            </> : <a className="btn-secondary !min-h-[40px] mt-2 w-full" href="./apk/IMACAB-Gemba-Walk.apk" download data-testid="apk-link"><Download size={16} />Télécharger l’APK Android</a>}</div></div>
          <div className="flex gap-3"><Smartphone size={20} className="text-slate-500 shrink-0" /><div><b>iPhone :</b> ouvrez cette page dans <b>Safari</b>, bouton <b>Partager</b>, puis <b>« Sur l’écran d’accueil »</b>. Même compte, mêmes données.</div></div>
          <div className="flex gap-3"><Smartphone size={20} className="text-slate-500 shrink-0" /><div><b>PC :</b> ouvrez simplement le lien de l’application dans Chrome ou Edge.</div></div>
        </div>
      </Section>
      <p className="text-center text-xs text-slate-500 my-6">IMACAB Gemba Walk · données en ligne (Firebase)</p>

      {/* --- Modales --- */}
      <Modal open={!!zoneEdit} onClose={() => setZoneEdit(null)} title={zoneEdit?.id ? 'Renommer la zone' : 'Nouvelle zone'}
        footer={<><button className="btn-secondary flex-1" onClick={() => setZoneEdit(null)}>Annuler</button><button className="btn-primary flex-1" data-testid="zone-save" onClick={async () => { if (!zoneEdit?.name.trim()) return; await saveZone(zoneEdit.name.trim(), zoneEdit.id); setZoneEdit(null); toast('Zone enregistrée'); }}>Enregistrer</button></>}>
        <Field label="Nom de la zone"><input className="input" autoFocus value={zoneEdit?.name ?? ''} onChange={(e) => setZoneEdit((z) => z && { ...z, name: e.target.value })} placeholder="Ex. Extrusion, Câblage, Gainage" data-testid="zone-name" /></Field>
      </Modal>

      <ImportBase open={importOpen} onClose={() => setImportOpen(false)} />
      {catEdit && <CategoryModal key={catEdit.id || 'new'} cat={catEdit} onClose={() => setCatEdit(null)} />}

      <Modal open={!!shiftList} onClose={() => setShiftList(null)} title="Postes"
        footer={<><button className="btn-secondary flex-1" onClick={() => setShiftList(null)}>Annuler</button><button className="btn-primary flex-1" onClick={async () => {
          const list = (shiftList ?? []).filter((s) => s.name.trim()).map((s) => ({ ...s, name: s.name.trim() }));
          if (!list.length) { toast('Au moins un poste est requis', 'error'); return; }
          await setSetting('shifts', list); setShiftList(null); toast('Postes enregistrés'); }}>Enregistrer</button></>}>
        <div className="space-y-2">
          {shiftList?.map((s, i) => (
            <div key={s.id} className="flex gap-2">
              <input className="input flex-1" value={s.name} onChange={(e) => setShiftList(shiftList.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} aria-label="Nom du poste" />
              <input type="time" className="input !w-32" value={s.start} onChange={(e) => setShiftList(shiftList.map((x, j) => j === i ? { ...x, start: e.target.value } : x))} aria-label="Heure de début" />
              <button className="btn-ghost !px-2" onClick={() => setShiftList(shiftList.filter((_, j) => j !== i))} aria-label="Retirer"><Trash2 size={18} className="text-red-600" /></button>
            </div>
          ))}
          <button className="btn-secondary w-full" onClick={() => setShiftList([...(shiftList ?? []), { id: uid(), name: '', start: '00:00' }])}><Plus size={18} />Ajouter un poste</button>
          <p className="text-xs text-slate-500">L'heure de début permet de pré-sélectionner automatiquement le poste en cours. L'historique conserve le nom des postes supprimés.</p>
        </div>
      </Modal>

      <Modal open={!!restore} onClose={() => setRestore(null)} title="Restaurer une sauvegarde"
        footer={restore?.ok ? <><button className="btn-secondary flex-1" onClick={() => setRestore(null)}>Annuler</button><button className="btn-primary flex-1" disabled={!!busy} onClick={doRestore} data-testid="restore-confirm">{busy === 'import' && <Loader2 className="animate-spin" />}Importer</button></> : <button className="btn-secondary flex-1" onClick={() => setRestore(null)}>Fermer</button>}>
        {restore && !restore.ok && <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 p-3 text-sm" role="alert"><b>Fichier refusé :</b><ul className="list-disc pl-5 mt-1">{restore.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        {restore?.ok && <div className="space-y-3">
          <div className="text-sm">Sauvegarde du <b>{new Date(restore.backup!.exportedAt).toLocaleString('fr-FR')}</b> :</div>
          <div className="grid grid-cols-2 gap-1.5 text-sm">{(Object.keys(restore.counts) as TableName[]).filter((t) => t !== 'settings').map((t) => <div key={t} className="flex justify-between rounded-lg bg-slate-50 dark:bg-ink-800 px-2.5 py-1.5"><span>{TABLE_LABELS[t]}</span><b>{restore.counts[t]}</b></div>)}</div>
          <p className="text-sm text-slate-600 dark:text-slate-300">Ajoute les éléments absents et met à jour ceux qui sont plus récents dans la sauvegarde. Aucune donnée existante n’est supprimée. Tout est envoyé dans Firebase : les agents voient les données de leurs zones.</p>
        </div>}
      </Modal>

    </div>
  );
}

function CategoryModal({ cat, onClose }: { cat: Category; onClose: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [c, setC] = useState<Category>(cat);
  const [tpl, setTpl] = useState(cat.templates.join('\n'));
  async function save() {
    if (!c.name.trim()) return;
    const rec = { ...c, name: c.name.trim(), id: c.id || uid(), templates: tpl.split('\n').map((t) => t.trim()).filter(Boolean) };
    await db.categories.put(rec); toast('Catégorie enregistrée'); onClose();
  }
  async function remove() {
    const n = await db.deviations.where('categoryId').equals(c.id).count();
    if (await confirm({ title: 'Supprimer la catégorie ?', danger: true, confirmLabel: 'Supprimer', message: n ? <><b>{n}</b> écart(s) utilisent cette catégorie : ils conservent son nom dans l'historique. Vous pouvez aussi simplement la désactiver.</> : 'Cette catégorie n’est utilisée par aucun écart.' })) {
      await db.categories.delete(c.id); toast('Catégorie supprimée'); onClose();
    }
  }
  return (
    <Modal open onClose={onClose} title={c.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
      footer={<>{c.id && <button className="btn-secondary !px-3" onClick={remove} aria-label="Supprimer"><Trash2 size={18} className="text-red-600" /></button>}<button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" onClick={save}>Enregistrer</button></>}>
      <div className="space-y-3">
        <div className="flex gap-2 items-end">
          <div className="flex-1"><Field label="Nom"><input className="input" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field></div>
          <label><span className="label">Couleur</span><input type="color" className="h-[50px] w-16 rounded-xl border border-slate-300 dark:border-ink-700 bg-transparent" value={c.color} onChange={(e) => setC({ ...c, color: e.target.value })} /></label>
        </div>
        <Field label="Écarts types (un par ligne)" hint="Proposés en un clic lors de la saisie d'un écart."><textarea className="input min-h-[150px]" value={tpl} onChange={(e) => setTpl(e.target.value)} /></Field>
        <Field label="Ordre d'affichage"><input type="number" className="input" value={c.order} onChange={(e) => setC({ ...c, order: Number(e.target.value) || 0 })} /></Field>
        <label className="flex items-center gap-3"><input type="checkbox" className="w-6 h-6 accent-brand-600" checked={c.active} onChange={(e) => setC({ ...c, active: e.target.checked })} /><span className="font-semibold">Catégorie active</span></label>
        {c.key && <p className="text-xs text-slate-500">Catégorie standard : comptabilisée dans sa colonne dédiée des classements et du rapport Excel{['5s', 'nc', 'dechets', 'securite'].includes(c.key) ? '' : ' (colonne « Autres »)'}.</p>}
      </div>
    </Modal>
  );
}
