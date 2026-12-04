// Shop Wi-Fi server: lets phones and tablets use the same books as this computer.
//   GET  /            → the app itself (any phone browser works, no install needed)
//   POST /api         → { fn, args } with header X-Pin; answers like the in-app API
// Phones running the Android app call /api directly. A PIN must be set in
// Settings → Devices before any phone can connect.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { ShopStore } from './store';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
};

// Phones may only use day-to-day operations, never replace or wipe the books.
const BLOCKED = new Set(['demo.load']);

export function startServer(store: ShopStore, webDir: string, port = 7350, host = '0.0.0.0') {
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Pin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

    if (req.method === 'POST' && req.url === '/api') {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => {
        const pin = String(store.engine.settings().lanPin || '');
        if (!pin || req.headers['x-pin'] !== pin) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: pin ? 'Wrong PIN' : 'Set a PIN on the shop computer first (Settings → Devices).', code: 'PIN' }));
          return;
        }
        let out;
        try {
          const { fn, args } = JSON.parse(body || '{}');
          if (BLOCKED.has(fn) || (fn === 'settings.save' && args && 'lanPin' in args)) out = { ok: false, error: 'Only the shop computer can do that.', code: 'DENIED' };
          else { store.engine.user = 'phone'; out = store.call(fn, args); store.engine.user = 'owner'; }
        } catch (e: any) { out = { ok: false, error: 'Bad request: ' + e.message, code: 'BAD' }; }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      });
      return;
    }

    if (req.method === 'GET') {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let file = path.normalize(path.join(webDir, urlPath === '/' ? 'index.html' : urlPath));
      if (!file.startsWith(path.normalize(webDir))) { res.writeHead(403); res.end(); return; }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(webDir, 'index.html');
      const ext = path.extname(file);
      let data: Buffer | string = fs.readFileSync(file);
      if (ext === '.html') data = data.toString().replace('<head>', '<head><script>window.__MANDI_SERVED__=true</script>');
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'max-age=86400' });
      res.end(data);
      return;
    }
    res.writeHead(405); res.end();
  });
  server.listen(port, host);
  return server;
}

/** Addresses phones can use, e.g. http://192.168.1.10:7350 */
export function lanUrls(port = 7350): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || [])
    if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${port}`);
  return out;
}
