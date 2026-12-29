// Génère les icônes à partir de public/logo-5s-methodes.png (fond transparent) :
//   node scripts/make-icons.cjs                    → site et application installée depuis le navigateur
//   node scripts/make-icons.cjs <dossier res>      → en plus, icônes de l'application Android
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const pub = path.join(__dirname, '../public');
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(pub, 'logo-5s-methodes.png')).toString('base64');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  // ratio = largeur du logo / largeur de l'image. Le logo fait 1,82 de large pour 1 de haut : il tient dans un cercle
  // si sa largeur ne dépasse pas 0,876 × le diamètre (icônes rondes et « maskable »).
  const render = async (file, size, ratio, bg = '#ffffff', round = false) => {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${bg};${round ? 'border-radius:50%;' : ''}"><img src="${logo}" style="width:${size * ratio}px"></div></body></html>`);
    await p.waitForTimeout(50);
    await p.screenshot({ path: file, omitBackground: round || bg === 'transparent' });
  };
  await render(path.join(pub, 'icone-192.png'), 192, 0.9);
  await render(path.join(pub, 'icone-512.png'), 512, 0.9);
  await render(path.join(pub, 'icone-maskable-512.png'), 512, 0.69);
  await render(path.join(pub, 'apple-touch-icon.png'), 180, 0.9);
  const res = process.argv[2];
  if (res) for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const dir = path.join(res, 'mipmap-' + d), s = Math.round(48 * k), f = Math.round(108 * k);
    await render(path.join(dir, 'ic_launcher.png'), s, 0.9);
    await render(path.join(dir, 'ic_launcher_round.png'), s, 0.82, '#ffffff', true);
    await render(path.join(dir, 'ic_launcher_foreground.png'), f, 0.565, 'transparent');   // cercle visible : 72 sur 108
  }
  await b.close();
})();
