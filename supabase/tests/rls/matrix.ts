/**
 * Matrice RLS attendue — source unique de vérité (TST-SEC-01, REQ-SEC-002).
 *
 * `npm run rls:matrix` génère à partir de ce fichier :
 *   - supabase/tests/pgtap/010_rls_matrix.test.sql (tests pgTAP exécutés en CI) ;
 *   - docs/securite/matrice-rls.md (document de revue).
 * Toute table du schéma public absente d'ici fait échouer le test 000.
 *
 * Portée « A » : ligne de l'établissement des acteurs. Portée « B » : autre
 * établissement, refusée à tous. Portée « G » : données globales (référentiels).
 */

export const ACTORS = {
  anon: "Visiteur non connecté (clé publique seule)",
  norole: "Compte actif sans aucun rôle",
  admin1: "Administrateur de A sans MFA (aal1)",
  admin: "Administrateur de A avec MFA (aal2)",
  medecin1: "Médecin de A sans MFA (aal1)",
  medecin: "Médecin de A (aal2, comme tout le personnel ci-dessous)",
  sf: "Sage-femme / infirmier de A (sans can_schedule)",
  agent: "Agent de saisie de A (sans can_schedule)",
  agent_sched: "Agent de saisie de A avec can_schedule",
  lecture: "Lecture seule de A",
  multi: "Administrateur (aal2) et médecin de A",
  grantee: "Médecin de C avec accès accordé valide au patient de A",
  grantee_exp: "Médecin de C avec accès accordé expiré",
  revoked: "Médecin de A dont la session a été révoquée",
} as const;

export type Actor = keyof typeof ACTORS;
export type Op = "select" | "insert" | "update" | "delete";

const MEMBERS: Actor[] = ["admin", "medecin", "sf", "agent", "agent_sched", "lecture", "multi"];
const IDENTITY_WRITERS: Actor[] = ["admin", "medecin", "sf", "agent", "agent_sched", "multi"];
const CLINICAL_READERS: Actor[] = ["medecin", "sf", "lecture", "multi", "grantee"];
const CLINICAL_WRITERS: Actor[] = ["medecin", "sf", "multi"];
const ADMINS: Actor[] = ["admin", "multi"];
const SCHEDULERS: Actor[] = ["medecin", "multi", "agent_sched"];
const APPOINTMENT_READERS: Actor[] = ["medecin", "sf", "lecture", "multi", "agent_sched"];
const ACTIVE_SESSIONS: Actor[] = [
  "norole",
  "admin1",
  "admin",
  "medecin1",
  "medecin",
  "sf",
  "agent",
  "agent_sched",
  "lecture",
  "multi",
  "grantee",
  "grantee_exp",
];

export interface TableSpec {
  family: string;
  scopes: ("A" | "B" | "G")[];
  allowed: Record<Op, Actor[]>;
  /** Champs écrasés dans la copie de la ligne témoin pour le test d'insertion. */
  insertOverrides?: Record<string, unknown>;
  /** Colonne utilisée pour la modification « sans effet » (défaut : id). */
  updateColumn?: string;
  note?: string;
}

const none: Actor[] = [];
const scoped: ("A" | "B")[] = ["A", "B"];

function clinical(extra?: Partial<TableSpec>): TableSpec {
  return {
    family: "Données médicales",
    scopes: scoped,
    allowed: { select: CLINICAL_READERS, insert: CLINICAL_WRITERS, update: CLINICAL_WRITERS, delete: none },
    ...extra,
  };
}

function governance(extra?: Partial<TableSpec>): TableSpec {
  return {
    family: "Gouvernance",
    scopes: scoped,
    allowed: { select: ADMINS, insert: ADMINS, update: ADMINS, delete: none },
    ...extra,
  };
}

const PATIENT2 = (scope: string) => ({ patient_id: `@patient2_${scope}` });

export const TABLES: Record<string, TableSpec> = {
  organizations: {
    family: "Socle",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: none, update: none, delete: none },
  },
  facilities: {
    family: "Socle",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: none, update: ADMINS, delete: none },
    insertOverrides: { code: "FICTNEW" },
  },
  services: {
    family: "Socle",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: ADMINS, update: ADMINS, delete: none },
    insertOverrides: { name: "Autre service fictif" },
  },
  facility_settings: {
    family: "Socle",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: none, update: ADMINS, delete: none },
    updateColumn: "facility_id",
    note: "Créés avec l'établissement (clé service_role).",
  },
  profiles: {
    family: "Socle",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: none, update: ADMINS, delete: none },
    note: "Chacun voit aussi son propre profil ; création par invitation (service_role).",
  },
  user_roles: {
    family: "Socle",
    scopes: scoped,
    allowed: { select: ADMINS, insert: ADMINS, update: ADMINS, delete: none },
    insertOverrides: { role: "lecture_seule" },
    note: "Chacun voit aussi ses propres rôles ; personne ne modifie les siens.",
  },
  patients: {
    family: "Identité",
    scopes: scoped,
    allowed: { select: [...MEMBERS, "grantee"], insert: IDENTITY_WRITERS, update: IDENTITY_WRITERS, delete: none },
  },
  guardians: {
    family: "Identité",
    scopes: scoped,
    allowed: { select: [...MEMBERS, "grantee"], insert: IDENTITY_WRITERS, update: IDENTITY_WRITERS, delete: none },
    insertOverrides: { is_primary: false },
  },
  patient_access_grants: {
    family: "Identité",
    scopes: scoped,
    allowed: { select: [...ADMINS, "grantee"], insert: ADMINS, update: ADMINS, delete: none },
    note: "Le bénéficiaire voit ses propres accès.",
  },
  patient_drafts: {
    family: "Identité",
    scopes: scoped,
    allowed: { select: none, insert: IDENTITY_WRITERS, update: none, delete: none },
    note: "Visible et supprimable par son seul auteur (la ligne témoin appartient à un tiers).",
  },
  patient_information_records: {
    family: "Identité",
    scopes: scoped,
    allowed: { select: [...MEMBERS, "grantee"], insert: IDENTITY_WRITERS, update: none, delete: none },
    note: "Ajout seul.",
  },
  prenatal_treatments: clinical({ insertOverrides: PATIENT2("") }),
  deliveries: clinical({ insertOverrides: PATIENT2("") }),
  birth_measurements: clinical({ insertOverrides: PATIENT2("") }),
  patient_danger_signs: clinical(),
  hospitalizations: clinical(),
  lbw_followups: clinical({
    insertOverrides: { kind: "autre" },
    note: "Un seul suivi en cours par patient et par type.",
  }),
  lbw_followup_events: clinical(),
  consultations: clinical({ note: "Diagnostic et prescription : médecin uniquement (déclencheur)." }),
  measurements: clinical({
    insertOverrides: { kind: "head_circumference", raw_unit: "cm", normalized_unit: "cm" },
    note: "Une mesure par grandeur et par consultation.",
  }),
  feeding_history: clinical(),
  patient_outcomes: clinical(),
  data_quality_flags: clinical(),
  clinical_documents: clinical(),
  growth_results: clinical({
    allowed: { select: CLINICAL_READERS, insert: CLINICAL_WRITERS, update: none, delete: none },
    note: "Résultat figé : seul son remplacement (superseded_by) est permis.",
  }),
  record_versions: {
    family: "Données médicales",
    scopes: scoped,
    allowed: { select: CLINICAL_READERS, insert: none, update: none, delete: none },
    updateColumn: "changed_at",
    note: "Écrit uniquement par déclencheur ; ajout seul.",
  },
  danger_signs: {
    family: "Paramétrage",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: ADMINS, update: ADMINS, delete: none },
    insertOverrides: { code: "autre_signe" },
  },
  validation_rules: {
    family: "Paramétrage",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: ADMINS, update: ADMINS, delete: none },
  },
  appointments: {
    family: "Rendez-vous",
    scopes: scoped,
    allowed: { select: APPOINTMENT_READERS, insert: SCHEDULERS, update: SCHEDULERS, delete: none },
    insertOverrides: { start_at: "2099-01-01T09:00:00Z", end_at: "2099-01-01T09:30:00Z", backdated_reason: null },
  },
  reminder_consents: {
    family: "Rendez-vous",
    scopes: scoped,
    allowed: { select: MEMBERS, insert: IDENTITY_WRITERS, update: IDENTITY_WRITERS, delete: none },
    insertOverrides: { channel: "email" },
    note: "Consentement au rappel par responsable et par canal ; seul le retrait est modifiable.",
  },
  appointment_events: {
    family: "Rendez-vous",
    scopes: scoped,
    allowed: { select: APPOINTMENT_READERS, insert: none, update: none, delete: none },
    updateColumn: "occurred_at",
  },
  growth_reference_sets: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ACTIVE_SESSIONS, insert: none, update: none, delete: none },
    insertOverrides: { code: "FICTIF_TEST_2" },
  },
  growth_reference_series: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ACTIVE_SESSIONS, insert: none, update: none, delete: none },
    insertOverrides: { indicator: "autre_indicateur" },
  },
  growth_reference_values: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ACTIVE_SESSIONS, insert: none, update: none, delete: none },
    insertOverrides: { x_value: 1 },
    updateColumn: "x_value",
  },
  growth_reference_sources: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ACTIVE_SESSIONS, insert: none, update: none, delete: none },
    note: "Fichier officiel d'origine et empreinte ; ajout seul.",
  },
  growth_reference_validators: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ADMINS, insert: none, update: none, delete: none },
    note: "Pédiatres / néonatologistes désignés ; lecture réservée aux administrateurs (aal2), écrits par l'administration technique, révocation seule.",
  },
  growth_reference_validations: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ADMINS, insert: none, update: none, delete: none },
    note: "Les 6 contrôles ; ajout seul ; lecture réservée aux administrateurs (aal2). La validation clinique passe par record_clinical_validation.",
  },
  growth_reference_rules: {
    family: "Référentiels de croissance",
    scopes: ["G"],
    allowed: { select: ACTIVE_SESSIONS, insert: none, update: none, delete: none },
  },
  audit_logs: {
    family: "Audit",
    scopes: scoped,
    allowed: { select: [...ADMINS, ...CLINICAL_READERS], insert: none, update: none, delete: none },
    updateColumn: "occurred_at",
    note: "Ajout seul, y compris pour le propriétaire ; écrit par déclencheur ou log_access().",
  },
  governance_documents: governance({ insertOverrides: { version: "v-test" } }),
  go_live_approvals: governance({
    allowed: { select: ADMINS, insert: ADMINS, update: none, delete: none },
    insertOverrides: { kind: "formation" },
    note: "Validation figée : seul son remplacement est permis.",
  }),
  processing_activities: governance(),
  processors: governance(),
  data_subject_requests: governance(),
  policy_acceptances: {
    family: "Gouvernance",
    scopes: scoped,
    allowed: { select: ADMINS, insert: MEMBERS, update: none, delete: none },
    note: "Chacun accepte pour lui-même et voit ses acceptations ; ajout seul.",
  },
};
