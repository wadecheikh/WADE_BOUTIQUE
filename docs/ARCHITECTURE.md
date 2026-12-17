# Architecture — Dossier pédiatrique

Version 1.0 (phase 9). Ce document résume l'architecture validée ; le détail (schéma
relationnel, RLS, notifications, gouvernance) est versionné au fil des phases.

## Pile technique

| Couche        | Choix                                                                        |
| ------------- | ---------------------------------------------------------------------------- |
| Application   | Next.js 16 (App Router), React 19, TypeScript strict                         |
| Interface     | Tailwind CSS 4, shadcn/ui (Radix), lucide-react                              |
| Formulaires   | React Hook Form + Zod (mêmes schémas côté client et serveur)                 |
| Données       | Supabase : Postgres + RLS, Auth, Storage (phases 2-3)                        |
| Hébergement   | Vercel ; tâches planifiées toutes les 15 min (plan Pro, ou pg_cron en repli) |
| Notifications | Interface `NotificationProvider` ; SMS Orange en principal (phase 10)        |
| Graphiques    | Recharts (phase 8)                                                           |
| Tests         | Vitest, fast-check, Playwright, pgTAP (phase 3)                              |

## Principes

1. **La RLS est la barrière d'accès.** Toute lecture ou écriture utilisateur passe par un
   client Supabase authentifié. La clé `service_role` est réservée aux tâches système
   dans des modules `server-only`.
2. **Séparation administratif / médical** : identité et coordonnées d'un côté, données
   cliniques dans des tables distinctes.
3. **Aucune suppression physique** d'un dossier médical : archivage.
4. **Logique clinique pure et testée** (`src/lib/domain/`), comparée aux outils officiels.
5. **Aucune donnée personnelle dans les URL ni dans les journaux techniques.**

## Arborescence

```
src/
├── app/            # routes : (auth)/connexion, (app)/tableau-de-bord, patients, rendez-vous, …
├── components/     # ui/ (shadcn), layout/, feedback/, forms/, charts/
├── config/         # nom de l'application, navigation
├── features/       # un dossier par module métier (à partir de la phase 5)
├── lib/            # env, security/ (csp, logger, masquage), domain/, supabase/, notifications/
└── proxy.ts        # CSP à nonce par requête (anciennement « middleware »)
tests/              # unit/ (Vitest), e2e/ (Playwright)
scripts/            # traçabilité, analyse du bundle client
docs/               # architecture, validation, juridique (projets)
supabase/           # migrations, seed fictif, tests pgTAP et matrice RLS
```

## Décisions d'architecture

### ADR-001 — Rendu à la demande, sans Cache Components

Next.js 16 propose le pré-rendu partiel (`cacheComponents`). Sa documentation indique
qu'il est **incompatible avec une CSP à nonce**. Pour une application de données de
santé, la CSP stricte est prioritaire : `cacheComponents` est désactivé et toutes les
pages sont rendues à la demande (`await connection()` dans le layout racine). Aucune
donnée patient n'est mise en cache côté serveur ; les réponses portent
`Cache-Control: private, no-store`.

À réévaluer lors de la prochaine version majeure de Next.js, qui doit rendre ces
options obligatoires.

### ADR-002 — CSP : scripts par nonce, styles en ligne autorisés

- `script-src 'self' 'nonce-…' 'strict-dynamic'` : aucun script en ligne non signé.
- `style-src 'self' 'unsafe-inline'` : nécessaire car Radix (verrouillage du défilement)
  et Sonner injectent des balises `<style>` sans nonce, et Recharts utilise des
  attributs `style`. Le risque résiduel (injection CSS) est faible comparé aux scripts.
- `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.

### ADR-003 — Application non indexable

`X-Robots-Tag: noindex`, métadonnées `robots` et `robots.txt` interdisent l'indexation.

### ADR-004 — Aucun client Supabase dans le navigateur, session en cookies httpOnly

- Le navigateur ne contacte jamais Supabase : toutes les lectures et écritures passent
  par des Server Components, Server Actions ou Route Handlers, avec le client
  `createSupabaseServerClient()` (clé publiable + session de l'utilisateur, RLS appliquée).
- Les cookies de session sont `httpOnly` (et `Secure` hors développement) : un script
  injecté ne peut pas lire le jeton. `@supabase/ssr` les crée par défaut lisibles par
  JavaScript ; ce réglage est donc imposé dans `sessionCookieOptions()`.
- La CSP garde `connect-src 'self'`.
- Le proxy rafraîchit la session à chaque navigation, en conservant le nonce CSP.
- Conséquence : pas de temps réel Supabase côté navigateur. Si un besoin apparaît, il
  fera l'objet d'une nouvelle décision.

### ADR-005 — Garde-fou entre environnements

`SUPABASE_PRODUCTION_PROJECT_REF` (identifiant public, non secret) est déclaré dans
chaque environnement. Hors production, tout client Supabase refuse de se connecter à
ce projet ; en production, il refuse tout autre projet. Le client `service_role` est
limité à trois usages déclarés (rappels, invitations, import des référentiels).

### ADR-006 — Autorisations dans la base (phase 3)

- Toute table du schéma `public` a la RLS **activée et forcée**. `anon` n'a aucun privilège ; `authenticated` n'a que
  les privilèges nécessaires (aucun `DELETE` sauf ses brouillons, aucun `TRUNCATE`).
- Les politiques s'appuient sur des fonctions du schéma `private` (non exposé par l'API). Elles renvoient la **liste des
  établissements** où l'utilisateur a tel rôle, appelée une seule fois par requête :
  `facility_id = any ((select private.clinical_reader_facilities())::uuid[])`.
- Chaque fonction vérifie d'abord que la **session du jeton existe encore** (`auth.sessions`) et que le compte est actif :
  une révocation coupe l'accès à la requête suivante, sans attendre l'expiration du jeton.
- Le rôle **administrateur n'est retenu qu'en MFA (aal2)** et ne donne pas accès au contenu clinique.
- Auteur, dates, établissement, numéro de dossier, valeur normalisée d'une mesure et chemin d'un document sont
  **imposés par des déclencheurs** : le client ne peut pas les forcer.
- `forbid_column_change` fige le rattachement d'une ligne (patient, établissement) après création.

### ADR-007 — Journal d'audit chaîné et historique des versions

- `audit_logs` : ajout seul (déclencheurs `UPDATE`/`DELETE`/`TRUNCATE` qui refusent, même au propriétaire), noms de
  champs uniquement, contexte limité à une liste blanche de clés, chaînage `row_hash = sha256(prev_hash | contenu)`.
  `private.verify_audit_chain()` signale la première entrée altérée.
- Un verrou consultatif sérialise l'écriture dans le journal : c'est le prix d'une chaîne unique. Le débit sera mesuré
  en préproduction.
- Le contenu avant modification est conservé dans `record_versions`, protégé par la même RLS que la donnée.
- Lectures, exports et impressions passent par `public.log_access()` (seule fonction `security definer` exposée).

### ADR-008 — Tests de base de données sur une base jetable

- `scripts/db-test.sh` crée une base Postgres locale, charge une **simulation minimale de Supabase**
  (`supabase/tests/support/supabase-stub.sql` : rôles, `auth.uid()`, `auth.jwt()`, `auth.sessions`, `storage`, et les
  privilèges par défaut larges de Supabase), applique les migrations puis exécute pgTAP.
- La matrice RLS attendue est décrite **une seule fois** (`supabase/tests/rls/matrix.ts`) ; le test pgTAP et le document
  `docs/securite/matrice-rls.md` en sont générés. Une table absente de la matrice fait échouer la CI.
- Limite : la simulation n'est pas Supabase. Les tests seront rejoués sur le projet de développement dès qu'il sera
  joignable (voir `docs/validation/risques-acceptes.md`).

### ADR-009 — Référentiels de croissance : import contrôlé et moteur sans valeur embarquée (phase 3b)

- Les valeurs de référence ne figurent **jamais** dans le code : elles viennent des fichiers
  numériques officiels (OMS, INTERGROWTH-21st), importés par des scripts d'administration
  (`scripts/growth/`) exécutés hors de l'application et du build.
- Chaîne : fichier original haché et archivé (bucket privé `reference-sources`) → schéma
  `reference_staging` non exposé → publication « en attente » inactive → 6 contrôles
  enregistrés (`growth_reference_validations`, ajout seul) → activation, refusée par la base
  tant qu'un contrôle manque. Toute correction crée une nouvelle version.
- La validation clinique n'est jamais saisie par l'opérateur d'import : seul le pédiatre /
  néonatologiste **désigné** l'enregistre depuis son compte (aal2, rôle médecin actif), via
  `public.record_clinical_validation` ; l'importateur ne peut pas valider (séparation des tâches).
- Lecture des contrôles et des désignations de validateurs : administrateurs en aal2 uniquement.
- Bucket `reference-sources` : xlsx, csv (fichiers officiels), json (rapports) et pdf. Le PDF
  est accepté **uniquement pour les pièces signées** (validation écrite, preuve de licence) ;
  un fichier officiel en PDF est refusé par les scripts d'import (aucune extraction de valeurs).
- Moteur pur (`src/lib/growth/`) : LMS (restreinte OMS au-delà de ±3 pour les indicateurs
  pondéraux), lignes z/centiles sans extrapolation, conversions, âges ; chaque résultat porte
  référentiel, version et version du moteur. Le choix du référentiel se fait uniquement par
  les règles validées stockées en base.
- La conformité aux outils officiels n'est pas affirmée par les tests unitaires : elle est
  établie par `growth:reference-compare` sur les sorties de WHO Anthro, AnthroPlus et des
  calculateurs INTERGROWTH-21st, puis validée par écrit (RA-11 à RA-14).

### ADR-010 — Authentification : invitation, mot de passe et double authentification pour tous (phase 4)

- **Comptes sur invitation uniquement** : l'inscription libre est désactivée dans Supabase Auth.
  Un administrateur de l'établissement (aal2) invite une adresse, choisit le rôle ; le compte Auth
  et le profil sont créés avec la clé `service_role` (usage déclaré `user-invitation`), le rôle
  avec le client de l'administrateur (RLS et journal d'audit). Le premier administrateur est créé
  par `npm run auth:bootstrap-admin` (confirmation explicite du projet cible, refus de la
  production sans `--production`).
- **Connexion** : adresse e-mail + mot de passe (12 caractères minimum), puis code **TOTP**.
  La double authentification est **exigée de tout le personnel**, et pas seulement des
  administrateurs : décision prise faute de réponse aux options proposées, réversible.
  Elle est appliquée **par la base** (migration `20261217000100`) : en aal1, aucun rôle n'ouvre
  d'accès ; seuls son profil, ses rôles et les référentiels restent lisibles, pour permettre
  l'activation du second facteur. Un jeton obtenu avec le seul mot de passe (appel direct de
  l'API avec la clé publique) ne donne donc accès à aucun dossier.
- **Parcours** : `decideAccess` (fonction pure) oriente vers connexion → activation ou
  vérification du code → accès en attente (compte désactivé ou sans rôle) → application.
  `requireStaff()` est appelé par la mise en page **et par chaque page et action serveur**
  (une mise en page ne protège ni les actions serveur ni les pages rendues en parallèle).
- **Liens e-mail** (invitation, réinitialisation) : page `/auth/confirmer`, le jeton n'est
  consommé qu'après un clic, pour que les antivirus de messagerie ne l'utilisent pas à la place
  de la personne. Un compte déjà protégé par un second facteur doit le valider avant de changer
  de mot de passe.
- **Messages génériques** : la connexion et la réinitialisation ne révèlent jamais si un compte
  existe ; aucun e-mail, mot de passe ni code n'est journalisé. Le chemin de retour (`suite`)
  est limité aux chemins internes (pas de redirection ouverte).
- **Inactivité** : déconnexion automatique après la durée de l'établissement
  (`facility_settings.inactivity_timeout_minutes`, la plus courte s'il y en a plusieurs),
  activité partagée entre onglets, avertissement une minute avant ; la déconnexion révoque
  la session côté serveur. La minuterie s'exécute dans le navigateur (RA-16).
- Réglages à faire dans le tableau de bord Supabase : `docs/exploitation/authentification.md`.

### ADR-011 — Registre des patients : fonctions sous RLS, recherche en POST, consultation journalisée (phase 5)

- **Fonctions de la base exécutées avec les droits de l'utilisateur** (`SECURITY INVOKER`,
  migration `20261218000100`) : `search_patients`, `find_possible_duplicates`,
  `create_patient_record`. La RLS s'applique comme pour une requête directe ; ces fonctions
  n'ajoutent que des garde-fous (longueurs, échappement des caractères de recherche,
  transaction unique). La liste des fonctions `SECURITY DEFINER` du schéma exposé ne change pas.
- **Création atomique** : patient, responsable principal et remise de la notice d'information
  sont enregistrés ensemble ou pas du tout. Le numéro de dossier reste attribué par la base.
- **Doublons** : même établissement, même date de naissance et nom proche (similarité de
  trigrammes). La base refuse la création (`WBDUP`) tant que l'utilisateur n'a pas confirmé
  explicitement qu'il s'agit d'un autre enfant ; aucune fusion automatique, aucune recherche
  dans un autre établissement (RA-20).
- **Recherche** : envoyée en POST à une action serveur ; le texte recherché n'apparaît ni dans
  l'URL ni dans les journaux (REQ-SEC-010). Seul paramètre d'URL du registre : l'identifiant
  opaque d'un brouillon.
- **Fiche patient** : `log_access('read_record')` est appelé **avant** toute lecture ; un échec
  de journalisation empêche l'affichage ; un dossier inexistant ou interdit donne la même page
  « introuvable ». Le titre de l'onglet ne contient aucun nom. Coordonnées masquées par défaut.
- **Parcours de création** : identité → responsable → notice → vérification ; la case de remise
  de la notice n'est jamais cochée par défaut et cite la version approuvée en vigueur. Les
  brouillons sont gardés en base (auteur seul, 30 jours), jamais dans le navigateur. Les étapes
  cliniques (anténatal, accouchement, mensurations, signes de danger, hospitalisation) arrivent
  en phase 6.

### ADR-012 — Naissance (étapes C à G) : saisie clinique sous RLS, plausibilité confiée aux règles validées (phase 6)

- **Schéma complété** (migration `20261219000100`) avec les champs du cahier des charges :
  sulfate de magnésium, antibiotiques, autres traitements ; modalité de l'accouchement, détails
  de la réanimation, hospitalisation après la naissance ; périmètre thoracique ; présence,
  gravité et action pour chaque signe de danger ; établissement d'accueil, diagnostic clinique
  et mode de sortie de l'hospitalisation. La date et l'heure de l'accouchement sont celles de la
  naissance (identité) : pas de double saisie.
- **Mensurations de naissance** dans `measurements` (contexte `birth`, une ligne par grandeur),
  source unique des futures courbes. Enregistrées par `save_birth_measurements`
  (`SECURITY INVOKER`) : une valeur absente n'efface rien ; une correction met à jour la ligne et
  l'ancienne valeur reste dans `record_versions`.
- **Plausibilité** : seules les règles actives et validées de l'établissement
  (`validation_rules`, désormais par contexte) s'appliquent. Hors limites bloquantes : refus
  (`WBBLK`). Hors limites d'alerte : la base exige une confirmation explicite (`WBWRN`), puis
  enregistre la valeur telle quelle et ouvre un signalement (`data_quality_flags`). Aucune limite
  n'est codée dans l'application (RA-24).
- **Catégorie de poids de naissance** : fonction pure `classifyBirthWeight` avec les seuils de
  `facility_settings`, toujours accompagnée de la règle appliquée et de la mention « pas un
  diagnostic ».
- **Droits** : saisie par le médecin et la sage-femme / l'infirmier ; lecture seule pour le compte
  en lecture ; l'agent de saisie ne voit pas les données cliniques ; diagnostic clinique de
  l'hospitalisation réservé au médecin (déclencheur), comme pour les consultations.
- **Signes de danger** : catalogue global repris de la liste du cahier des charges, complétable par
  l'établissement ; chaque évaluation (`record_danger_signs`) enregistre les signes évalués,
  présents ou absents, sans réponse présélectionnée.

### ADR-013 — Suivi du faible poids de naissance et méthode kangourou (phase 6b)

- **Tables existantes complétées** (migration `20261220000100`) : `lbw_followups` reçoit la pesée
  initiale (`initial_measurement_id`), la date et le motif d'arrêt ; `lbw_followup_events` devient
  typé (observation kangourou, problème, conseil, autre) avec statut de la méthode, durée
  quotidienne estimée en minutes, personne qui la pratique, difficultés et conseils. RLS, audit,
  historique des versions et interdiction de suppression sont hérités de la migration 0300.
- **Pesée initiale** : `start_lbw_followup` (`SECURITY INVOKER`) l'enregistre dans `measurements`
  (contexte `followup`) avec les mêmes règles de plausibilité que la naissance (`WBBLK`, `WBWRN`,
  signalement), pour qu'elle alimente les futures courbes.
- **Cohérence imposée par la base** : début du suivi entre la naissance et aujourd'hui ; un seul
  suivi en cours par patient et par type ; étapes datées dans la période du suivi, jamais dans le
  futur ; arrêt avec motif, non antérieur aux étapes enregistrées ; champs kangourou réservés aux
  observations kangourou et impossibles si la méthode n'a pas commencé.
- **Âge au début du suivi** calculé à l'affichage (chronologique et, si le terme est connu, corrigé
  sur 40 SA) ; **frise chronologique** construite côté serveur (naissance, hospitalisations,
  ouverture, étapes et arrêt des suivis) par une fonction pure testée.
- Arrêter un suivi ne supprime rien ; la correction d'une date reste tracée dans `record_versions`.

### ADR-014 — Consultations, mensurations, documents joints et impression (phase 7)

- **Table `consultations` complétée** (migration `20261221000100`) : professionnel, constantes,
  alimentation, problèmes observés, conduite à tenir, prochain rendez-vous (date indicative),
  annulation motivée (`archived_at`, `archive_reason`) au lieu d'une suppression.
- **Professionnel** : par défaut l'auteur ; sinon un médecin ou une sage-femme / un infirmier
  actif de l'établissement, vérifié par la base. La liste proposée vient de
  `list_facility_clinicians` (`SECURITY INVOKER`, qui appelle une fonction privée) : nom et rôle
  seulement, pour les lecteurs cliniques de l'établissement.
- **Mensurations** dans `measurements` (contexte `consultation`, une ligne par grandeur et par
  consultation ; longueur couchée ou taille debout), via `save_consultation` avec les règles de
  plausibilité de l'établissement (`WBBLK`, `WBWRN`, signalement). Une correction met à jour et
  conserve l'ancienne version ; une valeur non resaisie n'est jamais effacée.
- **Diagnostic et prescription** : envoyés seulement par un médecin ; une correction par la
  sage-femme ne les modifie pas (`p_set_physician_fields`), le déclencheur de 0300 reste la garantie.
- **Documents joints** : action serveur limitée à 4 Mo (limite Vercel, RA-33) ; type déduit du
  contenu, empreinte SHA-256 calculée par le serveur, chemin calculé par la base, dépôt sous RLS
  dans le compartiment privé. Téléchargement par une route serveur qui vérifie les droits,
  journalise (`document_download`) puis redirige vers une URL signée de 60 secondes.
- **Présentation** : tableau chronologique, frise et fiche détaillée imprimable. L'impression
  exige un motif et est journalisée (`print`) avant l'ouverture de la boîte d'impression ; la
  navigation est masquée à l'impression.

### ADR-015 — Courbes de croissance (phase 8)

- **Points du patient** construits à partir de `measurements` (consultations annulées exclues) :
  poids (affiché en kg, saisie d'origine conservée), longueur ou taille, périmètre crânien,
  périmètre brachial ; IMC et poids pour la longueur ou la taille à partir d'un poids et d'une
  longueur de la même consultation, sinon du même jour (RA-41). Le point de naissance fait partie
  de la courbe de poids.
- **Choix du référentiel** : règles `growth_reference_rules` validées (`selectRule`), référentiel
  validé ET actif, série du sexe de l'enfant (ou mixte). Aucune règle, plusieurs règles, sexe
  indéterminé ou âge gestationnel requis inconnu : pas de calcul, la raison est affichée. Aucune
  valeur de référence dans le code : les lignes de z sont calculées depuis les tables importées.
- **Résultats** (migration `20261222000100`) : `growth_results.indicator`, un seul résultat
  courant par (mesure, indicateur), contrainte vérifiée en fin de transaction ;
  `record_growth_result` (`SECURITY INVOKER`) insère le nouveau résultat puis marque l'ancien
  remplacé, et ne crée rien si le calcul est identique. La base copie le code et la version du
  référentiel et vérifie la cohérence indicateur / nature de la mesure / série. L'enregistrement
  se fait sur action explicite d'un soignant (RA-42) ; un calcul qui diffère du résultat
  enregistré est signalé, jamais substitué en silence.
- **Affichage** (Recharts, composant client recevant des données déjà calculées par le serveur) :
  lignes z −3, −2, 0, +2, +3 activables, tracées sur l'âge utilisé pour le calcul ; âge
  chronologique ou corrigé ; infobulle et tableau des valeurs (z-score, percentile, référence,
  état d'enregistrement) ; tracé interrompu au-delà de 60 jours et à chaque changement de
  référence (RA-38) ; valeur hors plage, inhabituelle ou signalée par un contrôle qualité marquée
  par une forme distincte et un libellé « à vérifier », sans interprétation. Attribution
  (nom, éditeur, version, code) et avertissement clinique sur la page et à l'impression.
- **Impression** : même composant que la fiche de consultation (`PrintRecord`), motif obligatoire
  journalisé (`print`, document `courbes_croissance`).

### ADR-016 — Rendez-vous (phase 9)

- **Schéma** (migration `20261223000100`) : `appointments` reçoit un motif interne (`reason`,
  jamais repris dans un rappel), un motif d'annulation obligatoire pour « annulé », un canal de
  rappel (`aucun`, `email`, `sms`) et le responsable destinataire. Le type reste une catégorie
  neutre (`suivi`, `controle`, `premiere_visite`, `autre`). La durée est la différence fin − début.
- **Règles en base** (déclencheurs) : professionnel soignant actif de l'établissement, service
  actif du même établissement, aucun rendez-vous pour un dossier archivé ; transitions de statut
  limitées (planifié ↔ confirmé, puis réalisé, absent, annulé ou reporté ; correction absent ↔
  réalisé) ; réalisé et absent seulement à partir de l'heure ; un rendez-vous clos n'est plus
  modifiable ; « reporté » exige un nouveau rendez-vous relié (`rescheduled_from`, contrôle en fin
  de transaction). Le conflit d'horaire du professionnel reste garanti par la contrainte
  d'exclusion de la migration 0400 ; le message ne révèle rien de l'autre rendez-vous.
- **Fonctions** `save_appointment` et `reschedule_appointment` (`SECURITY INVOKER`) : création ou
  modification, report atomique (l'ancien passe à « reporté », le nouveau reprend type, motif,
  professionnel et rappel si le consentement est toujours actif). Un chevauchement pour le même
  patient lève `WBWRN` et demande une case de confirmation jamais cochée d'avance.
- **Historique** : `appointment_events.changed_fields` (noms des champs, jamais leurs valeurs),
  auteur et date ; l'audit général (`audit_logs`) continue de tracer chaque écriture.
- **Consentement au rappel** (`reminder_consents`) : par responsable et par canal, mode de
  recueil, date, auteur (fixé par la base), retrait daté et attribué ; aucune autre modification ;
  un seul consentement actif par responsable et canal. Lecture : membres de l'établissement ;
  écriture : rôles qui saisissent l'identité. Un rappel n'est accepté sur un rendez-vous qu'avec
  un consentement actif et la coordonnée correspondante. Le retrait ne modifie pas les
  rendez-vous existants : l'envoi (phase 10) revérifiera le consentement au moment d'envoyer
  (REQ-NOT-004) ; la fiche du rendez-vous signale le retrait (RA-45).
- **Fuseau** : saisie et affichage à l'heure de l'établissement (`facilities.timezone`, module
  `src/lib/time/zone.ts` fondé sur `Intl`), y compris pour les fuseaux à changement d'heure (heure
  inexistante refusée). Les autres écrans cliniques restent en UTC (RA-26).
- **Interface** : agenda `/rendez-vous` (jour, semaine, mois, liste ; filtres par professionnel,
  service et statut dans l'URL ; listes réduites au nom, à l'initiale et au numéro de dossier),
  fiche `/rendez-vous/[id]` (détails, historique, confirmation, présence, absence, annulation et
  report avec confirmation explicite des actions critiques, modification), page du patient
  `/patients/[id]/rendez-vous` (à venir, passés, consentements), ajout rapide depuis une
  consultation (`/rendez-vous/nouveau?patient=…&consultation=…`, date du prochain rendez-vous et
  professionnel repris). Toute page liée à un dossier journalise l'accès avant lecture.

## Environnements

|               | Développement      | Préproduction                    | Production        |
| ------------- | ------------------ | -------------------------------- | ----------------- |
| Branche       | `feat/*`           | `preprod`                        | `main` (protégée) |
| Supabase      | projet dev         | projet preprod                   | projet prod       |
| Données       | fictives           | fictives                         | réelles           |
| Notifications | fournisseur simulé | numéros de test en liste blanche | réelles           |

Les connecteurs de l'assistant de développement ne sont jamais reliés à la production.

### ADR-017 — Double authentification configurable (non exigée)

- **Décision du porteur du projet** (2026-12-17) : le mot de passe seul suffit ; la double
  authentification n'est plus imposée. Risque consigné : RA-48. Cette décision s'écarte de la
  recommandation du cahier des charges (§13) et doit être revue avant toute donnée réelle.
- **Mise en œuvre** (migration `20261224000100`) : réglage unique `private.security_settings`
  (`mfa_required`, une ligne, valeur actuelle `false`), modifiable seulement par le propriétaire de
  la base, chaque changement journalisé dans `audit_logs`. `private.is_aal2()` — utilisée par
  toutes les règles d'accès — signifie désormais « niveau d'authentification suffisant » : aal2,
  ou n'importe quel niveau si le réglage ne l'exige pas. Valeur sûre en cas de doute : exigée.
- **Application** : `public.is_mfa_required()` (sans `SECURITY DEFINER`) est lu à chaque requête ;
  l'activation du second facteur n'est imposée que si le réglage l'exige. Un compte qui a activé
  volontairement un facteur doit toujours saisir son code.
- **Réactivation** : `update private.security_settings set mfa_required = true;` — sans
  modification du code ; les tests d'accès (pgTAP, matrice RLS) s'exécutent en mode exigé.

### ADR-018 — Statut de suivi du patient

- **Fonction** `public.change_patient_status` (`SECURITY INVOKER`, migration `20261225000100`) :
  seul chemin de modification du statut (déclencheur `patients_status_guard` : refus de toute
  modification directe, et de toute création à un autre statut que « actif »).
- **Droits** : soignants de l'établissement (médecin, sage-femme / infirmier) ; enregistrer ou
  corriger un décès : médecin uniquement. Dossier archivé : refusé.
- **Contrôles** : statut différent de l'actuel, date entre la naissance et aujourd'hui, motif de
  5 à 500 caractères, confirmation explicite du décès (`WBWRN`, case jamais cochée d'avance).
- **Historique** : `patient_outcomes` reçoit `previous_status` et `new_status` (date, motif,
  auteur fixé par la base) ; affiché sur la fiche du patient. Audit : `audit_logs` (nom du champ
  `status`) et `record_versions`.
- **Décès** : les rendez-vous planifiés ou confirmés à venir sont annulés (motif neutre), pour
  qu'aucun rappel ne parte vers la famille. Les autres statuts ne touchent pas aux rendez-vous.
