// Génère toutes les icônes (PWA + Android) à partir de public/logo-imacab.png (fond transparent)
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');
const pub = path.join(__dirname, '../public');
const res = path.join(__dirname, '../android/app/src/main/res');
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(pub, 'logo-imacab.png')).toString('base64');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  // w,h = taille ; ratio = largeur du logo / largeur de l'image ; bg = fond ; round = icône ronde
  const render = async (file, w, h, ratio, bg, round = false, text = '') => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${bg};${round ? 'border-radius:50%;overflow:hidden;' : ''}font-family:Arial,sans-serif">
      <img src="${logo}" style="width:${Math.round(Math.min(w, h * 1.6) * ratio)}px">
      ${text ? `<div style="margin-top:${Math.round(Math.min(w, h) * 0.04)}px;font-weight:800;color:#2e2a86;letter-spacing:2px;font-size:${Math.round(Math.min(w, h) * 0.07)}px">${text}</div>` : ''}</body></html>`);
    await p.waitForTimeout(50);
    await p.screenshot({ path: file, omitBackground: bg === 'transparent' });
  };
  // PWA
  await render(path.join(pub, 'pwa-192.png'), 192, 192, 0.86, '#ffffff');
  await render(path.join(pub, 'pwa-512.png'), 512, 512, 0.86, '#ffffff');
  await render(path.join(pub, 'apple-touch-icon.png'), 180, 180, 0.86, '#ffffff');
  await render(path.join(pub, 'pwa-maskable-512.png'), 512, 512, 0.56, '#ffffff');
  // Android
  if (fs.existsSync(res)) {
    const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
    for (const [d, k] of Object.entries(dens)) {
      const dir = path.join(res, 'mipmap-' + d); const s = Math.round(48 * k), f = Math.round(108 * k);
      await render(path.join(dir, 'ic_launcher.png'), s, s, 0.86, '#ffffff');
      await render(path.join(dir, 'ic_launcher_round.png'), s, s, 0.72, '#ffffff', true);
      await render(path.join(dir, 'ic_launcher_foreground.png'), f, f, 0.56, 'transparent');
    }
    for (const f of execSync(`find ${res} -name splash.png`).toString().trim().split('\n')) {
      const buf = fs.readFileSync(f); const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      await render(f, w, h, 0.6, '#ffffff', false, 'GEMBA WALK');
    }
  }
  await b.close();
})();
