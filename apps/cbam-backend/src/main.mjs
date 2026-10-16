import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { DefaultAzureCredential } from '@azure/identity';
import { ServiceBusClient } from '@azure/service-bus';
import { sqliteStore, sqlStore, sqlIdentitySid } from './store.mjs';
import { Documents } from './documents.mjs';
import { Auth } from './auth.mjs';
import { Service, drain, authorize } from './service.mjs';
import { DomainError, requireFact, hash } from './domain.mjs';

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.env.CBAM_MODE ?? 'local', role = process.env.CBAM_ROLE ?? 'api';
requireFact(['local', 'azure'].includes(mode), 'CONFIGURATION', 'CBAM_MODE must be local or azure.');
const credential = mode === 'azure' ? new DefaultAzureCredential({ managedIdentityClientId: process.env.AZURE_CLIENT_ID }) : null;
const store = mode === 'azure' ? await sqlStore({ server: process.env.SQL_SERVER, database: 'carbonharbor', clientId: process.env.AZURE_CLIENT_ID })
  : await sqliteStore(process.env.CBAM_DB ?? path.join(directory, 'var', 'events.sqlite'));

if (role === 'bootstrap') {
  await store.initialize();
  for (const principal of JSON.parse(process.env.DB_PRINCIPALS)) {
    requireFact(/^[a-z0-9-]+$/.test(principal.name) && /^[0-9a-f-]{36}$/.test(principal.id), 'DB_PRINCIPAL', 'Invalid Terraform-bound SQL principal.');
    const little = sqlIdentitySid(principal.id);
    const existing = await store.driver.query('SELECT CONVERT(VARCHAR(36),CAST(sid AS UNIQUEIDENTIFIER)) AS identityId FROM sys.database_principals WHERE name=@name', { name: principal.name });
    if (existing.length && existing[0].identityId.toLowerCase() !== principal.id.toLowerCase()) {
      requireFact(existing[0].identityId.toLowerCase() === principal.legacyObjectId?.toLowerCase(), 'DB_PRINCIPAL_CONFLICT', 'Refuse to replace a database principal not created by this run.');
      await store.driver.query(`DROP USER [${principal.name}]`);
    }
    // Contained application/managed-identity users use the client ID, not the directory object ID.
    await store.driver.query(`IF NOT EXISTS(SELECT 1 FROM sys.database_principals WHERE name='${principal.name}') CREATE USER [${principal.name}] WITH SID=0x${little}, TYPE=E`);
    for (const table of ['control', 'streams', 'outbox', 'counters', 'extractions']) await store.driver.query(`GRANT SELECT,INSERT,UPDATE ON OBJECT::dbo.${table} TO [${principal.name}]`);
    for (const table of ['events', 'inbox', 'effects']) await store.driver.query(`GRANT SELECT,INSERT ON OBJECT::dbo.${table} TO [${principal.name}]`);
    await store.driver.query(`GRANT DELETE ON OBJECT::dbo.streams TO [${principal.name}]`);
    console.log(JSON.stringify({ event: 'principal_ready', name: principal.name, clientId: principal.id }));
  }
  console.log(JSON.stringify({ event: 'schema_ready', principals: JSON.parse(process.env.DB_PRINCIPALS).length }));
  await store.close();
  process.exit(0);
}

const documents = new Documents({
  mode, directory: path.join(directory, 'var', 'evidence'), blobUrl: process.env.BLOB_URL, credential, store,
  foundryEndpoint: process.env.FOUNDRY_ENDPOINT, documentEndpoint: process.env.DOCUMENT_ENDPOINT,
});
const service = new Service(store, documents), auth = new Auth({ mode, tenantId: process.env.TENANT_ID, clientId: process.env.APP_CLIENT_ID,
  allowedRoles: mode === 'azure' ? JSON.parse(process.env.AUTH_ALLOWED_ROLES) : {} });
let server, busy = false, timer, bus, receiver, stopping = false;
const logger = error => console.error(JSON.stringify({ event: 'operation_failed', code: error.code ?? error.name, message: error.message }));

if (mode === 'azure') {
  bus = new ServiceBusClient(process.env.SERVICE_BUS_HOST, credential, { retryOptions: { maxRetries: 2 } });
  const senders = new Map();
  const relay = async () => {
    if (busy || stopping) return; busy = true;
    try {
      for (const message of await store.pending()) {
        try {
          if (!senders.has(message.queue)) senders.set(message.queue, bus.createSender(message.queue));
          await senders.get(message.queue).sendMessages({ messageId: message.id, body: { id: message.body.deliveryId ?? message.id, scope: message.scope, body: message.body },
            subject: message.body.kind, correlationId: message.body.id ?? message.body.digest });
          await store.markPublished(message.id);
        } catch (error) { await store.markFailed(message.id, error); logger(error); }
      }
    } catch (error) { logger(error); }
    finally { busy = false; }
  };
  timer = setInterval(relay, 500);
  if (role !== 'api') {
    requireFact(['evidence', 'calculation', 'reporting'].includes(role), 'CONFIGURATION', 'Unknown worker role.');
    receiver = bus.createReceiver(role);
    receiver.subscribe({
      processMessage: async message => {
        await service.process({ ...message.body, body: { ...message.body.body, brokerEnqueuedAt: message.enqueuedTimeUtc?.toISOString() } }, role);
        await receiver.completeMessage(message);
      },
      processError: async context => logger(context.error),
    }, { autoCompleteMessages: false, maxConcurrentCalls: 1, maxAutoLockRenewalDurationInMs: 300000 });
  }
} else timer = setInterval(async () => {
  if (busy || stopping) return; busy = true;
  try { await drain(service); } catch (error) { logger(error); } finally { busy = false; }
}, 500);

async function body(request) {
  const chunks = []; let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    requireFact(length <= 3_000_000, 'BODY_SIZE', 'Request exceeds the bounded upload size.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; throw new DomainError('INVALID_JSON', 'Invalid JSON body.', 400); }
}
const json = (response, status, value) => {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(value));
};
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.bin': 'application/octet-stream', '.pdf': 'application/pdf', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
async function requestHandler(request, response) {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname === '/healthz') return json(response, 200, { status: 'up', role, mode, qualification: 'Synthetic pilot' });
  if (url.pathname === '/api/config') return json(response, 200, { mode, tenantId: process.env.TENANT_ID, clientId: process.env.APP_CLIENT_ID, simulated: true });
  if (url.pathname === '/api/local-session' && request.method === 'POST') {
    requireFact(mode === 'local', 'LOCAL_ONLY', 'Local test identities are disabled in Azure.', 403);
    const value = await body(request); return json(response, 200, { token: await auth.session(value.role, value.importer) });
  }
  if (!url.pathname.startsWith('/api/')) {
    requireFact(request.method === 'GET', 'METHOD', 'Static resources are read-only.', 405);
    const publicRoot = path.join(directory, 'public');
    const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(publicRoot, `.${relative}`);
    requireFact(file.startsWith(`${publicRoot}${path.sep}`), 'NOT_FOUND', 'Resource not found.', 404);
    let bytes;
    try { requireFact((await stat(file)).isFile(), 'NOT_FOUND', 'Resource not found.', 404); bytes = await readFile(file); }
    catch (error) { if (error.code !== 'ENOENT') throw error; throw new DomainError('NOT_FOUND', 'Resource not found.', 404); }
    if (path.extname(file) === '.html') bytes = Buffer.from(bytes.toString('utf8').replace('</head>', '<meta name="cbam-api" content="/api"></head>'));
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache',
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://login.microsoftonline.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" });
    return response.end(bytes);
  }
  const actor = await auth.actor(request.headers.authorization);
  const scope = url.searchParams.get('importer') ?? 'importer-a';
  requireFact(['importer-a', 'importer-b'].includes(scope), 'IMPORTER', 'Unknown importer.', 404);
  if (url.pathname === '/api/me') return json(response, 200, actor);
  authorize(actor, scope, 'operator');
  if (url.pathname === '/api/portfolio' && request.method === 'GET') return json(response, 200, await service.snapshot(scope, actor, url.searchParams.get('cutoff')));
  if (url.pathname === '/api/shipments' && request.method === 'POST') return json(response, 201, await service.register(scope, await body(request), actor));
  const match = url.pathname.match(/^\/api\/shipments\/(SHP-\d{3,6})\/(document|verification|customs|customs-document|trace|source|clarification)$/);
  if (match) {
    const [, id, action] = match, item = await store.read(scope, `shipment/${id}`);
    requireFact(item, 'NOT_FOUND', 'Shipment not found.', 404);
    if (action === 'trace' && request.method === 'GET') return json(response, 200, await store.history(scope, `shipment/${id}`));
    if (action === 'source' && request.method === 'GET') {
      const document = url.searchParams.get('kind') === 'customs' ? item.shipment.customs.document : item.document;
      requireFact(document, 'SOURCE_MISSING', 'No retained source.', 404);
      const bytes = await documents.read(document);
      response.writeHead(200, { 'Content-Type': types[`.${document.type}`], 'Content-Disposition': `inline; filename="${document.name}"`, 'Cache-Control': 'no-store' });
      return response.end(bytes);
    }
    requireFact(request.method === 'POST', 'METHOD', 'This action requires POST.', 405);
    const value = await body(request);
    if (action === 'document' || action === 'customs-document') {
      requireFact(typeof value.base64 === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(value.base64), 'DOCUMENT_ENCODING', 'Invalid base64 document.');
      const document = await documents.retain(scope, id, value.name, Buffer.from(value.base64, 'base64'));
      if (action === 'customs-document') return json(response, 202, await service.correctCustoms(scope, id, await documents.customs(document, item.shipment), actor, value.revision));
      return json(response, 202, await service.attach(scope, id, document, actor, value.revision));
    }
    if (action === 'verification') return json(response, 202, await service.syntheticVerification(scope, id, actor, value.revision));
    if (action === 'customs') return json(response, 202, await service.correctCustoms(scope, id, value.customs, actor, value.revision));
    if (action === 'clarification') return json(response, 202, await service.clarify(scope, id, actor, value.revision));
  }
  if (url.pathname === '/api/declaration/prepare' && request.method === 'POST') return json(response, 201, await service.prepare(scope, actor));
  if (url.pathname === '/api/pilot/rebuild' && request.method === 'POST') return json(response, 200, await store.rebuild(scope));
  if (url.pathname === '/api/pilot/load' && request.method === 'POST') return json(response, 202, await service.load(scope, actor, (await body(request)).count));
  if (url.pathname === '/api/pilot/load-status' && request.method === 'GET') return json(response, 200, await service.loadStatus(scope, actor, url.searchParams.get('id')));
  if (url.pathname === '/api/pilot/rules' && request.method === 'POST') return json(response, 202, await service.installRules(scope, await body(request), actor));
  if (url.pathname === '/api/pilot/fault' && request.method === 'POST') {
    const value = await body(request);
    requireFact(['before-effect', 'after-effect'].includes(value.fault), 'UNKNOWN_FAULT', 'Choose a bounded mock-registry fault.');
    await store.write(scope, async tx => {
      const declaration = await tx.get('declaration/2026');
      requireFact(['Draft', 'Approved'].includes(declaration.status), 'FAULT_SCOPE', 'Prepare a synthetic draft first.');
      await tx.append('declaration/2026', 'FaultArmed', { fault: value.fault }, value.revision);
    });
    return json(response, 202, { armed: value.fault, appliesTo: 'mock registry only' });
  }
  if (url.pathname === '/api/operations' && request.method === 'GET') return json(response, 200, {
    queues: await store.driver.query('SELECT queue,published,dead,COUNT(*) AS count FROM outbox WHERE scope=@scope GROUP BY queue,published,dead', { scope }),
    effects: (await store.effects(scope)).length,
    events: (await store.driver.query('SELECT COUNT(*) AS count FROM events WHERE scope=@scope', { scope }))[0].count,
    paidOperations: (await store.driver.query("SELECT used FROM counters WHERE id='paid-ai-and-document'"))[0]?.used ?? 0,
    paidOperationCap: 60,
  });
  if (['/api/declaration/finance', '/api/declaration/approve', '/api/declaration/file'].includes(url.pathname) && request.method === 'POST') {
    const value = await body(request);
    return json(response, 202, url.pathname.endsWith('/file') ? await service.file(scope, actor, value.digest, value.revision)
      : await service.approval(scope, url.pathname.endsWith('/finance') ? 'finance' : 'declarant', actor, value.digest, value.revision));
  }
  if (url.pathname === '/api/evidence-pack' && request.method === 'GET') {
    const snapshot = await service.snapshot(scope, actor);
    return json(response, 200, { ...snapshot, sourceManifest: snapshot.shipments.map(item => ({ id: item.shipment.id, source: item.document, fields: item.evidence?.fields })),
      exportHash: hash(snapshot), connector: 'Simulated registry; real Azure services only in Azure mode.' });
  }
  throw new DomainError('NOT_FOUND', 'Unknown endpoint. No action was executed.', 404);
}

if (role === 'api') {
  server = http.createServer((request, response) => requestHandler(request, response).catch(error => {
    if (!(error instanceof DomainError)) logger(error);
    if (!response.headersSent) json(response, error.status ?? 500, { code: error.code ?? 'INTERNAL_ERROR', message: error instanceof DomainError ? error.message : 'Operation failed. Inspect correlated server logs; no success is claimed.' });
    else response.destroy(error);
  }));
  server.listen(Number(process.env.PORT ?? 8080), mode === 'local' ? '127.0.0.1' : '0.0.0.0', () => console.log(JSON.stringify({ event: 'ready', mode, role, port: server.address().port })));
}
async function shutdown() {
  if (stopping) return; stopping = true; clearInterval(timer);
  if (server) await new Promise(resolve => server.close(resolve));
  if (receiver) await receiver.close();
  if (bus) await bus.close();
  while (busy) await new Promise(resolve => setTimeout(resolve, 25));
  await store.close();
}
process.on('SIGTERM', () => shutdown().then(() => process.exit(0)).catch(error => { logger(error); process.exitCode = 1; }));
process.on('SIGINT', () => shutdown().then(() => process.exit(0)).catch(error => { logger(error); process.exitCode = 1; }));
