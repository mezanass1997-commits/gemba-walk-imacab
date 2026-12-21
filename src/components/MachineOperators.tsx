import { useState } from 'react';
import { UserMinus, UserPlus, UserRound } from 'lucide-react';
import { useConfirm, useToast } from './ui';
import OperatorForm from './OperatorForm';
import { saveOperator } from '../lib/repo';
import { canManageOperator, useSession } from '../lib/session';
import type { Machine, Operator, Zone } from '../types';
import { cx } from '../lib/utils';

/** Opérateurs affectés à une machine : affecter, retirer ou créer un opérateur (administrateur ou agent de la zone) */
export function MachineOperators({ machine, operators, machines, zones }: { machine: Machine; operators: Operator[]; machines: Machine[]; zones: Zone[] }) {
  useSession(); // se met à jour si les zones de l'agent changent
  const toast = useToast();
  const confirm = useConfirm();
  const [creating, setCreating] = useState(false);
  const assigned = operators.filter((o) => o.machineIds.includes(machine.id)).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'fr'));
  const candidates = operators.filter((o) => o.active && !o.machineIds.includes(machine.id) && canManageOperator(o)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const canAdd = canManageOperator({ zoneId: machine.zoneId });

  async function assign(id: string) {
    const o = operators.find((x) => x.id === id);
    if (!o) return;
    await saveOperator({ id: o.id, name: o.name, machineIds: [...o.machineIds, machine.id] });
    toast(`${o.name} affecté à ${machine.name}`);
  }
  async function remove(o: Operator) {
    if (!(await confirm({ title: 'Retirer cet opérateur de la machine ?', confirmLabel: 'Retirer',
      message: <><b>{o.name}</b> ne sera plus proposé sur <b>{machine.name}</b>. Il reste dans la liste des opérateurs et l'historique est conservé.</> }))) return;
    await saveOperator({ id: o.id, name: o.name, machineIds: o.machineIds.filter((x) => x !== machine.id) });
    toast(`${o.name} retiré de ${machine.name}`, 'info');
  }

  return (
    <section className="card p-4 mb-3" data-testid="machine-operators">
      <h2 className="font-bold mb-2">Opérateurs de la machine ({assigned.length})</h2>
      {assigned.length ? (
        <ul className="divide-y divide-slate-100 dark:divide-ink-800 mb-3">
          {assigned.map((o) => (
            <li key={o.id} className={cx('flex items-center gap-2 py-2', !o.active && 'opacity-60')} data-testid="mo-row">
              <UserRound size={18} className="text-slate-500 shrink-0" />
              <span className="flex-1 min-w-0"><span className="font-semibold">{o.name}</span>{o.matricule && <span className="text-xs text-slate-500"> · {o.matricule}</span>}{!o.active && <span className="text-xs text-slate-500"> · inactif</span>}
                {!canManageOperator(o) && <span className="block text-xs text-slate-500">Autre zone : modifiable par l’administrateur</span>}</span>
              {canManageOperator(o) && <button className="btn-ghost !min-h-[40px] !px-2.5 text-red-600 text-sm" onClick={() => remove(o)} aria-label={`Retirer ${o.name}`}><UserMinus size={18} />Retirer</button>}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500 mb-3">Aucun opérateur affecté.</p>}
      {canAdd && (
        <div className="grid sm:grid-cols-[1fr_auto] gap-2">
          <select className="input !py-2.5" value="" onChange={(e) => e.target.value && assign(e.target.value)} aria-label="Affecter un opérateur" data-testid="mo-assign" disabled={!candidates.length}>
            <option value="">{candidates.length ? '+ Affecter un opérateur existant…' : 'Aucun autre opérateur disponible'}</option>
            {candidates.map((o) => <option key={o.id} value={o.id}>{o.name}{o.matricule ? ` (${o.matricule})` : ''}</option>)}
          </select>
          <button className="btn-secondary" onClick={() => setCreating(true)} data-testid="mo-new"><UserPlus size={18} />Nouvel opérateur</button>
        </div>
      )}
      <OperatorForm open={creating} onClose={() => setCreating(false)} operator={null} machines={machines} zones={zones} presetMachineId={machine.id} />
    </section>
  );
}
