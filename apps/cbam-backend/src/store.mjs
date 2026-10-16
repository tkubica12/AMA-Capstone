import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fold, DomainError } from './domain.mjs';

const definitions = {
  control: 'scope VARCHAR(80) NOT NULL PRIMARY KEY, revision INT NOT NULL',
  streams: 'scope VARCHAR(80) NOT NULL, id VARCHAR(160) NOT NULL, revision INT NOT NULL, body NVARCHAR(MAX) NOT NULL, PRIMARY KEY(scope,id)',
  events: 'id VARCHAR(36) NOT NULL PRIMARY KEY, scope VARCHAR(80) NOT NULL, stream VARCHAR(160) NOT NULL, seq INT NOT NULL, type VARCHAR(60) NOT NULL, body NVARCHAR(MAX) NOT NULL, knownAt VARCHAR(32) NOT NULL, UNIQUE(scope,stream,seq)',
  outbox: 'id VARCHAR(36) NOT NULL PRIMARY KEY, scope VARCHAR(80) NOT NULL, queue VARCHAR(40) NOT NULL, body NVARCHAR(MAX) NOT NULL, published INT NOT NULL, attempts INT NOT NULL, error NVARCHAR(MAX), dead INT NOT NULL',
  inbox: 'scope VARCHAR(80) NOT NULL, consumer VARCHAR(40) NOT NULL, id VARCHAR(36) NOT NULL, PRIMARY KEY(scope,consumer,id)',
  effects: 'id VARCHAR(160) NOT NULL PRIMARY KEY, scope VARCHAR(80) NOT NULL, digest VARCHAR(64) NOT NULL, body NVARCHAR(MAX) NOT NULL',
  counters: 'id VARCHAR(80) NOT NULL PRIMARY KEY, used INT NOT NULL',
  extractions: 'scope VARCHAR(80) NOT NULL, id VARCHAR(36) NOT NULL, status VARCHAR(20) NOT NULL, body NVARCHAR(MAX), PRIMARY KEY(scope,id)',
};

export function sqlIdentitySid(id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new DomainError('DB_PRINCIPAL', 'A managed identity client ID must be a GUID.');
  const raw = id.replaceAll('-', '').toLowerCase();
  return raw.slice(0, 8).match(/../g).reverse().join('') + raw.slice(8, 12).match(/../g).reverse().join('') +
    raw.slice(12, 16).match(/../g).reverse().join('') + raw.slice(16);
}

export class Store {
  constructor(driver) { this.driver = driver; }
  async initialize() {
    for (const [table, definition] of Object.entries(definitions)) {
      const ddl = this.driver.sql
        ? `IF OBJECT_ID('${table}', 'U') IS NULL CREATE TABLE ${table} (${definition})`
        : `CREATE TABLE IF NOT EXISTS ${table} (${definition.replaceAll('NVARCHAR(MAX)', 'TEXT')})`;
      await this.driver.query(ddl);
    }
  }
  async read(scope, id) {
    const rows = await this.driver.query('SELECT revision,body FROM streams WHERE scope=@scope AND id=@id', { scope, id });
    return rows.length ? { revision: rows[0].revision, ...JSON.parse(rows[0].body) } : null;
  }
  async list(scope, prefix = 'shipment/') {
    const rows = await this.driver.query('SELECT id,revision,body FROM streams WHERE scope=@scope AND id LIKE @prefix ORDER BY id', { scope, prefix: `${prefix}%` });
    return rows.map(row => ({ id: row.id, revision: row.revision, ...JSON.parse(row.body) }));
  }
  async history(scope, stream) {
    const rows = await this.driver.query('SELECT id,seq,type,body,knownAt FROM events WHERE scope=@scope AND stream=@stream ORDER BY seq', { scope, stream });
    return rows.map(row => ({ ...row, data: JSON.parse(row.body) }));
  }
  async write(scope, callback, delivery = null) {
    return this.driver.transaction(async connection => {
      const query = connection.query.bind(connection);
      if (this.driver.sql) {
        await query('IF NOT EXISTS (SELECT 1 FROM control WITH (UPDLOCK,HOLDLOCK) WHERE scope=@scope) INSERT INTO control(scope,revision) VALUES(@scope,0)', { scope });
        await query('SELECT revision FROM control WITH (UPDLOCK,HOLDLOCK) WHERE scope=@scope', { scope });
      } else await query('INSERT OR IGNORE INTO control(scope,revision) VALUES(@scope,0)', { scope });
      if (delivery && (await query('SELECT id FROM inbox WHERE scope=@scope AND consumer=@consumer AND id=@id', { scope, ...delivery })).length) return { duplicate: true };
      const loaded = new Map(), events = [], messages = [];
      const load = async id => {
        if (!loaded.has(id)) {
          const rows = await query('SELECT revision,body FROM streams WHERE scope=@scope AND id=@id', { scope, id });
          loaded.set(id, rows.length ? { revision: rows[0].revision, state: JSON.parse(rows[0].body), exists: true } : { revision: 0, state: {}, exists: false });
        }
        return loaded.get(id);
      };
      const tx = {
        get: async id => { const item = await load(id); return { ...item.state, revision: item.revision }; },
        list: async prefix => {
          const rows = await query('SELECT id,revision,body FROM streams WHERE scope=@scope AND id LIKE @prefix ORDER BY id', { scope, prefix: `${prefix}%` });
          return rows.map(row => ({ id: row.id, revision: row.revision, ...JSON.parse(row.body) }));
        },
        append: async (id, type, data, expected = null, knownAt = new Date().toISOString()) => {
          const item = await load(id);
          if (expected !== null && item.revision !== expected) throw new DomainError('STALE_REVISION', 'The stream changed. Reload before making a decision.', 409);
          const event = { id: randomUUID(), scope, stream: id, seq: item.revision + 1, type, data, knownAt };
          item.state = fold(item.state, event); item.revision++; item.changed = true; events.push(event);
          return event;
        },
        enqueue: (queue, body) => { const id = randomUUID(); messages.push({ id, queue, body }); return id; },
      };
      const result = await callback(tx);
      for (const event of events) await query('INSERT INTO events(id,scope,stream,seq,type,body,knownAt) VALUES(@id,@scope,@stream,@seq,@type,@body,@knownAt)', { ...event, body: JSON.stringify(event.data), data: undefined });
      for (const [id, item] of loaded) {
        if (!item.changed) continue;
        if (item.exists) await query('UPDATE streams SET revision=@revision,body=@body WHERE scope=@scope AND id=@id', { scope, id, revision: item.revision, body: JSON.stringify(item.state) });
        else await query('INSERT INTO streams(scope,id,revision,body) VALUES(@scope,@id,@revision,@body)', { scope, id, revision: item.revision, body: JSON.stringify(item.state) });
      }
      for (const message of messages) await query('INSERT INTO outbox(id,scope,queue,body,published,attempts,dead) VALUES(@id,@scope,@queue,@body,0,0,0)', { ...message, scope, body: JSON.stringify(message.body) });
      if (delivery) await query('INSERT INTO inbox(scope,consumer,id) VALUES(@scope,@consumer,@id)', { scope, ...delivery });
      if (events.length) await query('UPDATE control SET revision=revision+1 WHERE scope=@scope', { scope });
      return result;
    });
  }
  async pending(limit = 20) {
    const sql = this.driver.sql ? `SELECT TOP (${limit}) * FROM outbox WHERE published=0 AND dead=0 ORDER BY id` : `SELECT * FROM outbox WHERE published=0 AND dead=0 ORDER BY id LIMIT ${limit}`;
    return (await this.driver.query(sql)).map(row => ({ ...row, body: JSON.parse(row.body) }));
  }
  async markPublished(id) { await this.driver.query('UPDATE outbox SET published=1 WHERE id=@id', { id }); }
  async markFailed(id, error) {
    await this.driver.query('UPDATE outbox SET attempts=attempts+1,error=@error WHERE id=@id', { id, error: error.message });
    await this.driver.query('UPDATE outbox SET dead=1 WHERE id=@id AND attempts>=5', { id });
  }
  async reserveOperation(id, cap = 60) {
    return this.driver.transaction(async connection => {
      const query = connection.query.bind(connection);
      if (this.driver.sql) await query('IF NOT EXISTS(SELECT 1 FROM counters WITH (UPDLOCK,HOLDLOCK) WHERE id=@id) INSERT INTO counters(id,used) VALUES(@id,0)', { id });
      else await query('INSERT OR IGNORE INTO counters(id,used) VALUES(@id,0)', { id });
      const rows = await query(`SELECT used FROM counters ${this.driver.sql ? 'WITH (UPDLOCK,HOLDLOCK)' : ''} WHERE id=@id`, { id });
      if (rows[0].used >= cap) throw new DomainError('OPERATION_CAP', 'The cumulative paid-operation cap is reached.', 429);
      await query('UPDATE counters SET used=used+1 WHERE id=@id', { id });
      return rows[0].used + 1;
    });
  }
  async effect(scope, id, digest) {
    return this.driver.transaction(async connection => {
      const query = connection.query.bind(connection);
      const rows = await query(`SELECT scope,digest,body FROM effects ${this.driver.sql ? 'WITH (UPDLOCK,HOLDLOCK)' : ''} WHERE id=@id`, { id });
      if (rows.length) {
        if (rows[0].scope !== scope || rows[0].digest !== digest) throw new DomainError('IDEMPOTENCY_CONFLICT', 'The effect key belongs to another request.', 409);
        return JSON.parse(rows[0].body);
      }
      const receipt = { id: `SIMULATED-${id}`, adapter: 'MOCK_REGISTRY_NOT_REAL_FILING', digest, acknowledgedAt: new Date().toISOString() };
      await query('INSERT INTO effects(id,scope,digest,body) VALUES(@id,@scope,@digest,@body)', { scope, id, digest, body: JSON.stringify(receipt) });
      return receipt;
    });
  }
  async effects(scope) { return (await this.driver.query('SELECT body FROM effects WHERE scope=@scope', { scope })).map(row => JSON.parse(row.body)); }
  async claimExtraction(scope, id) {
    return this.driver.transaction(async connection => {
      const rows = await connection.query(`SELECT status,body FROM extractions ${this.driver.sql ? 'WITH (UPDLOCK,HOLDLOCK)' : ''} WHERE scope=@scope AND id=@id`, { scope, id });
      if (rows.length) {
        if (rows[0].status === 'Completed') return { cached: JSON.parse(rows[0].body) };
        throw new DomainError('EXTRACTION_OUTCOME_UNKNOWN', 'A prior extraction attempt may have consumed a paid call. Review and upload a new revision; no automatic paid retry.', 409);
      }
      await connection.query("INSERT INTO extractions(scope,id,status) VALUES(@scope,@id,'Claimed')", { scope, id });
      return { claimed: true };
    });
  }
  async completeExtraction(scope, id, result) {
    await this.driver.query("UPDATE extractions SET status='Completed',body=@body WHERE scope=@scope AND id=@id", { scope, id, body: JSON.stringify(result) });
  }
  async rebuild(scope) {
    return this.driver.transaction(async connection => {
      if (this.driver.sql) await connection.query('SELECT revision FROM control WITH (UPDLOCK,HOLDLOCK) WHERE scope=@scope', { scope });
      const rows = await connection.query('SELECT stream,seq,type,body,knownAt FROM events WHERE scope=@scope ORDER BY stream,seq', { scope });
      const rebuilt = new Map();
      for (const row of rows) {
        const previous = rebuilt.get(row.stream) ?? { state: {}, revision: 0 };
        if (row.seq !== previous.revision + 1) throw new DomainError('EVENT_GAP', 'Cannot replay a discontinuous stream.');
        rebuilt.set(row.stream, { revision: row.seq, state: fold(previous.state, { ...row, data: JSON.parse(row.body) }) });
      }
      await connection.query('DELETE FROM streams WHERE scope=@scope', { scope });
      for (const [id, item] of rebuilt) await connection.query('INSERT INTO streams(scope,id,revision,body) VALUES(@scope,@id,@revision,@body)', { scope, id, revision: item.revision, body: JSON.stringify(item.state) });
      return { streams: rebuilt.size, events: rows.length, externalCalls: 0 };
    });
  }
  async close() { await this.driver.close(); }
}

export async function sqliteStore(file) {
  const { DatabaseSync } = await import('node:sqlite');
  await mkdir(path.dirname(file), { recursive: true });
  const database = new DatabaseSync(file);
  database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000');
  let tail = Promise.resolve();
  const query = async (sql, params = {}) => {
    const statement = database.prepare(sql);
    const filtered = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined));
    return statement.columns().length ? statement.all(filtered) : (statement.run(filtered), []);
  };
  const driver = {
    sql: false, query: async (sql, params) => { await tail; return query(sql, params); },
    transaction: async callback => {
      const previous = tail; let release; tail = new Promise(resolve => { release = resolve; }); await previous;
      database.exec('BEGIN IMMEDIATE');
      try { const result = await callback({ query }); database.exec('COMMIT'); return result; }
      catch (error) { database.exec('ROLLBACK'); throw error; }
      finally { release(); }
    },
    close: async () => { await tail; database.close(); },
  };
  const store = new Store(driver); await store.initialize(); return store;
}

export async function sqlStore(config) {
  const { default: mssql } = await import('mssql');
  const pool = await new mssql.ConnectionPool({
    server: config.server, database: config.database,
    authentication: { type: 'azure-active-directory-default', options: { clientId: config.clientId } },
    options: { encrypt: true, trustServerCertificate: false }, pool: { max: 5, min: 0 }, requestTimeout: 60000,
  }).connect();
  const queryOn = async (owner, sql, params = {}) => {
    const request = new mssql.Request(owner);
    for (const [name, value] of Object.entries(params)) {
      if (value === undefined) continue;
      request.input(name, typeof value === 'number' ? mssql.Int : ['body', 'error'].includes(name) ? mssql.NVarChar(mssql.MAX) : mssql.VarChar(200), value);
    }
    return (await request.query(sql)).recordset ?? [];
  };
  const driver = {
    sql: true, query: (sql, params) => queryOn(pool, sql, params),
    transaction: async callback => {
      const transaction = new mssql.Transaction(pool); await transaction.begin(mssql.ISOLATION_LEVEL.SERIALIZABLE);
      try { const result = await callback({ query: (sql, params) => queryOn(transaction, sql, params) }); await transaction.commit(); return result; }
      catch (error) { if (!transaction._aborted) await transaction.rollback(); throw error; }
    },
    close: () => pool.close(),
  };
  return new Store(driver);
}
