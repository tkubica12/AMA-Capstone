import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listSnapshots, resolveSnapshotFile, startHistoryPreview } from '../scripts/preview-history.mjs';

test('retained previews are explicit, read-only, root-bounded and support video ranges', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'carbon-harbor-preview-'));
  let server;
  try {
    const location = path.join(root, 'incoming', 'cycle-1-123'), artifact = path.join(location, 'artifact-snapshot');
    await mkdir(artifact, { recursive: true });
    await writeFile(path.join(artifact, 'index.html'), '<html>Frozen deployment</html>');
    await writeFile(path.join(location, 'artifact-identity.json'), '{"artifactHash":"real-file-identity"}');
    await writeFile(path.join(location, 'motion-story.webm'), '0123456789');
    const recovery = path.join(root, 'recovery', '20261005-live-models');
    await mkdir(path.join(recovery, 'snapshot'), { recursive: true });
    await mkdir(path.join(recovery, 'evidence'));
    await writeFile(path.join(recovery, 'snapshot', 'index.html'), '<html>Recovery deployment</html>');
    await writeFile(path.join(recovery, 'evidence', 'artifact-files.json'), JSON.stringify([{ path: 'index.html', sha256: 'a'.repeat(64) }]));
    await writeFile(path.join(recovery, 'evidence', 'recovery-motion.webm'), '9876543210');
    const entries = listSnapshots(root);
    assert.equal(entries.length, 2); assert.match(entries[0].status, /incomplete/);
    assert.equal(entries[1].cycle, null); assert.match(entries[1].status, /not a canonical cycle/);
    assert.equal(entries[1].identityLabel, 'File-manifest SHA256');
    assert.equal(resolveSnapshotFile(entries, '/snapshots/cycle-1-123/index.html'), path.join(artifact, 'index.html'));
    for (const pathname of ['/snapshots/cycle-1-123/../secret', '/snapshots/cycle-1-123/%2e%2e/secret', '/snapshots/cycle-1-123/C%3Asecret', '/snapshots/unknown/index.html']) assert.throws(() => resolveSnapshotFile(entries, pathname));
    server = await startHistoryPreview({ root });
    const url = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(url)).status, 200);
    assert.match(await (await fetch(url)).text(), /href="\/favicon\.svg"/);
    assert.match(await (await fetch(`${url}/watch/20261005-live-models`)).text(), /href="\/favicon\.svg"/);
    const icon = await fetch(`${url}/favicon.svg`);
    assert.equal(icon.status, 200); assert.equal(icon.headers.get('Content-Type'), 'image/svg+xml');
    assert.equal(icon.headers.get('Content-Security-Policy'), "default-src 'none'");
    assert.match(await icon.text(), /<svg/);
    assert.equal(await (await fetch(`${url}/favicon.svg`, { method: 'HEAD' })).text(), '');
    assert.equal((await fetch(`${url}/favicon.svg`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${url}/snapshots/cycle-1-123/index.html`)).status, 200);
    const ranged = await fetch(`${url}/captures/cycle-1-123/motion-story.webm`, { headers: { Range: 'bytes=2-5' } });
    assert.equal(ranged.status, 206); assert.equal(await ranged.text(), '2345');
    assert.equal(ranged.headers.get('Content-Type'), 'video/webm');
    assert.equal((await fetch(`${url}/captures/cycle-1-123/motion-story.webm`, { headers: { Range: 'bytes=99-' } })).status, 416);
    assert.match(await (await fetch(`${url}/watch/20261005-live-models`)).text(), /not a canonical cycle/);
    assert.equal(await (await fetch(`${url}/snapshots/20261005-live-models/index.html`)).text(), '<html>Recovery deployment</html>');
    assert.equal(await (await fetch(`${url}/captures/20261005-live-models/evidence/recovery-motion.webm`, { headers: { Range: 'bytes=2-5' } })).text(), '7654');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});
