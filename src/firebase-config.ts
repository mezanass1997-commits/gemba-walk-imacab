/* Configuration Firebase de l'application.
   Firebase console > Paramètres du projet (roue dentée) > Vos applications > Application Web > « Config ».
   Ces valeurs ne sont pas secrètes : la sécurité vient des règles Firestore (fichier firestore.rules).
   Tant que apiKey est vide, l'application affiche « Configuration Firebase manquante ». */
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: ''
};

/** Les identifiants (ex. a.nom) deviennent a.nom@gemba-imacab.example.com pour Firebase (domaine réservé, aucun e-mail envoyé) */
export const LOGIN_DOMAIN = 'gemba-imacab.example.com';
