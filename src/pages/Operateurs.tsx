import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Pencil, Trash2, Users, Search, Power, Loader2 } from 'lucide-react';
import { useData, useIsAdmin } from '../hooks';
import { PageHeader, Empty, useConfirm, useToast } from '../components/ui';
import OperatorForm from '../components/OperatorForm';
import { deleteOperator, historyCount, saveOperator } from '../lib/repo';
import type { Operator } from '../types';
import { cx, norm } from '../lib/utils';
import { canManageOperator, useSession } from '../lib/session';
import { opIdsOf } from '../lib/operators';

export default function Operateurs() {
  const data = useData();
  const admin = useIsAdmin();
  const { profile } = useSession();
  // L'agent 5S peut ajouter des opérateurs dans ses zones
  const canAdd = admin || !!profile?.zones.length;
  // Supprimer : seulement si l'opérateur n'a pas de machine hors des zones de l'agent
  const canDelete = (o: Operator) => canManageOperator(o) && (admin || o.machineIds.every((id) => data.machines.some((m) => m.id === id)));
  const nav = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [edit, setEdit] = useState<Operator | null | undefined>(undefined);
  const [q, setQ] = useState('');
  const [machine, setMachine] = useState('');
  const [zone, setZone] = useState('');
  const counts = useMemo(() => { const m = new Map<string, number>(); data.deviations.forEach((d) => opIdsOf(d).forEach((id) => m.set(id, (m.get(id) ?? 0) + 1))); return m; }, [data.deviations]);
  const inspCounts = useMemo(() => { const m = new Map<string, number>(); data.inspections.filter((i) => i.status !== 'en_cours').forEach((i) => opIdsOf(i).forEach((id) => m.set(id, (m.get(id) ?? 0) + 1))); return m; }, [data.inspections]);
  const machineOf = (id: string | null) => data.machines.find((m) => m.id === id);
  const zonesOf = (o: Operator) => new Set([o.zoneId, ...o.machineIds.map((id) => machineOf(id)?.zoneId)].filter(Boolean));
  const list = data.operators.filter((o) => (!machine || o.machineIds.includes(machine)) && (!zone || zonesOf(o).has(zone)) && (!q || norm(`${o.name} ${o.matricule}`).includes(norm(q))));

  async function remove(o: Operator) {
    const n = await historyCount('operator', o.id);
    const ok = await confirm({ title: "Supprimer l'opérateur ?", danger: true, confirmLabel: 'Supprimer',
      message: n ? <><b>{o.name}</b> apparaît dans <b>{n}</b> inspection(s). L'historique est conservé (nom mémorisé). <b>Conseil :</b> désactivez-le plutôt.</> : <>Supprimer définitivement <b>{o.name}</b> ?</> });
    if (ok) { await deleteOperator(o.id); toast('Opérateur supprimé'); }
  }

  if (data.loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin" /></div>;
  return (
    <div>
      <PageHeader title="Opérateurs" subtitle={`${data.operators.filter((o) => o.active).length} actif(s) · ${data.operators.length} au total`}
        actions={canAdd && <button className="btn-primary !px-3" onClick={() => setEdit(null)} data-testid="add-operator"><Plus size={20} /><span className="hidden sm:inline">Ajouter</span></button>} />
      <div className="grid grid-cols-2 sm:grid-cols-[1fr_auto_auto] gap-2 mb-3">
        <div className="relative col-span-2 sm:col-span-1"><Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input !pl-10 !py-2.5" placeholder="Nom ou matricule" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input !py-2.5" value={machine} onChange={(e) => setMachine(e.target.value)} aria-label="Machine"><option value="">Toutes machines</option>{data.machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <select className="input !py-2.5" value={zone} onChange={(e) => setZone(e.target.value)} aria-label="Zone"><option value="">Toutes zones</option>{data.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
      </div>
      {data.operators.length === 0 ? <Empty icon={<Users size={40} />} title="Aucun opérateur" text="Ajoutez les opérateurs de votre équipe pour les sélectionner rapidement pendant la tour." action={canAdd && <button className="btn-primary" onClick={() => setEdit(null)}><Plus size={18} />Ajouter un opérateur</button>} /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5" data-testid="operator-list">
          {list.map((o) => (
            <div key={o.id} className={cx('card p-3.5 min-w-0', !o.active && 'opacity-60')}>
              <button className="w-full min-w-0 block text-left" onClick={() => nav(`/operateurs/${o.id}`)}>
                <div className="flex justify-between gap-2">
                  <div className="font-bold truncate">{o.name}{o.matricule && <span className="text-xs text-slate-500 font-medium"> · {o.matricule}</span>}</div>
                  <span className="font-extrabold tabular-nums text-amber-600 shrink-0">{counts.get(o.id) ?? 0}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5 truncate">{o.machineIds.map((id) => machineOf(id)?.name).filter(Boolean).join(', ') || 'Sans machine attitrée'} · {inspCounts.get(o.id) ?? 0} inspection(s){!o.active && ' · INACTIF'}</div>
              </button>
              {canManageOperator(o) && <div className="flex gap-1.5 mt-2.5">
                <button className="btn-secondary !min-h-[40px] flex-1 text-sm" onClick={() => setEdit(o)}><Pencil size={16} />Modifier</button>
                <button className="btn-secondary !min-h-[40px] !px-3" onClick={async () => { await saveOperator({ id: o.id, name: o.name, active: !o.active }); toast(o.active ? 'Opérateur désactivé' : 'Opérateur activé', 'info'); }} aria-label={o.active ? 'Désactiver' : 'Activer'}><Power size={16} className={o.active ? 'text-emerald-600' : 'text-slate-400'} /></button>
                {canDelete(o) && <button className="btn-secondary !min-h-[40px] !px-3" onClick={() => remove(o)} aria-label="Supprimer"><Trash2 size={16} className="text-red-600" /></button>}
              </div>}
            </div>
          ))}
        </div>
      )}
      <OperatorForm open={edit !== undefined} operator={edit} machines={data.machines} zones={data.zones} onClose={() => setEdit(undefined)} />
    </div>
  );
}
