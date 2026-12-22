import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(process.argv[2]), out = process.argv[3], rep = fs.readFileSync(new URL('./reporter.js', import.meta.url), 'utf8');
const T = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const PRE = fs.readFileSync(new URL('./pre.html', import.meta.url), 'utf8');
let state = {}, app = {};
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); r.setHeader('Access-Control-Allow-Origin', 'capacitor://localhost'); r.setHeader('Access-Control-Allow-Headers', '*'); r.setHeader('Cache-Control', 'no-store');
  if (q.method === 'OPTIONS') return r.end();
  if (u.pathname === '/__r' || u.pathname === '/__result') { let b = ''; q.on('data', (c) => b += c); q.on('end', () => { try { const j = JSON.parse(b); if (u.pathname === '/__r') state = j; else fs.appendFileSync(out, JSON.stringify(j) + '\n'); } catch {} r.end('ok'); }); return; }
  if (u.pathname === '/__state') { r.setHeader('Content-Type', 'application/json'); return r.end(JSON.stringify(state)); }
  if (u.pathname === '/__apppage') { if (u.searchParams.get('set')) app = { page: u.searchParams.get('set'), n: u.searchParams.get('n') }; r.setHeader('Content-Type', 'application/json'); return r.end(JSON.stringify(app)); }
  if (/^\/(api|auth)\//.test(u.pathname)) { r.statusCode = 503; return r.end('{"error":"offline"}'); }
  const f = path.join(root, decodeURIComponent(u.pathname)); if (!f.startsWith(root + path.sep) || path.relative(root, f).split(path.sep).some((s) => s.startsWith('.'))) { r.statusCode = 403; return r.end(); }
  fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; return r.end(); } const x = path.extname(f); r.setHeader('Content-Type', T[x] || 'application/octet-stream'); if (x === '.html') b = Buffer.from(b.toString().replace(/<head>/i, () => '<head>' + PRE).replace(/<\/body>/i, () => '<script>' + rep + '</script></body>')); r.end(b); });
}).listen(4101, '127.0.0.1', () => console.log('ready'));
