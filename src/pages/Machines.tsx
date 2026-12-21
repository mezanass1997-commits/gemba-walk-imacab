import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Trash2, Factory, Search, Power, ListPlus, Loader2 } from 'lucide-react';
import { useData, useIsAdmin } from '../hooks';
import { PageHeader, Empty, useConfirm, useToast } from '../components/ui';
import MachineForm from '../components/MachineForm';
import QuickAddMachines from '../components/QuickAddMachines';
import { deleteMachine, historyCount, saveMachine } from '../lib/repo';
import type { Machine } from '../types';
import { cx, norm } from '../lib/utils';

export default function Machines() {
  const data = useData();
  const admin = useIsAdmin();
  const nav = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [edit, setEdit] = useState<Machine | null | undefined>(undefined);
  const [bulk, setBulk] = useState(false);
  const [q, setQ] = useState('');
  const [zone, setZone] = useState('');
  const [state, setState] = useState<'all' | 'active' | 'inactive'>('all');
  const counts = useMemo(() => { const m = new Map<string, number>(); data.deviations.forEach((d) => m.set(d.machineId, (m.get(d.machineId) ?? 0) + 1)); return m; }, [data.deviations]);
  const list = data.machines.filter((m) => (!zone || m.zoneId === zone) && (state === 'all' || (state === 'active') === m.active) && (!q || norm(`${m.code} ${m.name} ${m.type}`).includes(norm(q))));
  const zoneName = (id: string | null) => data.zones.find((z) => z.id === id)?.name;

  async function remove(m: Machine) {
    const n = await historyCount('machine', m.id);
    const ok = await confirm({ title: 'Supprimer la machine ?', danger: true, confirmLabel: 'Supprimer',
      message: n ? <><b>{m.name}</b> possède <b>{n}</b> inspection(s) dans l'historique. L'historique est conservé (nom de la machine mémorisé), mais la machine ne sera plus configurable. <b>Conseil :</b> désactivez-la plutôt.</> : <>Supprimer définitivement <b>{m.name}</b> ?</> });
    if (ok) { await deleteMachine(m.id); toast('Machine supprimée'); }
  }

  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  return (
    <div>
      <PageHeader title="Machines" subtitle={`${data.machines.filter((m) => m.active).length} active(s) · ${data.machines.length} au total`}
        actions={admin && <>
          <button className="btn-secondary !px-3" onClick={() => setBulk(true)} aria-label="Ajout rapide"><ListPlus size={20} /><span className="hidden sm:inline">Ajout rapide</span></button>
          <button className="btn-primary !px-3" onClick={() => setEdit(null)} data-testid="add-machine"><Plus size={20} /><span className="hidden sm:inline">Ajouter</span></button>
        </>} />
      <div className="grid grid-cols-2 sm:grid-cols-[1fr_auto_auto] gap-2 mb-3">
        <div className="relative col-span-2 sm:col-span-1"><Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input !pl-10 !py-2.5" placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input !py-2.5" value={zone} onChange={(e) => setZone(e.target.value)} aria-label="Zone"><option value="">Toutes zones</option>{data.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
        <select className="input !py-2.5" value={state} onChange={(e) => setState(e.target.value as typeof state)} aria-label="État"><option value="all">Toutes</option><option value="active">Actives</option><option value="inactive">Inactives</option></select>
      </div>
      {data.machines.length === 0 ? <Empty icon={<Factory size={40} />} title="Aucune machine" text={admin ? 'Ajoutez vos machines une par une ou en lot.' : "Aucune machine dans vos zones. Demandez à l'administrateur."} action={admin && <button className="btn-primary" onClick={() => setBulk(true)}><ListPlus size={18} />Ajout rapide</button>} /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5" data-testid="machine-list">
          {list.map((m) => {
            const nOps = data.operators.filter((o) => o.machineIds.includes(m.id) && o.active).length;
            return (
              <div key={m.id} className={cx('card p-3.5 min-w-0', !m.active && 'opacity-60')}>
                <button className="w-full min-w-0 block text-left" onClick={() => nav(`/machines/${m.id}`)}>
                  <div className="flex justify-between gap-2">
                    <div className="font-bold truncate min-w-0">{m.code && <span className="text-slate-500 mr-1">{m.code}</span>}{m.name}</div>
                    <span className="font-extrabold tabular-nums text-amber-600 shrink-0" title="Écarts (tout l'historique)">{counts.get(m.id) ?? 0}</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{[m.type, zoneName(m.zoneId) ?? 'Sans zone'].join(' · ')}{!m.active && ' · INACTIVE'}</div>
                  <div className="text-xs text-slate-500 mt-0.5" data-testid="machine-ops-count">{nOps ? `${nOps} opérateur${nOps > 1 ? 's' : ''}` : 'Aucun opérateur'} · voir la machine</div>
                </button>
                {admin && <div className="flex gap-1.5 mt-2.5">
                  <button className="btn-secondary !min-h-[40px] flex-1 text-sm" onClick={() => setEdit(m)}><Pencil size={16} />Modifier</button>
                  <button className="btn-secondary !min-h-[40px] !px-3" onClick={async () => { await saveMachine({ id: m.id, name: m.name, active: !m.active }); toast(m.active ? 'Machine désactivée' : 'Machine activée', 'info'); }} aria-label={m.active ? 'Désactiver' : 'Activer'} title={m.active ? 'Désactiver' : 'Activer'}><Power size={16} className={m.active ? 'text-emerald-600' : 'text-slate-400'} /></button>
                  <button className="btn-secondary !min-h-[40px] !px-3" onClick={() => remove(m)} aria-label="Supprimer"><Trash2 size={16} className="text-red-600" /></button>
                </div>}
              </div>
            );
          })}
        </div>
      )}
      <MachineForm open={edit !== undefined} machine={edit} zones={data.zones} onClose={() => setEdit(undefined)} />
      <QuickAddMachines open={bulk} onClose={() => setBulk(false)} zones={data.zones} />
    </div>
  );
}
