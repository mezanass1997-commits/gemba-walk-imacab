import { useEffect, useState } from 'react';
import { Modal, Field, useToast } from './ui';
import type { Machine, Operator, Zone } from '../types';
import { saveOperator } from '../lib/repo';
import { cx } from '../lib/utils';
import { useSession } from '../lib/session';

export default function OperatorForm({ open, onClose, operator, machines, zones, presetMachineId }: { open: boolean; onClose: () => void; operator?: Operator | null; machines: Machine[]; zones: Zone[]; presetMachineId?: string }) {
  const toast = useToast();
  const { profile } = useSession();
  // Agent 5S : l'opérateur appartient obligatoirement à une de ses zones
  const agent = !!profile && profile.role !== 'admin';
  const [f, setF] = useState({ name: '', matricule: '', machineIds: [] as string[], zoneId: '', active: true });
  const [err, setErr] = useState('');
  // toujours à partir du dernier état : une frappe à l'ouverture n'efface pas la présélection (machine, zone…)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  useEffect(() => {
    if (!open) return;
    setErr('');
    const preset = machines.find((m) => m.id === presetMachineId);
    setF(operator ? { name: operator.name, matricule: operator.matricule, machineIds: [...(operator.machineIds ?? [])], zoneId: operator.zoneId ?? '', active: operator.active }
      : { name: '', matricule: '', machineIds: preset ? [preset.id] : [], zoneId: preset?.zoneId ?? (agent ? zones[0]?.id ?? '' : ''), active: true });
  }, [open, operator?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!f.name.trim()) { setErr("Le nom de l'opérateur est obligatoire."); return; }
    const first = machines.find((x) => x.id === f.machineIds[0]);
    const zoneId = f.zoneId || first?.zoneId || (agent ? zones[0]?.id : null) || null;
    if (agent && (!zoneId || !profile!.zones.includes(zoneId))) { setErr('Choisissez une de vos zones.'); return; }
    await saveOperator({ ...(operator ? { id: operator.id } : {}), name: f.name.trim(), matricule: f.matricule.trim(), machineIds: f.machineIds, zoneId, active: f.active });
    toast(operator ? 'Opérateur modifié' : 'Opérateur ajouté'); onClose();
  }
  const toggle = (id: string) => setF((x) => ({ ...x, machineIds: x.machineIds.includes(id) ? x.machineIds.filter((y) => y !== id) : [...x.machineIds, id] }));
  const groups = [...zones.map((z) => ({ id: z.id, name: z.name })), { id: null as string | null, name: 'Sans zone' }]
    .map((z) => ({ ...z, machines: machines.filter((m) => m.zoneId === z.id && (m.active || f.machineIds.includes(m.id))) }))
    .filter((g) => g.machines.length);
  return (
    <Modal open={open} onClose={onClose} title={operator ? "Modifier l'opérateur" : 'Nouvel opérateur'}
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" onClick={save} data-testid="operator-save">Enregistrer</button></>}>
      <div className="space-y-3">
        <Field label="Nom complet *"><input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Prénom Nom" data-testid="operator-name" /></Field>
        <Field label="Matricule (facultatif)"><input className="input" value={f.matricule} onChange={(e) => set({ matricule: e.target.value })} data-testid="operator-matricule" /></Field>
        <div>
          <span className="label">Machines / postes ({f.machineIds.length} sélectionné{f.machineIds.length > 1 ? 's' : ''})</span>
          <p className="text-xs text-slate-500 mb-2">Ces opérateurs sont proposés en premier lors de la tour de ligne. Plusieurs choix possibles.</p>
          <div className="space-y-2.5" data-testid="operator-machines">
            {groups.map((g) => (
              <div key={g.id ?? 'none'}>
                <div className="section-title mb-1">{g.name}</div>
                <div className="flex flex-wrap gap-1.5">
                  {g.machines.map((m) => (
                    <button type="button" key={m.id} onClick={() => toggle(m.id)} className={cx(f.machineIds.includes(m.id) ? 'chip-on' : 'chip-off', '!min-h-[38px] !px-3')}>
                      {m.code ? `${m.code} – ` : ''}{m.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!groups.length && <p className="text-sm text-slate-500">Aucune machine configurée.</p>}
          </div>
        </div>
        <Field label={agent ? 'Zone de production' : 'Zone de production (facultatif)'}>
          <select className="input" value={f.zoneId} onChange={(e) => set({ zoneId: e.target.value })} data-testid="operator-zone">
            {!agent && <option value="">— Selon la machine —</option>}{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-3 py-2"><input type="checkbox" className="w-6 h-6 accent-brand-600" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /><span className="font-semibold">Opérateur actif</span></label>
        {err && <div className="text-red-600 font-semibold text-sm" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}
