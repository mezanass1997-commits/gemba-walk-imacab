import { useState } from 'react';
import { Modal, Field, useToast } from './ui';
import type { Zone } from '../types';
import { MACHINE_TYPES } from '../lib/defaults';
import { saveMachine } from '../lib/repo';

/** Parse « CODE ; Nom ; Type » (code et type facultatifs) — une machine par ligne */
export function parseMachineLines(text: string, defaultType: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const parts = l.split(/[;\t]/).map((p) => p.trim());
    if (parts.length >= 2) {
      const type = parts[2] ? MACHINE_TYPES.find((t) => t.toLowerCase() === parts[2].toLowerCase()) ?? parts[2] : defaultType;
      return { code: parts[0], name: parts[1] || parts[0], type };
    }
    return { code: '', name: parts[0], type: defaultType };
  });
}

export default function QuickAddMachines({ open, onClose, zones }: { open: boolean; onClose: () => void; zones: Zone[] }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [type, setType] = useState('Extrudeuse');
  const rows = parseMachineLines(text, type);
  async function save() {
    for (const r of rows) await saveMachine({ ...r, zoneId: zoneId || null });
    toast(`${rows.length} machine(s) ajoutée(s)`); setText(''); onClose();
  }
  return (
    <Modal open={open} onClose={onClose} title="Ajout rapide de machines"
      footer={<><button className="btn-secondary flex-1" onClick={onClose}>Annuler</button><button className="btn-primary flex-1" disabled={!rows.length} onClick={save}>Ajouter {rows.length || ''}</button></>}>
      <div className="space-y-3">
        <Field label="Une machine par ligne" hint="Format : Nom   ou   ID ; Nom ; Type   (ex. EXT-01 ; Extrudeuse 1 ; Extrudeuse)">
          <textarea className="input min-h-[160px] font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={'EXT-01 ; Extrudeuse 1\nEXT-02 ; Extrudeuse 2\nGAI-01 ; Gaineuse 1 ; Gaineuse'} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Zone"><select className="input" value={zoneId} onChange={(e) => setZoneId(e.target.value)}><option value="">— Sans zone —</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
          <Field label="Type par défaut"><select className="input" value={type} onChange={(e) => setType(e.target.value)}>{MACHINE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        </div>
      </div>
    </Modal>
  );
}
