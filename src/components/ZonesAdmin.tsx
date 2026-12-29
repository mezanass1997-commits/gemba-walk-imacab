import { useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2, UserRound } from 'lucide-react';
import type { Machine, Zone } from '../types';
import { deleteMachine, deleteZone, historyCount, saveZone } from '../lib/repo';
import { cx, norm } from '../lib/utils';
import { Field, Modal, useConfirm, useToast } from './ui';
import MachineForm from './MachineForm';
import { useAgents } from './Scope';

const NONE = '_none';
/** Zones et machines (administrateur) : tout s'ajoute à la main ici. Une zone s'ouvre pour montrer ses machines et les agents qui la voient. */
export default function ZonesAdmin({ zones, machines }: { zones: Zone[]; machines: Machine[] }) {
  const toast = useToast(), confirm = useConfirm();
  const agents = useAgents(true).filter((a) => a.actif);
  const [open, setOpen] = useState('');
  const [zone, setZone] = useState<{ id?: string; name: string } | null>(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState<{ machine: Machine | null; zoneId: string } | null>(null);
  const orphans = machines.filter((m) => !zones.some((z) => z.id === m.zoneId));

  async function save() {
    const name = zone?.name.trim(); if (!zone || !name) { setErr('Saisissez le nom de la zone.'); return; }
    if (zones.some((z) => z.id !== zone.id && norm(z.name) === norm(name))) { setErr('Cette zone existe déjà.'); return; }
    const id = await saveZone(name, zone.id);
    toast(zone.id ? 'Zone renommée' : 'Zone ajoutée : ajoutez ses machines'); setZone(null); setOpen(id);
  }
  async function remove(z: Zone) {
    if (await confirm({ title: 'Supprimer la zone ?', danger: true, confirmLabel: 'Supprimer', message: <>Les machines de <b>{z.name}</b> passeront « sans zone ». L'historique est conservé.</> })) { await deleteZone(z.id); toast('Zone supprimée'); }
  }
  async function removeMachine(m: Machine) {
    const n = await historyCount(m.id);
    if (await confirm({ title: 'Supprimer la machine ?', danger: true, confirmLabel: 'Supprimer', message: n
      ? <><b>{m.name}</b> a <b>{n}</b> fiche(s) dans l'historique. L'historique est conservé, mais la machine ne sera plus dans les listes. <b>Conseil :</b> désactivez-la plutôt (crayon, décocher « Machine active »).</>
      : <>Supprimer définitivement <b>{m.name}</b> ?</> })) { await deleteMachine(m.id); toast('Machine supprimée'); }
  }
  const group = (id: string, name: string, list: Machine[], z?: Zone) => {
    const on = open === id, who = agents.filter((a) => a.zones.includes(id)).map((a) => a.name).join(', ');
    return (
      <li key={id} className="rounded-xl bg-slate-50 dark:bg-ink-800 px-3 py-2" data-testid="zone-row">
        <div className="flex items-center gap-1">
          <button type="button" className="flex-1 min-w-0 flex items-center gap-2 text-left min-h-[44px]" onClick={() => setOpen(on ? '' : id)} aria-expanded={on}>
            <ChevronDown size={18} className={cx('shrink-0 text-slate-500 transition', on && 'rotate-180')} />
            <span className="flex-1 min-w-0"><span className="block font-semibold break-words">{name}</span>
              <span className="block text-xs text-slate-500">{list.length} machine(s){z && ` · ${who ? `vue par ${who}` : 'aucun agent'}`}</span></span>
          </button>
          {z && <><button className="btn-ghost !min-h-[40px] !px-2" onClick={() => { setErr(''); setZone({ id: z.id, name: z.name }); }} aria-label={`Renommer ${z.name}`}><Pencil size={16} /></button>
            <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => remove(z)} aria-label={`Supprimer ${z.name}`}><Trash2 size={16} className="text-red-600" /></button></>}
        </div>
        {on && <div className="pt-1 pb-1">
          <ul className="divide-y divide-slate-200 dark:divide-ink-700 mb-2">
            {list.map((m) => (
              <li key={m.id} className={cx('flex items-center gap-2 py-1', !m.active && 'opacity-50')} data-testid="zone-machine">
                <span className="flex-1 min-w-0 text-sm break-words">{m.code && <span className="text-slate-500 mr-1.5">{m.code}</span>}<span className="font-semibold">{m.name}</span>{!m.active && ' · inactive'}</span>
                <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => setForm({ machine: m, zoneId: id })} aria-label={`Modifier ${m.name}`}><Pencil size={15} /></button>
                <button className="btn-ghost !min-h-[40px] !px-2" onClick={() => removeMachine(m)} aria-label={`Supprimer ${m.name}`}><Trash2 size={15} className="text-red-600" /></button>
              </li>
            ))}
            {!list.length && <li className="py-2 text-sm text-slate-500">Aucune machine dans cette zone.</li>}
          </ul>
          {z ? <>
            <button className="btn-primary w-full" onClick={() => setForm({ machine: null, zoneId: id })} data-testid="zone-add-machine"><Plus size={18} />Ajouter une machine</button>
            {!who && <p className="flex gap-1.5 text-xs text-slate-500 mt-2"><UserRound size={14} className="shrink-0" />Aucun agent ne voit cette zone. Donnez-la à un agent dans « Comptes des agents 5S ».</p>}
          </> : <p className="text-xs text-slate-500">Aucun agent ne voit ces machines : ouvrez-les pour choisir leur zone.</p>}
        </div>}
      </li>
    );
  };
  return (
    <div data-testid="zones-admin">
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">Ouvrez une zone pour voir, ajouter, modifier ou supprimer ses machines. L’agent qui a cette zone les voit aussitôt.</p>
      <ul className="space-y-1.5 mb-3">
        {zones.map((z) => group(z.id, z.name, machines.filter((m) => m.zoneId === z.id), z))}
        {orphans.length > 0 && group(NONE, 'Sans zone', orphans)}
        {!zones.length && <li className="text-sm text-slate-500">Aucune zone.</li>}
      </ul>
      <button className="btn-secondary w-full" onClick={() => { setErr(''); setZone({ name: '' }); }} data-testid="add-zone"><Plus size={18} />Ajouter une zone</button>

      <Modal open={!!zone} onClose={() => setZone(null)} title={zone?.id ? 'Renommer la zone' : 'Nouvelle zone'}
        footer={<><button className="btn-secondary flex-1" onClick={() => setZone(null)}>Annuler</button><button className="btn-primary flex-1" onClick={save} data-testid="zone-save">Enregistrer</button></>}>
        <Field label="Nom de la zone"><input className="input" autoFocus value={zone?.name ?? ''} onChange={(e) => { setErr(''); setZone((z) => z && { ...z, name: e.target.value }); }} placeholder="Ex. Extrusion, Câblage, Gainage" data-testid="zone-name" /></Field>
        {err && <div className="text-red-600 font-semibold text-sm mt-2" role="alert">{err}</div>}
      </Modal>
      <MachineForm open={!!form} machine={form?.machine} zones={zones} zoneId={form?.zoneId} onClose={() => setForm(null)} />
    </div>
  );
}
