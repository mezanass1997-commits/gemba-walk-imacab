/** Niveau de sévérité en pourcentage */
export type Severity = '0' | '25' | '50' | '75' | '100';
export type DevStatus = 'ouvert' | 'en_cours' | 'resolu';
export type InspectionStatus = 'en_cours' | 'conforme' | 'ecarts';
export type CategoryKey = '5s' | 'nc' | 'dechets' | 'securite' | 'machine' | 'methode' | 'matiere' | 'autre' | null;

export interface Zone { id: string; name: string; createdAt: string; }

export interface Machine {
  id: string;
  code: string;          // Identifiant machine visible (ex. EXT-01)
  name: string;
  zoneId: string | null;
  type: string;
  description: string;
  active: boolean;
  createdAt: string;
}

export interface Operator {
  id: string;
  name: string;
  matricule: string;
  machineIds: string[];  // machines / postes sur lesquels l'opérateur travaille (plusieurs possibles)
  zoneId: string | null;
  active: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  key: CategoryKey;      // clé système pour les colonnes fixes (5S, NC, Déchets, Sécurité) ; null = personnalisée
  name: string;
  color: string;
  order: number;
  active: boolean;
  templates: string[];   // écarts types proposés dans la liste
  hidden?: string[];     // retirés de la liste par l'administrateur (l'historique les garde)
}

/** Tour à laquelle appartient une fiche : « jour » (suivi journalier) ou « hebdo » (Gemba Walk). Anciennes fiches : matin, apres-midi, nuit. */
export interface Shift { id: string; name: string; }

export interface Round {           // Une tour = date + type (jour ou hebdo)
  id: string;                      // `${date}|${shiftId}`
  date: string;
  shiftId: string;
  shiftName: string;
  status: 'en_cours' | 'terminee';
  startedAt: string;
  completedAt: string | null;
  /** Personnes présentes à la tour */
  participants?: string[];
}

export interface Inspection {
  id: string;
  ref: string;                     // INS-AAAAMMJJ-NNN
  roundId: string;
  date: string;                    // AAAA-MM-JJ
  shiftId: string;
  shiftName: string;
  machineId: string;
  machineCode: string;             // instantanés (historique préservé)
  machineName: string;
  zoneId: string | null;
  zoneName: string;
  /** Anciennes fiches seulement : les opérateurs ne sont plus saisis ni affichés */
  operatorId?: string | null; operatorName?: string; operatorMatricule?: string; operatorIds?: string[]; operatorNames?: string[];
  status: InspectionStatus;
  /** Participants de la tour à laquelle appartient cette fiche */
  participants?: string[];
  createdBy?: string | null;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Deviation {
  id: string;
  ref: string;                     // EC-AAAAMMJJ-NNN
  inspectionId: string;
  date: string;
  time: string;                    // HH:mm
  shiftId: string;
  shiftName: string;
  machineId: string;
  machineCode: string;
  machineName: string;
  zoneId: string | null;
  zoneName: string;
  /** Anciennes fiches seulement (voir Inspection) */
  operatorId?: string | null; operatorName?: string; operatorIds?: string[]; operatorNames?: string[];
  categoryId: string;
  categoryName: string;
  categoryKey: CategoryKey;
  title: string;
  description: string;
  severity: Severity;
  status: DevStatus;
  correctiveAction: string;
  responsible: string;
  resolutionDate: string;
  photoId: string | null;
  /** Photo « état après » prise quand l'écart est soldé (absente des données antérieures) */
  afterPhotoId?: string | null;
  /** Compte qui a saisi l'écart (absent des données importées d'une ancienne sauvegarde) */
  createdBy?: string | null;
  createdByName?: string;
  updatedBy?: string | null;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Photo { id: string; dataUrl: string; createdAt: string; zoneId?: string | null; createdBy?: string | null; }

export interface Setting { key: string; value: unknown; }

/** Compte de l'application (Firebase) */
/** « dechet » : service déchet (Valorisation), qui voit seulement les constats anomalie déchet, dans toutes les zones */
export type Role = 'admin' | 'agent' | 'dechet';
export interface Profile {
  /** identité de l'agent : auteur de ses saisies, ne change jamais */
  uid: string;
  /** compte Firebase qui porte sa connexion : remplacé quand l'administrateur donne un nouveau mot de passe (absent : uid) */
  authUid?: string;
  name: string;
  identifiant: string;
  role: Role;
  /** zones de l'agent 5S (l'administrateur voit toutes les zones) */
  zones: string[];
  actif: boolean;
  createdAt?: string;
}

/* ---------- Constat anomalie déchet : réclamations entre l'agent 5S, le service déchet et la production ---------- */
export type Sens = 'vers_dechet' | 'vers_prod';
export type StatutRecl = 'en_cours' | 'traite';
export interface Reclamation {
  id: string;
  ref: string;                     // R-EXT-001 : suite de numéros par zone
  sens: Sens;
  /* Réclamation : remplie par celui qui constate */
  date: string; delai: string;     // « à faire avant le »
  zoneId: string | null; zoneName: string;
  /** Machine de la zone, ou « Zone déchets » (machineId null) */
  machineId: string | null; machineCode: string; machineName: string;
  benne: string;
  anomalie: string; typeProbleme: string; description: string;
  signalePar: string; serviceSignale: string; serviceAgit: string;
  action: string; impact: string;
  photosAvant: string[];
  /* Traitement : rempli par le service qui agit */
  statut: StatutRecl; actionRealisee: string; traitePar: string; traiteLe: string; photosApres: string[];
  /** Fiche signée par les deux services, en 2 exemplaires */
  signe: boolean;
  createdBy: string | null; createdByName: string; createdAt: string;
  updatedBy: string | null; updatedByName: string; updatedAt: string;
}

/* ---------- Anciens constats (fiche de traitement des déchets de production) : encore lisibles, plus créés ---------- */
export type ConstatStatus = 'en_cours' | 'solde';
/** Ligne du plan d'action (cause / action) ou des actions finales */
export interface WasteAction { id: string; cause: string; action: string; responsable: string; delai: string; etat: ConstatStatus; soldeLe: string; }
export interface Constat {
  id: string;
  ref: string;                     // CA-AAAAMMJJ-NNN
  date: string; time: string;
  /** Machine, ou emplacement libre (machineId null, machineName = l'emplacement) */
  machineId: string | null; machineCode: string; machineName: string;
  zoneId: string | null; zoneName: string;
  /** Anciens constats seulement : les opérateurs ne sont plus saisis ni affichés */
  operatorIds: string[]; operatorNames: string[];
  article: string; lot: string; contenaire: string;
  quantite: number | null;         // kg
  types: string[]; typeAutre: string;
  /** Position du déchet dans le poste : [avant, déchet, après] */
  posNum: string[]; posSpec: string[];
  description: string;
  photoIds: string[];
  actions: WasteAction[];
  /** Décision de la production */
  qteTraiter: number | null; decision: string[]; decisionNote: string;
  decRespNom: string; decRespDate: string; decDirNom: string; decDirDate: string;
  resultats: string; objectif: string;
  finales: WasteAction[];
  /** Validation finale */
  valRespNom: string; valRespDate: string; valDirNom: string; valDirDate: string;
  status: ConstatStatus; soldeLe: string;
  createdBy: string | null; createdByName: string; createdAt: string;
  updatedBy: string | null; updatedByName: string; updatedAt: string;
}
