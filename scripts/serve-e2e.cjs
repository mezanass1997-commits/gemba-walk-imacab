// Sert dist/ sous /gemba-walk-imacab/ (comme GitHub Pages) puis lance le test de bout en bout.
const http = require('http'); const fs = require('fs'); const path = require('path'); const { spawn } = require('child_process');
const root = path.join(__dirname, '../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]).replace(/^\/gemba-walk-imacab/, '');
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(4174, () => {
  const t = spawn(process.execPath, [path.join(__dirname, '../tests/e2e', process.argv[2] || 'e2e.cjs'), 'http://localhost:4174/gemba-walk-imacab/'], { stdio: 'inherit' });
  t.on('exit', (c) => { srv.close(); process.exit(c); });
});
