import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, ArrowRight, ArrowLeft, Check, Upload, FileSpreadsheet } from 'lucide-react';
import ImportBase from '../components/ImportBase';
import { db, setSetting } from '../db';
import { useData } from '../hooks';
import { MACHINE_TYPES } from '../lib/defaults';
import { saveMachine, saveOperator, saveZone } from '../lib/repo';
import { parseMachineLines } from '../components/QuickAddMachines';
import { useToast } from '../components/ui';
import { cx } from '../lib/utils';

type MRow = { code: string; name: string; type: string; zone: string };
type ORow = { name: string; matricule: string; machine: string };

export default function Setup() {
  const nav = useNavigate();
  const toast = useToast();
  const existing = useData();
  const [step, setStep] = useState(0);
  const [zones, setZones] = useState<string[]>([]);
  const [zoneInput, setZoneInput] = useState('');
  const [machines, setMachines] = useState<MRow[]>([{ code: '', name: '', type: 'Extrudeuse', zone: '' }]);
  const [bulk, setBulk] = useState('');
  const [ops, setOps] = useState<ORow[]>([{ name: '', matricule: '', machine: '' }]);
  const [busy, setBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const allZones = [...existing.zones.map((z) => z.name), ...zones.filter((z) => !existing.zones.some((e) => e.name.toLowerCase() === z.toLowerCase()))];
  const validMachines = machines.filter((m) => m.name.trim());
  const machineNames = [...existing.machines.map((m) => m.name), ...validMachines.map((m) => m.name.trim())];

  const addZone = () => { const z = zoneInput.trim(); if (z && !allZones.some((x) => x.toLowerCase() === z.toLowerCase())) setZones([...zones, z]); setZoneInput(''); };
  const importBulk = () => {
    const rows = parseMachineLines(bulk, 'Extrudeuse').map((r) => ({ ...r, zone: allZones[0] ?? '' }));
    setMachines([...validMachines, ...rows, { code: '', name: '', type: 'Extrudeuse', zone: allZones[0] ?? '' }]); setBulk('');
  };

  async function finish() {
    setBusy(true);
    try {
      const zoneIds = new Map(existing.zones.map((z) => [z.name, z.id]));
      for (const z of zones) if (!zoneIds.has(z)) zoneIds.set(z, await saveZone(z));
      const mIds = new Map(existing.machines.map((m) => [m.name, m.id]));
      for (const m of validMachines) mIds.set(m.name.trim(), await saveMachine({ code: m.code.trim(), name: m.name.trim(), type: m.type, zoneId: zoneIds.get(m.zone) ?? null }));
      for (const o of ops.filter((x) => x.name.trim())) {
        const mid = o.machine ? mIds.get(o.machine) ?? null : null;
        const zid = mid ? (await db.machines.get(mid))?.zoneId ?? null : null;
        await saveOperator({ name: o.name.trim(), matricule: o.matricule.trim(), machineIds: mid ? [mid] : [], zoneId: zid });
      }
      await setSetting('setupDone', true);
      toast('Configuration enregistrée');
      nav('/tour', { replace: true });
    } finally { setBusy(false); }
  }
  async function skip() { await setSetting('setupDone', true); nav('/', { replace: true }); }

  const steps = ['Zones', 'Machines', 'Opérateurs'];
  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-ink-950">
      <div className="bg-ink-900 text-white px-4 pt-6 pb-16">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center gap-3"><span className="bg-white rounded-xl px-2.5 py-1.5"><img src="./logo-imacab.png" alt="IMACAB" className="h-8 w-auto" /></span><div><div className="font-extrabold text-lg">GEMBA WALK</div><div className="text-xs uppercase tracking-widest text-slate-400">Configuration initiale</div></div></div>
          <p className="mt-4 text-slate-300 text-sm">Renseignez votre zone de production en 3 étapes. Tout reste modifiable plus tard dans Machines, Opérateurs et Paramètres.</p>
          <div className="flex gap-2 mt-4">{steps.map((s, i) => <div key={s} className="flex-1"><div className={cx('h-1.5 rounded-full', i <= step ? 'bg-brand-500' : 'bg-ink-700')} /><div className={cx('text-xs mt-1 font-semibold', i === step ? 'text-white' : 'text-slate-500')}>{i + 1}. {s}</div></div>)}</div>
        </div>
      </div>
      <div className="max-w-2xl mx-auto px-4 -mt-10 pb-32">
        <div className="card p-4">
          {step === 0 && (<>
            <button className="w-full rounded-2xl border-2 border-brand-500 bg-brand-50 dark:bg-brand-500/10 p-4 text-left flex items-center gap-3 mb-5" onClick={() => setImportOpen(true)} data-testid="setup-import">
              <FileSpreadsheet size={32} className="text-brand-600 shrink-0" />
              <span><span className="block font-bold text-brand-700 dark:text-brand-300">Importer ma base Excel</span><span className="block text-sm text-slate-600 dark:text-slate-300">Zones, machines et opérateurs en une fois (colonnes Zone, Machine, Matricule, Nom)</span></span>
            </button>
            <div className="section-title mb-3 text-center">ou saisie manuelle</div>
            <h2 className="text-xl font-bold mb-1">Zones de production</h2>
            <p className="text-sm text-slate-500 mb-3">Ex. Tréfilage, Extrusion, Câblage, Gainage, Expédition. Facultatif.</p>
            <div className="flex gap-2 mb-3">
              <input className="input" value={zoneInput} onChange={(e) => setZoneInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addZone()} placeholder="Nom de la zone" data-testid="setup-zone-input" />
              <button className="btn-primary !px-4" onClick={addZone} aria-label="Ajouter la zone" data-testid="setup-zone-add"><Plus size={20} /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              {existing.zones.map((z) => <span key={z.id} className="chip-off opacity-70">{z.name}</span>)}
              {zones.map((z) => <span key={z} className="chip-on">{z}<button onClick={() => setZones(zones.filter((x) => x !== z))} aria-label={`Retirer ${z}`}><Trash2 size={14} /></button></span>)}
            </div>
            <button className="mt-5 text-sm font-semibold text-brand-600 flex items-center gap-1.5" onClick={() => nav('/parametres#backup')}><Upload size={16} />J'ai déjà une sauvegarde à restaurer</button>
          </>)}

          {step === 1 && (<>
            <h2 className="text-xl font-bold mb-1">Machines</h2>
            <p className="text-sm text-slate-500 mb-3">Nombre illimité. Saisissez une ligne par machine, ou collez une liste.</p>
            <div className="space-y-2" data-testid="setup-machines">
              {machines.map((m, i) => (
                <div key={i} className="rounded-xl border border-slate-200 dark:border-ink-700 p-2 grid grid-cols-[90px_1fr_auto] gap-2">
                  <input className="input !py-2.5" placeholder="ID" value={m.code} onChange={(e) => setMachines(machines.map((x, j) => j === i ? { ...x, code: e.target.value } : x))} aria-label="ID machine" />
                  <input className="input !py-2.5" placeholder="Nom de la machine" value={m.name} onChange={(e) => setMachines(machines.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} aria-label="Nom machine" />
                  <button className="btn-ghost !px-2" onClick={() => setMachines(machines.length > 1 ? machines.filter((_, j) => j !== i) : [{ code: '', name: '', type: 'Extrudeuse', zone: '' }])} aria-label="Retirer"><Trash2 size={18} className="text-red-600" /></button>
                  <select className="input !py-2.5 col-span-1 sm:col-span-1" value={m.type} onChange={(e) => setMachines(machines.map((x, j) => j === i ? { ...x, type: e.target.value } : x))} aria-label="Type">{MACHINE_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
                  <select className="input !py-2.5 col-span-2" value={m.zone} onChange={(e) => setMachines(machines.map((x, j) => j === i ? { ...x, zone: e.target.value } : x))} aria-label="Zone"><option value="">— Sans zone —</option>{allZones.map((z) => <option key={z}>{z}</option>)}</select>
                </div>
              ))}
            </div>
            <button className="btn-secondary w-full mt-2" onClick={() => setMachines([...machines, { code: '', name: '', type: machines[machines.length - 1]?.type ?? 'Extrudeuse', zone: machines[machines.length - 1]?.zone ?? '' }])} data-testid="setup-add-machine"><Plus size={18} />Ajouter une machine</button>
            <details className="mt-4"><summary className="font-semibold text-brand-600 cursor-pointer py-2">Coller une liste de machines</summary>
              <textarea className="input min-h-[120px] font-mono text-sm mt-2" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'EXT-01 ; Extrudeuse 1 ; Extrudeuse\nTOR-01 ; Torsadeuse 1 ; Torsadeuse'} />
              <button className="btn-secondary w-full mt-2" onClick={importBulk} disabled={!bulk.trim()}>Importer la liste</button>
            </details>
            {existing.machines.length > 0 && <p className="text-xs text-slate-500 mt-3">{existing.machines.length} machine(s) déjà configurée(s).</p>}
          </>)}

          {step === 2 && (<>
            <h2 className="text-xl font-bold mb-1">Opérateurs</h2>
            <p className="text-sm text-slate-500 mb-3">Facultatif. L'opérateur peut être changé à chaque inspection.</p>
            <div className="space-y-2">
              {ops.map((o, i) => (
                <div key={i} className="rounded-xl border border-slate-200 dark:border-ink-700 p-2 grid grid-cols-[1fr_100px_auto] gap-2">
                  <input className="input !py-2.5" placeholder="Nom complet" value={o.name} onChange={(e) => setOps(ops.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} aria-label="Nom opérateur" />
                  <input className="input !py-2.5" placeholder="Matricule" value={o.matricule} onChange={(e) => setOps(ops.map((x, j) => j === i ? { ...x, matricule: e.target.value } : x))} aria-label="Matricule" />
                  <button className="btn-ghost !px-2" onClick={() => setOps(ops.length > 1 ? ops.filter((_, j) => j !== i) : [{ name: '', matricule: '', machine: '' }])} aria-label="Retirer"><Trash2 size={18} className="text-red-600" /></button>
                  <select className="input !py-2.5 col-span-3" value={o.machine} onChange={(e) => setOps(ops.map((x, j) => j === i ? { ...x, machine: e.target.value } : x))} aria-label="Machine habituelle"><option value="">— Machine habituelle (facultatif) —</option>{machineNames.map((n) => <option key={n}>{n}</option>)}</select>
                </div>
              ))}
            </div>
            <button className="btn-secondary w-full mt-2" onClick={() => setOps([...ops, { name: '', matricule: '', machine: '' }])}><Plus size={18} />Ajouter un opérateur</button>
          </>)}
        </div>
      </div>
      <ImportBase open={importOpen} onClose={() => setImportOpen(false)} onDone={async () => { await setSetting('setupDone', true); nav('/tour', { replace: true }); }} />
      <div className="fixed bottom-0 inset-x-0 bg-white dark:bg-ink-900 border-t border-slate-200 dark:border-ink-800 safe-bottom">
        <div className="max-w-2xl mx-auto p-3 flex gap-2">
          {step === 0 ? <button className="btn-ghost" onClick={skip}>Passer</button> : <button className="btn-secondary" onClick={() => setStep(step - 1)}><ArrowLeft size={18} />Retour</button>}
          {step < 2 ? <button className="btn-primary flex-1" onClick={() => setStep(step + 1)} data-testid="setup-next">Suivant<ArrowRight size={18} /></button>
            : <button className="btn-success flex-1" onClick={finish} disabled={busy} data-testid="setup-finish"><Check size={18} />Terminer ({validMachines.length} machine{validMachines.length > 1 ? 's' : ''})</button>}
        </div>
      </div>
    </div>
  );
}
