// Local preview server: static dist/ plus the /api/verify-license function.
// Usage: node tests/dev-server.mjs   (PORT=8143 by default)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const PORT = Number(process.env.PORT || 8143);

// Local-only configuration: a real deployment gets these from Vercel, and without them the
// endpoint answers 422 (fail closed). PRO_TEST_KEY / PRO_LOCAL_VERIFY are never set on production.
process.env.GUMROAD_PRODUCT_ID = process.env.GUMROAD_PRODUCT_ID || 'cssxray-pro-local';
process.env.PRO_COOKIE_SECRET = process.env.PRO_COOKIE_SECRET || 'cssxray-local-cookie-secret-32bytes!!';
process.env.PRO_TEST_KEY = process.env.PRO_TEST_KEY || 'CX-TEST-KEY-2026';
process.env.PRO_LOCAL_VERIFY = process.env.PRO_LOCAL_VERIFY || 'not_found';
delete process.env.VERCEL_ENV;

const src = fs.readFileSync(path.join(dist, 'api/verify-license.js'), 'utf8');
const tmp = path.join(os.tmpdir(), `cssxray-api-${process.pid}.cjs`);
fs.writeFileSync(tmp, src);
const api = createRequire(import.meta.url)(tmp);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/api/verify-license') return api(req, res);

    const rel = decodeURIComponent(url.pathname);
    const base = path.resolve(dist, `.${rel}`);
    if (!base.startsWith(dist)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    const candidates = rel.endsWith('/')
      ? [path.join(base, 'index.html')]
      : path.extname(base)
        ? [base]
        : [`${base}.html`, path.join(base, 'index.html')];

    let file = null;
    let body = null;
    for (const c of candidates) {
      try {
        body = fs.readFileSync(c);
        file = c;
        break;
      } catch {
        /* try the next candidate */
      }
    }

    if (file) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } else {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(path.join(dist, '404.html')));
    }
  })
  .listen(PORT, '127.0.0.1', () => console.log(`dev server on http://127.0.0.1:${PORT}`));
