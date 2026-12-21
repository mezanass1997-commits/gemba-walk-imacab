/* Thème clair / sombre appliqué avant l'affichage (évite un flash blanc) */
try {
  var t = localStorage.getItem('tdl-theme') || 'system';
  var d = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (d) document.documentElement.classList.add('dark');
} catch (e) {}
