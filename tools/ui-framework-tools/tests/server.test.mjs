import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { startServer } from '../scripts/server.mjs';
const get = (port, pathname, method = 'GET') => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path: pathname, method }, res => {
    res.resume(); res.on('end', () => resolve(res));
  });
  req.once('error', reject); req.end();
});
test('loopback static server rejects traversal, hidden files, writes and directory reads', async t => {
  const root = path.join(fileURLToPath(new URL('../output/server-tests/', import.meta.url)), randomUUID());
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>Static server test</title>');
  fs.writeFileSync(path.join(root, 'styles.css'), 'body { margin: 0; }');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const server = await startServer({ root, port: 0 });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const port = server.address().port;
  assert.equal((await get(port, '/')).statusCode, 200);
  for (const route of ['/%2e%2e/package.json', '/..\\package.json', '/%00', '/C:/Windows', '/.env', '/%ZZ']) assert.equal((await get(port, route)).statusCode, 400, route);
  assert.equal((await get(port, '/src')).statusCode, 404);
  assert.equal((await get(port, '/', 'POST')).statusCode, 405);
  assert.equal((await get(port, '/missing')).statusCode, 404);
  const head = await get(port, '/styles.css', 'HEAD');
  assert.equal(head.statusCode, 200);
  assert.match(head.headers['content-security-policy'], /object-src 'none'/);
});
test('loopback static server requires an explicit artifact', async () => {
  await assert.rejects(startServer(), /explicit artifact root/);
});
