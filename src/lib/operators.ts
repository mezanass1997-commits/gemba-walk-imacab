import type { Operator } from '../types';

/** Opérateur relevé sur une inspection ou un écart (id null : nom seul, anciennes données) */
export interface OpRef { id: string | null; name: string }
interface WithOps { operatorIds?: string[]; operatorNames?: string[]; operatorId: string | null; operatorName: string }

/**
 * Opérateurs d'une inspection ou d'un écart. Plusieurs opérateurs possibles (machine conduite à 2, 3 ou 4) ;
 * les anciennes données n'ont qu'un opérateur (operatorId / operatorName).
 */
export function opsOf(r: WithOps): OpRef[] {
  if (r.operatorIds && r.operatorIds.length) return r.operatorIds.map((id, i) => ({ id, name: r.operatorNames?.[i] ?? '' }));
  if (r.operatorId) return [{ id: r.operatorId, name: r.operatorName }];
  if (r.operatorName) return [{ id: null, name: r.operatorName }];
  return [];
}
export const opIdsOf = (r: WithOps): string[] => opsOf(r).map((o) => o.id).filter((x): x is string => !!x);

/** Champs « opérateur » d'une inspection ou d'un écart à partir de la liste choisie (le premier reste dans operatorId) */
export function operatorFields(ops: Operator[]) {
  return {
    operatorIds: ops.map((o) => o.id),
    operatorNames: ops.map((o) => o.name),
    operatorId: ops[0]?.id ?? null,
    operatorName: ops.map((o) => o.name).join(', '),
    operatorMatricule: ops.map((o) => o.matricule).filter(Boolean).join(', ')
  };
}
