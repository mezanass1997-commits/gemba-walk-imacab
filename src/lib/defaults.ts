import type { Category, Shift, Severity, DevStatus } from '../types';

export const SEVERITIES: { id: Severity; label: string; color: string }[] = [
  { id: '0', label: '0 %', color: '#64748b' },
  { id: '25', label: '25 %', color: '#16a34a' },
  { id: '50', label: '50 %', color: '#eab308' },
  { id: '75', label: '75 %', color: '#f97316' },
  { id: '100', label: '100 %', color: '#dc2626' }
];
/** Seuil « écart critique » : sévérité ≥ 75 % */
export const CRITICAL_MIN = 75;
export const isCritical = (s: Severity) => Number(s) >= CRITICAL_MIN;
/** Convertit les anciennes valeurs (Faible/Moyenne/Critique) des versions et sauvegardes précédentes */
export function normalizeSeverity(v: unknown): Severity {
  const old: Record<string, Severity> = { faible: '25', moyenne: '50', critique: '100' };
  const s = String(v ?? '').trim().toLowerCase();
  if (old[s]) return old[s];
  const n = Number(s.replace('%', ''));
  if (!Number.isFinite(n)) return '50';
  const levels = [0, 25, 50, 75, 100];
  return String(levels.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))) as Severity;
}
/** Deux statuts : « En cours » et « Soldé ». L'ancien statut « Ouvert » est lu comme « En cours ». */
export const STATUSES: { id: DevStatus; label: string }[] = [
  { id: 'en_cours', label: 'En cours' },
  { id: 'resolu', label: 'Soldé' }
];
export const sevLabel = (s: Severity) => SEVERITIES.find((x) => x.id === s)?.label ?? s;
export const normalizeStatus = (s: unknown): DevStatus => (s === 'resolu' ? 'resolu' : 'en_cours');
export const statusLabel = (s: DevStatus) => (s === 'resolu' ? 'Soldé' : 'En cours');

export const MACHINE_TYPES = ['Extrudeuse', 'Gaineuse', 'Torsadeuse', 'Assembleuse', 'Câbleuse', 'Dévidage', 'Survideuse', 'Tréfileuse', 'Armure', 'Rubanage', 'Injection', 'Montage', 'Bobinoir', 'Chariot élévateur', "Chef d'équipe", 'Autre'];

export const DEFAULT_SHIFTS: Shift[] = [
  { id: 'matin', name: 'Matin', start: '06:00' },
  { id: 'apres-midi', name: 'Après-midi', start: '14:00' },
  { id: 'nuit', name: 'Nuit', start: '22:00' }
];

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-5s', key: '5s', name: '5S', color: '#2b7de9', order: 1, active: true,
    templates: ['Poste mal rangé', 'Sol sale', 'Matériel non rangé', "Absence d'identification", 'Zone encombrée'] },
  { id: 'cat-nc', key: 'nc', name: 'Production NC', color: '#dc2626', order: 2, active: true,
    templates: ['Défaut de diamètre', "Défaut d'isolation", 'Défaut de couleur', 'Défaut de marquage', 'Défaut de torsion', 'Défaut de longueur', 'Autre défaut qualité'] },
  { id: 'cat-dechets', key: 'dechets', name: 'Déchets', color: '#f59e0b', order: 3, active: true,
    templates: ['Perte matière', 'Déchet PVC', 'Déchet PE', 'Déchet cuivre', 'Bobine endommagée', 'Production rejetée'] },
  { id: 'cat-securite', key: 'securite', name: 'Sécurité', color: '#9333ea', order: 4, active: true,
    templates: ['EPI manquant', 'Zone dangereuse', 'Protection machine', 'Risque de manutention'] },
  { id: 'cat-machine', key: 'machine', name: 'Machine / Maintenance', color: '#0d9488', order: 5, active: true,
    templates: ['Fuite', 'Bruit anormal', 'Arrêt machine', 'Défaut mécanique', 'Défaut électrique', 'Problème de réglage'] },
  { id: 'cat-methode', key: 'methode', name: 'Méthode de travail', color: '#db2777', order: 6, active: true,
    templates: ['Mode opératoire non respecté', 'Fiche de poste absente', 'Autocontrôle non réalisé', 'Traçabilité incomplète'] },
  { id: 'cat-matiere', key: 'matiere', name: 'Matière première', color: '#65a30d', order: 7, active: true,
    templates: ['Matière non conforme', 'Matière non identifiée', 'Rupture matière', 'Stockage incorrect'] },
  { id: 'cat-autre', key: 'autre', name: 'Autre', color: '#64748b', order: 8, active: true, templates: [] }
];

/** Palette pour les nouvelles catégories personnalisées */
export const EXTRA_COLORS = ['#0891b2', '#ea580c', '#4f46e5', '#be123c', '#15803d', '#a16207', '#7c3aed', '#0369a1'];
