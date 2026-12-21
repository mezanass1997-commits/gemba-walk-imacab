/* Configuration Firebase de l'application.
   Firebase console > Paramètres du projet (roue dentée) > Vos applications > Application Web > « Config ».
   Ces valeurs ne sont pas secrètes : la sécurité vient des règles Firestore (fichier firestore.rules).
   Tant que apiKey est vide, l'application affiche « Configuration Firebase manquante ». */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyC6m6T1EIKiipVt_KhNY0jduaEKM7LgP44',
  authDomain: 'gemba-walk-imacab.firebaseapp.com',
  projectId: 'gemba-walk-imacab',
  storageBucket: 'gemba-walk-imacab.firebasestorage.app',
  messagingSenderId: '280468294025',
  appId: '1:280468294025:web:6b9774055fa6a9d8583958'
};

/** Les identifiants (ex. a.nom) deviennent a.nom@gemba-imacab.example.com pour Firebase (domaine réservé, aucun e-mail envoyé) */
export const LOGIN_DOMAIN = 'gemba-imacab.example.com';
