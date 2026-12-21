import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { requestPersistence } from './db';

// La page refuse de s'afficher dans le cadre d'un autre site
if (window.top !== window.self) { try { window.top!.location.href = window.location.href; } catch { document.body.innerHTML = ''; } }

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);

// Bouton « retour » de l'application Android : ferme la fenêtre ouverte, sinon page précédente.
// Renvoie false sur l'accueil : l'application Android se ferme alors.
(window as any).gembaBack = (): boolean => {
  const closeBtn = document.querySelector<HTMLButtonElement>('[role=dialog] button[aria-label=Fermer]');
  if (closeBtn) { closeBtn.click(); return true; }
  if (location.hash && location.hash !== '#/' && location.hash !== '#') { history.back(); return true; }
  return false;
};

// Service worker : l'application s'ouvre même sans réseau (les données viennent de la copie locale)
if ('serviceWorker' in navigator) registerSW({ immediate: true });
// Stockage persistant : protège la copie locale contre l'effacement automatique du navigateur
requestPersistence();
