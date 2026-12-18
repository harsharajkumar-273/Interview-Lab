import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { ensureDir } from '../core/paths.js';

const children = new Set();
process.on('exit', () => {
  for (const proc of children) proc.kill('SIGINT');
});
const binary = (name) => (process.env.LAB_PG_BIN ? path.join(process.env.LAB_PG_BIN, name) : name);

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  server.close();
  return port;
}

// Each preview owns a private cluster. Never use a developer's default PostgreSQL service.
export async function database(directory) {
  const root = ensureDir(directory);
  const secrets = path.join(root, 'credentials.json');
  const data = path.join(root, 'data');
  if (!fs.existsSync(secrets)) {
    fs.writeFileSync(
      secrets,
      JSON.stringify({ admin: randomBytes(24).toString('hex'), app: randomBytes(24).toString('hex') }),
      { mode: 0o600, flag: 'wx' },
    );
  }
  const { admin, app } = JSON.parse(fs.readFileSync(secrets, 'utf8'));
  const env = { PATH: process.env.PATH, LC_ALL: 'C' };
  if (!fs.existsSync(path.join(data, 'PG_VERSION'))) {
    const pwfile = path.join(root, 'bootstrap');
    fs.writeFileSync(pwfile, admin + '\n', { mode: 0o600 });
    try {
      await promisify(execFile)(
        binary('initdb'),
        [
          '-D',
          data,
          '-U',
          'lab_admin',
          '--auth=scram-sha-256',
          '--pwfile=' + pwfile,
          '--encoding=UTF8',
          '--locale=C',
        ],
        { env, timeout: 30000 },
      );
    } finally {
      fs.unlinkSync(pwfile);
    }
  }
  const port = await freePort();
  const proc = spawn(
    binary('postgres'),
    [
      '-D',
      data,
      '-h',
      '127.0.0.1',
      '-p',
      String(port),
      '-k',
      '',
      '-c',
      'shared_buffers=16MB',
      '-c',
      'max_connections=15',
    ],
    { env, stdio: ['ignore', 'ignore', 'pipe'] },
  );
  children.add(proc);
  let logs = '';
  proc.stderr.on('data', (chunk) => (logs = (logs + chunk).slice(-1500)));
  proc.on('error', (err) => {
    logs = err.message;
  });
  const closed = new Promise((resolve) =>
    proc.once('close', () => {
      children.delete(proc);
      resolve();
    }),
  );
  async function close() {
    if (children.has(proc)) proc.kill('SIGINT');
    await closed;
  }
  try {
    for (let i = 0; i < 100; i++) {
      if (!children.has(proc)) throw Error('Private PostgreSQL startup failed: ' + logs);
      const client = new pg.Client({
        host: '127.0.0.1',
        port,
        user: 'lab_admin',
        password: admin,
        database: 'postgres',
        ssl: false,
        connectionTimeoutMillis: 1000,
      });
      try {
        await client.connect();
      } catch (err) {
        await client.end().catch(() => {});
        if (i === 99) throw err;
        await delay(60);
        continue;
      }
      try {
        const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname='practice'");
        if (!exists.rowCount) await client.query("CREATE ROLE practice LOGIN PASSWORD '" + app + "'");
        await client.query('ALTER SCHEMA public OWNER TO practice');
        await client.query('GRANT CREATE ON DATABASE postgres TO practice');
        await client.query('ALTER ROLE practice SET statement_timeout TO 4000');
      } finally {
        await client.end();
      }
      return { port, close, password: app };
    }
  } catch (err) {
    await close();
    throw err;
  }
}
