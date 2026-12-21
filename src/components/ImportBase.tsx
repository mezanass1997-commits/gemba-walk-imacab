import { useRef, useState } from 'react';
import { FileSpreadsheet, Upload, Loader2 } from 'lucide-react';
import { Modal, useToast } from './ui';
import { db } from '../db';
import { applyImport, planImport, readBaseFile, type ImportPlan, type ParsedBase } from '../lib/importBase';

/**
 * Importe la base du personnel (Excel : Zone | Machine | Matricule | Nom).
 * Ajoute uniquement ce qui manque — rien n'est supprimé ni écrasé.
 */
export default function ImportBase({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone?: () => void }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ name: string; parsed: ParsedBase; plan: ImportPlan } | null>(null);
  const [error, setError] = useState('');

  const close = () => { setState(null); setError(''); onClose(); };

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setError(''); setState(null);
    try {
      const parsed = await readBaseFile(f);
      if (!parsed.headerFound) { setError("En-tête introuvable : le fichier doit contenir les colonnes Zone, Machine, Matricule et Nom."); return; }
      if (!parsed.rows.length) { setError('Aucune ligne exploitable dans le fichier.'); return; }
      const [zones, machines, operators] = await Promise.all([db.zones.toArray(), db.machines.toArray(), db.operators.toArray()]);
      setState({ name: f.name, parsed, plan: planImport(parsed.rows, { zones, machines, operators }) });
    } catch (err) {
      console.error(err);
      setError("Impossible de lire ce fichier. Vérifiez qu'il s'agit d'un classeur Excel (.xlsx).");
    } finally { setBusy(false); }
  }

  async function doImport() {
    if (!state) return;
    setBusy(true);
    try {
      await applyImport(state.plan);
      const s = state.plan.summary;
      toast(`Importé : ${s.machines} machine(s), ${s.operators} opérateur(s)`);
      setState(null); onClose(); onDone?.();
    } catch (err) { console.error(err); toast("Échec de l'import", 'error'); }
    finally { setBusy(false); }
  }

  const s = state?.plan.summary;
  const nothing = s && !s.zones && !s.machines && !s.operators && !s.updatedOperators;
  return (
    <Modal open={open} onClose={close} title="Importer la base (Excel)"
      footer={state && !nothing
        ? <><button className="btn-secondary flex-1" onClick={() => setState(null)}>Changer de fichier</button>
            <button className="btn-primary flex-1" onClick={doImport} disabled={busy} data-testid="import-confirm">{busy ? <Loader2 className="animate-spin" size={18} /> : <Upload size={18} />}Importer</button></>
        : <button className="btn-primary flex-1" onClick={() => fileRef.current?.click()} disabled={busy} data-testid="import-pick">{busy ? <Loader2 className="animate-spin" size={18} /> : <FileSpreadsheet size={18} />}Choisir le fichier Excel</button>}>
      <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={onFile} data-testid="import-file" />
      {!state && (
        <div className="space-y-3 text-sm">
          <p>Le fichier doit contenir une ligne d'en-tête avec les colonnes :</p>
          <div className="grid grid-cols-4 gap-1 text-center font-bold text-xs">
            {['Zone', 'Machine', 'Matricule', 'Nom'].map((h) => <div key={h} className="rounded-lg bg-slate-900 text-white py-2">{h}</div>)}
          </div>
          <p className="text-slate-500">Une ligne par opérateur et par machine. Un opérateur qui apparaît sur plusieurs machines sera affecté à toutes. Les éléments déjà présents ne sont pas dupliqués, et rien n'est supprimé.</p>
          {error && <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 p-3 font-semibold" role="alert">{error}</div>}
        </div>
      )}
      {state && s && (
        <div className="space-y-3 text-sm" data-testid="import-preview">
          <div className="font-semibold">{state.name} — {state.parsed.rows.length} ligne(s) lue(s){state.parsed.ignored ? `, ${state.parsed.ignored} ignorée(s) (incomplètes)` : ''}</div>
          <div className="grid grid-cols-3 gap-2">
            {[['Zones', s.zones], ['Machines', s.machines], ['Opérateurs', s.operators]].map(([k, v]) => (
              <div key={k as string} className="rounded-xl bg-brand-50 dark:bg-brand-500/10 p-3 text-center">
                <div className="text-2xl font-extrabold text-brand-700 dark:text-brand-300" data-testid={`import-${k}`}>{v}</div>
                <div className="text-xs font-bold uppercase text-slate-500">{k} à ajouter</div>
              </div>
            ))}
          </div>
          {(s.existingMachines > 0 || s.existingOperators > 0) && (
            <p className="text-slate-500">Déjà présents : {s.existingMachines} machine(s), {s.existingOperators} opérateur(s){s.updatedOperators ? ` — ${s.updatedOperators} opérateur(s) recevront de nouvelles affectations` : ''}.</p>
          )}
          {nothing && <p className="font-semibold text-emerald-700">Tout le contenu de ce fichier est déjà dans l'application.</p>}
          <p className="text-xs text-slate-500">Le type de chaque machine est déduit de son nom (ex. ARMEUSE → Armure, TROESTER → Extrudeuse) ; il reste modifiable dans « Machines ».</p>
        </div>
      )}
    </Modal>
  );
}
