import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { startServer } from '../scripts/server.mjs';
import { fixtureRoot } from '../scripts/build.mjs';
const get = (port, pathname, method = 'GET') => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path: pathname, method }, res => {
    res.resume(); res.on('end', () => resolve(res));
  });
  req.once('error', reject); req.end();
});
test('loopback static server rejects traversal, hidden files, writes and directory reads', async t => {
  const server = await startServer({ root: fixtureRoot, port: 0 });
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
