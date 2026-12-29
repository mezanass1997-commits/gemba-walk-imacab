import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Modal, Field, useToast } from './ui';
import type { Machine, Zone } from '../types';
import { MACHINE_TYPES } from '../lib/defaults';
import { saveMachine } from '../lib/repo';
import { db } from '../db';
import { norm } from '../lib/utils';

export default function MachineForm({ open, onClose, machine, zones, zoneId }: { open: boolean; onClose: () => void; machine?: Machine | null; zones: Zone[]; zoneId?: string }) {
  const toast = useToast();
  const [f, setF] = useState({ code: '', name: '', zoneId: '', type: 'Extrudeuse', description: '', active: true });
  const [err, setErr] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  // toujours à partir du dernier état : une frappe à l'ouverture n'efface pas la présélection (machine, zone…)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    if (open) { setErr(''); setF(machine ? { code: machine.code, name: machine.name, zoneId: machine.zoneId ?? '', type: machine.type, description: machine.description, active: machine.active } : { code: '', name: '', zoneId: zoneId ?? zones[0]?.id ?? '', type: 'Extrudeuse', description: '', active: true }); }
  }, [open, machine?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save(again = false) {
    if (!f.name.trim()) { setErr('Le nom de la machine est obligatoire.'); return; }
    if (!machine) {
      const same = (await db.machines.toArray()).some((m) => (m.zoneId ?? '') === f.zoneId && norm(m.name) === norm(f.name.trim()) && norm(m.code) === norm(f.code.trim()));
      if (same) { setErr('Cette machine existe déjà dans cette zone.'); return; }
    }
    await saveMachine({ ...(machine ? { id: machine.id } : {}), code: f.code.trim(), name: f.name.trim(), zoneId: f.zoneId || null, type: f.type, description: f.description.trim(), active: f.active });
    toast(machine ? 'Machine modifiée' : 'Machine ajoutée');
    if (again) { setErr(''); set({ code: '', name: '', description: '' }); nameRef.current?.focus(); } else onClose();
  }
  return (
    <Modal open={open} onClose={onClose} title={machine ? 'Modifier la machine' : 'Nouvelle machine'}
      footer={<>{machine ? <button className="btn-secondary flex-1" onClick={onClose}>Annuler</button> : <button className="btn-secondary flex-1" onClick={() => save(true)} data-testid="machine-save-new"><Plus size={18} />Enreg. + nouvelle</button>}<button className="btn-primary flex-1" onClick={() => save()} data-testid="machine-save">Enregistrer</button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="ID machine"><input className="input" value={f.code} onChange={(e) => set({ code: e.target.value })} placeholder="EXT-01" data-testid="machine-code" /></Field>
          <div className="col-span-2"><Field label="Nom *"><input ref={nameRef} className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Extrudeuse 1" data-testid="machine-name" /></Field></div>
        </div>
        <Field label="Zone de production">
          <select className="input" value={f.zoneId} onChange={(e) => set({ zoneId: e.target.value })} data-testid="machine-zone">
            <option value="">— Sans zone —</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </Field>
        <Field label="Type de machine">
          <select className="input" value={f.type} onChange={(e) => set({ type: e.target.value })} data-testid="machine-type">
            {[...new Set([...MACHINE_TYPES, f.type])].map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Description (facultatif)"><textarea className="input min-h-[70px]" value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <label className="flex items-center gap-3 py-2"><input type="checkbox" className="w-6 h-6 accent-brand-600" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /><span className="font-semibold">Machine active (à auditer)</span></label>
        {err && <div className="text-red-600 font-semibold text-sm" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}
