import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mime = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
export async function startServer({ root, port = 4178 } = {}) {
  if (typeof root !== 'string' || !root) throw new Error('An explicit artifact root is required');
  const base = fs.realpathSync(root);
  const markup = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
  const importMap = markup.match(/<script type="importmap">([^<]*)<\/script>/)?.[1] ?? '';
  const importMapHash = createHash('sha256').update(importMap).digest('base64');
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self' 'sha256-${importMapHash}'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'`);
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
    try {
      const raw = decodeURIComponent((req.url ?? '/').split('?')[0]);
      if (raw.includes('\0') || raw.includes('\\') || raw.includes(':') || raw.split('/').some(part => part === '..' || part.startsWith('.'))) throw new Error('path');
      const filename = path.resolve(base, '.' + (raw === '/' ? '/index.html' : raw));
      if (!filename.startsWith(base + path.sep)) throw new Error('path');
      if (!fs.existsSync(filename) || !fs.statSync(filename).isFile()) { res.writeHead(404); res.end('Not found'); return; }
      const actual = fs.realpathSync(filename);
      if (!actual.startsWith(base + path.sep)) throw new Error('path');
      res.writeHead(200, { 'Content-Type': mime[path.extname(actual)] ?? 'application/octet-stream' });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(actual).pipe(res);
    } catch { res.writeHead(400); res.end('Invalid path'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.FRAMEWORK_PORT ?? 4178);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port');
  const server = await startServer({ root: process.env.FRAMEWORK_ARTIFACT_ROOT, port });
  console.log(`Artifact ready on http://127.0.0.1:${port}`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => process.exit(0)));
}
