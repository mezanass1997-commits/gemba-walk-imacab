# IMACAB Service 5S & Méthodes (version en ligne)

Ancien nom : IMACAB Gemba Walk. L'adresse du site, le dépôt et le projet Firebase gardent `gemba-walk-imacab` : les changer couperait l'accès aux comptes et aux applications déjà installées.

Application d'audit des machines pour les agents 5S : **Suivi journalier** (une fiche par machine et par jour) et **GEMBA WALK** (une par semaine), écarts avec photo avant / après, tableau de bord, historique, rapports Excel et PowerPoint.

- Chaque agent 5S se connecte avec **son identifiant et son mot de passe** et voit **seulement les machines de ses zones**.
- Un agent modifie ou supprime **seulement les écarts qu'il a saisis**. Il peut **solder** tout écart de ses zones (photo état après, action réalisée).
- Un agent gère les **opérateurs de ses zones** : ajout, affectation à une machine ou retrait (page de la machine > « Opérateurs de la machine »), désactivation, suppression.
- L'**administrateur** voit tout. Il gère les zones, les machines, les catégories et les comptes.
- Marche sur PC (Chrome, Edge), Android (APK ou Chrome) et iPhone (Safari). Tout est enregistré **en ligne** et visible sur tous les appareils. Sans réseau, les saisies restent sur l'appareil et partent dès que la connexion revient.

Le site est publié par **GitHub Pages** (gratuit). Les comptes et les données sont dans un projet **Firebase** gratuit (plan Spark, sans carte bancaire).

---

## 1. Créer le projet Firebase (une seule fois, environ 10 minutes)

1. Va sur <https://console.firebase.google.com> avec ton compte Google, **Créer un projet**, nom `gemba-walk-imacab`. Google Analytics : pas nécessaire.
2. **Authentication** > **Commencer** > onglet **Sign-in method** > **Adresse e-mail/Mot de passe** > Activer > Enregistrer.
3. **Firestore Database** > **Créer une base de données** > mode **production** > emplacement en Europe (ex. `eur3` ou `europe-west1`).
4. Dans Firestore, onglet **Règles** : efface tout, colle le contenu du fichier [`firestore.rules`](firestore.rules), puis **Publier**.
5. Roue dentée > **Paramètres du projet** > en bas **Vos applications** > icône **Web `</>`** > nom `gemba-walk` > **Enregistrer l'application**. Firebase affiche un bloc `firebaseConfig` : copie ces valeurs dans [`src/firebase-config.ts`](src/firebase-config.ts) (ou envoie-les pour qu'elles soient mises dans le dépôt). Elles ne sont pas secrètes : la sécurité vient des règles de l'étape 4.

## 2. Mettre le site en ligne (GitHub Pages)

1. Sur GitHub, dépôt **gemba-walk-imacab** > **Settings** > **Pages**.
2. *Source* : **GitHub Actions**.
3. À chaque modification poussée sur `main`, le site est reconstruit et publié (onglet **Actions**). Adresse : `https://mezanass1997-commits.github.io/gemba-walk-imacab/`.

GitHub Pages gratuit demande un dépôt **public**. Le dépôt ne contient ni données ni noms : tout est dans Firebase, protégé par les règles. La clé de signature de l'APK n'est pas dans ce dépôt.

## 3. Première connexion

1. Ouvre l'adresse du site. L'écran **Première installation** demande ton nom, un identifiant et un mot de passe : c'est le compte **administrateur**. Cet écran n'apparaît qu'une fois.
2. L'assistant propose ensuite de créer les zones et les machines. Ou bien, à la main : **Paramètres** > **Zones et machines** > **Ajouter une zone**, puis **Ajouter une machine** dans la zone. Ou encore : **Paramètres** > **Importer la base (Excel)**.
3. **Paramètres** > **Comptes** > **Créer un compte** : nom, identifiant (ex. `k.nom`), mot de passe, et ses **zones**. Donne-lui son identifiant et son mot de passe ; il peut le changer dans **Paramètres** > **Mon compte**.

## 4. Reprendre les données de l'ancienne version (hors ligne)

- **Sur le téléphone qui a l'ancienne application** : installe le nouvel APK par-dessus (même application). Au premier lancement, un écran **« Données de l'ancienne version trouvées »** propose **Enregistrer une sauvegarde (.json)** : le fichier va dans Téléchargements/IMACAB 5S Methodes. Cet écran reste accessible : **Paramètres** > **Application sur téléphone** > **Récupérer les données de l'ancienne version**.
- Ou bien, avant de mettre à jour : dans l'ancienne application, **Paramètres** > **Exporter la sauvegarde**.
- Puis, connecté en **administrateur** : **Paramètres** > **Importer une sauvegarde** > choisir le fichier. Tout est ajouté en ligne, photos comprises, sans rien supprimer. Les écarts importés n'ont pas d'auteur : seul l'administrateur peut les modifier ou les supprimer (les agents peuvent les solder).

## 5. Téléphones

- **Android** : lien de l'APK : `https://mezanass1997-commits.github.io/gemba-walk-imacab/apk/IMACAB-5S-Methodes.apk` (l'ancien lien `IMACAB-Gemba-Walk.apk` donne le même fichier ; aussi dans **Paramètres** > **Application sur téléphone**). L'APK ouvre le site : les mises à jour arrivent toutes seules, sans réinstaller. Les rapports sont enregistrés dans Téléchargements/IMACAB 5S Methodes.
- **iPhone** : ouvrir l'adresse du site dans **Safari** > bouton **Partager** > **Sur l'écran d'accueil** > Ajouter.
- **PC** : ouvrir l'adresse dans Chrome ou Edge.

Un nouvel APK n'est nécessaire que si l'application Android elle-même change (dossier `android-online` du dépôt privé `tour-de-ligne1`, qui contient la clé de signature).

## 6. Mot de passe oublié, agent qui part

**Paramètres** > **Comptes** > la **clé** à côté de l'agent : écrire un nouveau mot de passe et le lui donner. Il garde son identifiant, ses zones, son historique et ses droits sur ses écarts ; l'ancien mot de passe ne marche plus.

Firebase ne permet pas à l'application de changer le mot de passe d'un autre compte : elle crée une nouvelle connexion (`identifiant+clé@…`), y déplace le profil avec la même identité (`ident`) et note la clé dans `logins/{identifiant}`. L'ancienne connexion reste dans la console, sans profil, donc sans accès. Si c'est l'administrateur qui oublie le sien : un autre administrateur peut le changer de la même façon ; sinon, console Firebase.

Bloquer un agent : **Comptes** > crayon > décocher **Compte actif**. Il est déconnecté aussitôt.

## Suivi journalier et GEMBA WALK

- **Suivi journalier** : une fiche par machine et par jour.
- **GEMBA WALK** : la même saisie une fois par semaine (du lundi au dimanche).
- **Constat anomalie déchet** : voir plus bas.
- Chacun a ses quatre onglets : **Saisie**, **Indicateurs**, **Historique**, **Rapport** (Excel ou PowerPoint, avec ses seules données).
- Le **Tableau de bord** montre les trois côte à côte pour la période choisie (aujourd'hui, cette semaine, ce mois, dates personnalisées), comparée à la précédente, avec l'évolution (14 jours, 12 semaines, 12 mois, ou le détail de la période personnalisée). Le GEMBA WALK, fait par semaine, montre la semaine en cours pour « Aujourd'hui ».
- Les fiches sont partagées par les agents de la zone. Les suivis ne se mélangent dans aucun rapport ; la fiche d'une machine propose les écarts des deux tours.
- **Écart type** : liste déroulante avec recherche, par catégorie. Elle contient les écarts types de la catégorie et tous les intitulés déjà saisis ; un écart écrit à la main y entre tout seul. L'appareil de l'administrateur recopie les nouveaux intitulés dans la catégorie, ce qui les donne aux agents de toutes les zones (`src/lib/ecartTypes.ts`). Pour en retirer un : **Paramètres** > **Catégories d'écarts** > effacer sa ligne.
- On audite les machines seulement : ni opérateur, ni poste (matin, après-midi, nuit).

Technique : une fiche du jour porte `shiftId = 'jour'`, une fiche Gemba Walk `shiftId = 'hebdo'` et la date du lundi (`src/lib/hebdo.ts`). `useData()` ne renvoie que le suivi journalier, `useData('hebdo')` que le Gemba Walk.

Avant fin décembre 2026, les fiches étaient saisies par poste et avec des opérateurs. Rien n'a été effacé : les fiches d'un même jour sont lues ensemble, et les opérateurs (collection `operators`, champs `operator…`) restent dans Firebase et dans la sauvegarde, sans être affichés ni complétés.

## Page « Constat anomalie déchet »

Faite d'après le classeur « Suivi des réclamations déchets » : mêmes rubriques, mêmes anomalies, mêmes indicateurs.

- **Partie Production** : l'agent 5S réclame au service déchet. **Partie Service déchet** : le service déchet réclame à la production.
- Choisir l'**anomalie** remplit l'action demandée, l'impact attendu et le service qui agit (tout reste modifiable). La liste se change dans **Paramètres** > **Anomalies déchet**.
- **Télécharger le constat (PDF)** : la fiche à signer, deux pages, un exemplaire par service. Elle marche aussi hors ligne (`src/lib/ficheConstat.ts`, `src/lib/pdf.ts`).
- **Traitement** : statut, action réalisée, photos après, traité par, traité le, puis « Fiche signée ». Rempli par l'un ou l'autre service. Statut : En cours ou Traité ; situation : En cours, En retard (délai dépassé), Traité.
- **Comptes** : un agent 5S voit ses zones et saisit la partie Production. Un compte **Service déchet** (**Paramètres** > **Comptes** > rôle) voit seulement cette page, dans toutes les zones, et saisit sa partie. L'auteur modifie ou supprime sa réclamation tant qu'elle n'est pas traitée ; l'administrateur toujours.
- **N° du constat** : une suite par zone (`R-EXT-001`).
- Les **anciennes fiches** (type de déchet, kg, décision, fiche Word) restent lisibles en bas de l'**Historique**. Elles ne comptent pas dans les indicateurs.

Technique : `zones/<zone>/reclamations/<id>` dans Firestore, `src/lib/reclamations.ts` (règles, calculs), `src/lib/reclamationRepo.ts` (écritures), `src/lib/reclamationReport.ts` (Excel et PowerPoint). Tant que les règles ne sont pas republiées, la page prévient et la saisie est bloquée ; le reste de l'application marche.

## 7. Sécurité (à faire une fois dans la console Firebase, conseillé)

1. Publier les règles de `firestore.rules` chaque fois qu'elles changent (**Firestore Database** > **Règles** > **Publier**).
2. **Authentication** > **Paramètres** > **Actions des utilisateurs** : laisser **Activer la création (inscription)** coché, c'est ce qui permet à l'administrateur de créer les comptes dans l'application, sans passer par la console. Un compte créé de l'extérieur ne donne accès à rien : les règles exigent un profil, et seul l'administrateur crée les profils. **Activer la suppression** peut être décoché.
3. Protéger le compte Google (propriétaire du projet Firebase) et le compte GitHub par la **validation en deux étapes**.

Ce que fait l'application : règles Firestore (zone, auteur, taille et forme de chaque donnée, heure du serveur), données reçues contrôlées avant affichage, politique de sécurité de la page (seuls les scripts du site, réseau vers Firebase uniquement), mots de passe de 8 caractères minimum avec lettres et chiffres, option « Rester connecté » à décocher sur un PC partagé, données effacées de l'appareil à la déconnexion.

## 8. Données, limites, coût

- Données dans le projet Firebase (Google Cloud), emplacement choisi à l'étape 1.3. **Vérifie avec le service informatique d'IMACAB** que ces données (noms d'opérateurs, photos) peuvent y être stockées.
- Plan gratuit Spark : 1 Go de base, 50 000 lectures et 20 000 écritures par jour. Chaque appareil garde une copie locale et ne télécharge que les changements depuis sa dernière ouverture ; les photos (réduites à environ 100 à 300 Ko) ne sont téléchargées que lorsqu'on les regarde. Une équipe de quelques agents reste loin des limites.
- Sauvegarde : **Paramètres** > **Télécharger une sauvegarde** de temps en temps.

## Organisation du code

| Élément | Rôle |
|---|---|
| `src/firebase-config.ts` | configuration du projet Firebase |
| `src/lib/firebase.ts` | connexion à Firebase, identifiants et mots de passe |
| `src/lib/auth.ts` | connexion, première installation, comptes des agents |
| `src/lib/overview.ts`, `src/pages/Home.tsx` | tableau de bord : évolution des trois suivis |
| `src/lib/excel.ts`, `ppt.ts`, `constatReport.ts`, `deck.ts` | rapports Excel et PowerPoint (`deck.ts` : gabarit commun) |
| `src/lib/sync.ts` | synchronisation copie locale ↔ Firestore, photos à la demande |
| `src/db.ts` | copie locale (IndexedDB) ; chaque écriture locale part vers Firestore |
| `firestore.rules` | règles de sécurité (zones, auteurs, administrateur) |
| `tests/` | tests unitaires, tests des règles et test de bout en bout (émulateurs Firebase) |

Données Firestore :

- `config/setup` : propriétaire de l'installation (premier compte = administrateur).
- `users/<uid>` : nom, identifiant, rôle (`admin` ou `agent`), zones, actif ; `users/<uid>/rounds/<id>` : état et participants de ses tours.
- `zones/<id>`, `machines/<id>`, `operators/<id>`, `categories/<id>`, `settings/<clé>` : référentiels.
- `zones/<zone>/inspections/<id>`, `zones/<zone>/deviations/<id>`, `zones/<zone>/reclamations/<id>` (constats déchet), `zones/<zone>/constats/<id>` (anciennes fiches), `zones/<zone>/photos/<id>` : saisies et photos de chaque zone.

Chaque document synchronisé porte `syncAt` (heure du serveur), `by` (auteur de l'écriture) et `deleted` (suppression transmise aux autres appareils).

### Commandes

```bash
npm install
npm run dev          # développement
npm test             # tests unitaires
npm run test:rules   # règles Firestore (émulateur, Java requis)
npm run test:e2e     # tests de bout en bout dans Chromium (émulateurs) : application, constats, Gemba Walk, accès des agents
npm run build        # site dans dist/
```
