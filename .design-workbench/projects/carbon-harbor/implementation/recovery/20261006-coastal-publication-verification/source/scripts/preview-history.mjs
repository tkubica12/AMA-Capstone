import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '.design-workbench', 'projects', 'carbon-harbor');
const implementation = path.join(project, 'implementation');
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const css = 'body{margin:0;background:#061b2a;color:#e5f1f5;font:16px/1.6 "Segoe UI",Arial,sans-serif}main{max-width:1400px;margin:auto;padding:48px 28px}h1{font-size:46px;font-weight:300;letter-spacing:-.03em}a{color:#80cefa}small,p{color:#aec6d3}section{border:1px solid #244b64;background:#08283a;border-radius:8px;padding:24px;margin:24px 0}code{overflow-wrap:anywhere;color:#d99858}nav{display:flex;gap:24px;flex-wrap:wrap}img{width:100%;max-width:760px;border-radius:4px;margin-top:20px}video{width:100%;max-height:75vh}a:focus-visible{outline:3px solid #55b8f0;outline-offset:5px}';
const mime = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webm': 'video/webm' };
const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M24 5 44 16 24 27 4 16Z M4 25 24 36 44 25 M4 34 24 45 44 34" fill="none" stroke="#D99858" stroke-width="2"/></svg>';

export function listSnapshots(root = implementation) {
  const entries = [];
  for (const [directory, pattern, artifactName] of [['history', /^pre-cycle-[\dTZ-]+$/, 'artifact'], ['incoming', /^cycle-\d+-\d+$/, 'artifact-snapshot'], ['recovery', /^\d{8}-[a-z0-9-]+$/, 'snapshot']]) {
    const parent = path.join(root, directory);
    if (!fs.existsSync(parent)) continue;
    for (const name of fs.readdirSync(parent).sort()) {
      if (!pattern.test(name)) continue;
      const location = path.join(parent, name), artifact = path.join(location, artifactName);
      if (directory === 'recovery') {
        const identityPath = 'evidence/artifact-files.json', manifestPath = path.join(location, identityPath);
        if (!fs.existsSync(path.join(artifact, 'index.html')) || !fs.existsSync(manifestPath)) continue;
        const manifest = fs.readFileSync(manifestPath), files = JSON.parse(manifest);
        if (!Array.isArray(files) || !files.length || files.some(file => typeof file.path !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256))) throw new Error(`Invalid recovery file manifest: ${name}`);
        entries.push({ name, artifact, location, artifactHash: createHash('sha256').update(manifest).digest('hex'),
          identityPath, identityLabel: 'File-manifest SHA256', cycle: null,
          status: 'User-directed recovery / not a canonical cycle / not visually or human accepted',
          image: 'evidence/overview.png', videoPath: 'evidence/recovery-motion.webm',
          video: fs.existsSync(path.join(location, 'evidence', 'recovery-motion.webm')) });
        continue;
      }
      if (!fs.existsSync(path.join(artifact, 'index.html')) || !fs.existsSync(path.join(location, 'artifact-identity.json'))) continue;
      const identity = JSON.parse(fs.readFileSync(path.join(location, 'artifact-identity.json'), 'utf8'));
      const reportPath = path.join(location, 'functional.json');
      const report = fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')) : null;
      const failures = report?.checks.filter(check => check.status !== 'PASS').length;
      entries.push({ name, artifact, location, artifactHash: identity.artifactHash, cycle: report?.binding.cycle ?? null,
        status: directory === 'history' ? 'Pre-cycle / unvalidated' : report ? `${report.checks.length - failures}/${report.checks.length} functional checks passed / visual and human approval not implied` : 'Capture attempt incomplete / unvalidated',
        image: directory === 'incoming' ? 'native-world-approved-overview.png' : null,
        video: fs.existsSync(path.join(location, 'motion-story.webm')) });
    }
  }
  return entries;
}

export function resolveSnapshotFile(snapshots, requestPath) {
  const raw = decodeURIComponent(requestPath);
  if (raw.includes('\\') || raw.includes('\0') || raw.includes(':') || raw.split('/').some(part => part === '..' || part.startsWith('.'))) throw new Error('Invalid snapshot path');
  const [, kind, name, ...parts] = raw.split('/');
  if (!['snapshots', 'captures'].includes(kind) || !parts.length) throw new Error('Unknown snapshot resource');
  const snapshot = snapshots.find(entry => entry.name === name);
  if (!snapshot) throw new Error('Unknown snapshot');
  const base = fs.realpathSync(kind === 'snapshots' ? snapshot.artifact : snapshot.location);
  const candidate = path.resolve(base, ...parts);
  if (!candidate.startsWith(base + path.sep)) throw new Error('Snapshot path escapes its root');
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null;
  const actual = fs.realpathSync(candidate);
  if (!actual.startsWith(base + path.sep)) throw new Error('Snapshot symlink escapes its root');
  return actual;
}

function document(body, title = 'Carbon Harbor / retained iterations') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><title>${title}</title><style>${css}</style></head><body><main>${body}</main></body></html>`;
}
function gallery(snapshots) {
  return document(`<h1>Carbon Harbor / retained iterations</h1><p>Real frozen deployments, not concept images. Early failures remain visible. Functional results alone are not visual quality or genuine hands-on approval. All business data and actions are synthetic.</p>${snapshots.map(entry => `<section><small>${escape(entry.status)}</small><h2>${escape(entry.name)}</h2><p>${escape(entry.identityLabel ?? 'Artifact')} <code>${escape(entry.artifactHash)}</code></p><nav><a href="/snapshots/${entry.name}/index.html">Open exact live build</a><a href="/snapshots/${entry.name}/index.html?view=presentation-business-stakes">Open its Story</a>${entry.video ? `<a href="/watch/${entry.name}">Watch retained demo</a>` : ''}<a href="/captures/${entry.name}/${entry.identityPath ?? 'artifact-identity.json'}">File identity</a></nav>${entry.image && fs.existsSync(path.join(entry.location, entry.image)) ? `<a href="/snapshots/${entry.name}/index.html"><img loading="lazy" alt="Actual native overview capture for ${escape(entry.name)}" src="/captures/${entry.name}/${entry.image}"></a>` : ''}</section>`).join('')}`);
}

export async function startHistoryPreview({ root = implementation, port = 0 } = {}) {
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end('Read-only preview'); return; }
    try {
      const url = new URL(req.url, 'http://127.0.0.1'), snapshots = listSnapshots(root);
      if (url.pathname === '/favicon.svg') {
        res.setHeader('Content-Security-Policy', "default-src 'none'");
        res.writeHead(200, { 'Content-Type': mime['.svg'] });
        res.end(req.method === 'HEAD' ? undefined : icon); return;
      }
      const cssHash = createHash('sha256').update(css).digest('base64');
      if (url.pathname === '/' || url.pathname.startsWith('/watch/')) {
        res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'none'; style-src 'sha256-${cssHash}'; img-src 'self'; media-src 'self'; object-src 'none'; frame-ancestors 'none'`);
        const snapshot = snapshots.find(entry => url.pathname === `/watch/${entry.name}`);
        if (url.pathname !== '/' && (!snapshot || !snapshot.video)) { res.writeHead(404); res.end('No retained video'); return; }
        const html = snapshot ? document(`<p><a href="/">All retained iterations</a></p><h1>${escape(snapshot.name)}</h1><p>${escape(snapshot.status)}. Video recording is separate from normal-graphics performance observation; it does not establish human comfort.</p><video controls preload="metadata"><source src="/captures/${snapshot.name}/${snapshot.videoPath ?? 'motion-story.webm'}" type="video/webm"></video>`) : gallery(snapshots);
        res.writeHead(200, { 'Content-Type': mime['.html'] });
        res.end(req.method === 'HEAD' ? undefined : html); return;
      }
      const filename = resolveSnapshotFile(snapshots, url.pathname);
      if (!filename) { res.writeHead(404); res.end('Not found'); return; }
      const snapshot = snapshots.find(entry => filename.startsWith(entry.artifact + path.sep));
      const markup = snapshot ? fs.readFileSync(path.join(snapshot.artifact, 'index.html'), 'utf8') : '';
      const importMap = markup.match(/<script type="importmap">([^<]*)<\/script>/)?.[1] ?? '';
      const hash = createHash('sha256').update(importMap).digest('base64');
      res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self' 'sha256-${hash}'; style-src 'self'; img-src 'self' data:; media-src 'self'; object-src 'none'; frame-ancestors 'none'`);
      const size = fs.statSync(filename).size, range = req.headers.range;
      let start = 0, end = size - 1;
      if (range) {
        const match = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (!match || Number(match[1]) >= size || (match[2] && Number(match[2]) < Number(match[1]))) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return;
        }
        start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), size - 1) : end;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      }
      res.writeHead(range ? 206 : 200, { 'Content-Type': mime[path.extname(filename)] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
      if (req.method === 'HEAD') { res.end(); return; }
      const stream = fs.createReadStream(filename, { start, end });
      stream.on('error', error => { console.error(`Snapshot streaming failed: ${error.message}`); res.destroy(error); });
      stream.pipe(res);
    } catch (error) { console.error(`Snapshot request rejected: ${error.message}`); res.writeHead(400); res.end('Invalid snapshot request'); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await startHistoryPreview();
  console.log(JSON.stringify({ ready: true, url: `http://127.0.0.1:${server.address().port}/`, readOnly: true }));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => process.exit(0)));
}
