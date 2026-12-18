/**
 * A tiny fake GitHub API for tests. Serves a handful of repositories with real
 * file content so the importer can run end to end without network access or a token.
 *
 *   node scripts/fake-github.js            # port 9911
 *   GITHUB_API_BASE=http://127.0.0.1:9911 node scripts/ghtest.js
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PORT = Number(process.env.FAKE_GITHUB_PORT || 9911);

const README = `# Sample App

A queue-backed job runner used by our internal tools. It accepts HTTP work items,
persists them in SQLite through a small repository layer, and drains the queue with
a single worker process.

## Why
We had cron jobs that silently overlapped. This gives us one worker, an explicit
lease column, and a dashboard endpoint that reports queue depth.

## Running
\`\`\`bash
npm install
npm run dev
\`\`\`
`;

const FILES = {
  'README.md': README,
  'package.json': JSON.stringify(
    {
      name: 'sample-app',
      version: '1.4.2',
      scripts: { dev: 'tsx src/index.ts', test: 'vitest run', lint: 'eslint src' },
      dependencies: { express: '^4.19.2', 'better-sqlite3': '^11.0.0', pino: '^9.0.0', zod: '^3.23.8' },
      devDependencies: { vitest: '^2.0.0', typescript: '^5.5.0', tsx: '^4.16.0' },
    },
    null,
    2,
  ),
  'Dockerfile': 'FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nCMD ["node", "dist/index.js"]\n',
  '.github/workflows/ci.yml': 'name: ci\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test\n',
  'src/index.ts': `import { createServer } from './server';
import { openDb } from './db';
import { Queue } from './queue';

const db = openDb(process.env.DB_PATH ?? 'jobs.sqlite');
const queue = new Queue(db, { leaseSeconds: 30, batchSize: 20 });

createServer({ queue }).listen(process.env.PORT ?? 8080, () => {
  // The worker drains in-process; a second worker would double-drain, so we cap it.
  queue.start();
});
`,
  'src/server.ts': `import express from 'express';
import { z } from 'zod';

const Job = z.object({ kind: z.enum(['email', 'thumbnail', 'reindex']), payload: z.record(z.unknown()) });

export function createServer({ queue }: { queue: { push: (job: unknown) => Promise<string>; depth: () => number } }) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.post('/jobs', async (req, res) => {
    const parsed = Job.safeParse(req.body);
    if (!parsed.success) return res.status(422).json({ error: parsed.error.flatten() });
    const id = await queue.push(parsed.data);
    return res.status(202).json({ id });
  });

  app.get('/health', (_req, res) => res.json({ depth: queue.depth() }));
  return app;
}
`,
  'src/db.ts': `import Database from 'better-sqlite3';

export function openDb(file: string) {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(\`
    create table if not exists jobs (
      id integer primary key autoincrement,
      kind text not null,
      payload text not null,
      state text not null default 'pending',
      lease_until integer
    );
    create index if not exists jobs_state on jobs(state, id);
  \`);
  return db;
}
`,
  'src/queue.ts': `export class Queue {
  constructor(private db: any, private opts: { leaseSeconds: number; batchSize: number }) {}

  async push(job: unknown) {
    const info = this.db
      .prepare('insert into jobs (kind, payload) values (?, ?)')
      .run((job as any).kind, JSON.stringify((job as any).payload));
    return String(info.lastInsertRowid);
  }

  depth() {
    return this.db.prepare("select count(*) as n from jobs where state = 'pending'").get().n as number;
  }

  start() {
    setInterval(() => this.drain(), 1000).unref();
  }

  private drain() {
    // Deliberately naive: one lease per tick, no jitter. A crash mid-drain leaves
    // the row leased until lease_until, which the retry loop picks up.
    const rows = this.db.prepare("select * from jobs where state = 'pending' limit ?").all(this.opts.batchSize);
    for (const row of rows as any[]) {
      this.db.prepare("update jobs set state = 'done' where id = ?").run(row.id);
    }
  }
}
`,
  'tests/server.test.ts': `import { describe, it, expect } from 'vitest';
import { createServer } from '../src/server';

describe('server', () => {
  it('rejects an unknown job kind', async () => {
    const app = createServer({ queue: { push: async () => '1', depth: () => 0 } as any });
    expect(app).toBeTruthy();
  });
});
`,
};

const TREE = Object.keys(FILES);
const COMMITS = [
  { sha: 'a1b2c3d', message: 'queue: lease rows instead of deleting them', author: 'Octo Cat', date: '2026-01-12T10:00:00Z' },
  { sha: 'e4f5a6b', message: 'db: WAL mode and an index on (state, id)', author: 'Octo Cat', date: '2026-01-09T09:12:00Z' },
  { sha: 'c7d8e9f', message: 'server: validate payloads with zod before enqueue', author: 'Octo Cat', date: '2026-01-05T18:40:00Z' },
];

const REPOS = [
  {
    full_name: 'octo/sample-app',
    name: 'sample-app',
    owner: { login: 'octo' },
    description: 'Queue-backed job runner with a lease column and a depth endpoint',
    private: false,
    fork: false,
    archived: false,
    stargazers_count: 12,
    forks_count: 3,
    open_issues_count: 4,
    language: 'TypeScript',
    topics: ['queue', 'sqlite', 'express'],
    size: 240,
    default_branch: 'main',
    pushed_at: '2026-01-12T10:00:00Z',
    created_at: '2025-08-01T09:00:00Z',
    html_url: 'https://github.com/octo/sample-app',
    homepage: 'https://sample.example.dev',
  },
  {
    full_name: 'octo/private-app',
    name: 'private-app',
    owner: { login: 'octo' },
    description: 'Internal billing reconciliation service',
    private: true,
    fork: false,
    archived: false,
    stargazers_count: 0,
    forks_count: 0,
    open_issues_count: 1,
    language: 'Python',
    topics: ['billing'],
    size: 90,
    default_branch: 'main',
    pushed_at: '2026-01-02T11:00:00Z',
    created_at: '2025-11-01T09:00:00Z',
    html_url: 'https://github.com/octo/private-app',
    homepage: null,
  },
  {
    full_name: 'octo/forked-lib',
    name: 'forked-lib',
    owner: { login: 'octo' },
    description: 'A fork of someone else’s parser',
    private: false,
    fork: true,
    archived: false,
    stargazers_count: 0,
    forks_count: 0,
    open_issues_count: 0,
    language: 'Go',
    topics: [],
    size: 40,
    default_branch: 'main',
    pushed_at: '2025-12-01T11:00:00Z',
    created_at: '2025-12-01T09:00:00Z',
    html_url: 'https://github.com/octo/forked-lib',
    homepage: null,
  },
];

function send(res, status, body, contentType = 'application/json') {
  res.writeHead(status, { 'content-type': contentType, 'x-ratelimit-remaining': '4999' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

export function createFakeGitHub({ requireToken = false } = {}) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const parts = url.pathname.split('/').filter(Boolean);
    const authed = Boolean(req.headers.authorization);

    if (authed && String(req.headers.authorization).includes('bad-token')) return send(res, 401, { message: 'Bad credentials' });
    if (requireToken && !authed) return send(res, 401, { message: 'Requires authentication' });

    // One page only; the client filters forks and private repos on its own.
    if (url.pathname === '/user/repos') return send(res, 200, REPOS);
    if (parts[0] === 'users' && parts[2] === 'repos') {
      return send(res, 200, REPOS.filter((repo) => !repo.private && !repo.fork));
    }

    if (parts[0] === 'repos') {
      const full = `${parts[1]}/${parts[2]}`;
      const repo = REPOS.find((item) => item.full_name === full);
      if (!repo) return send(res, 404, { message: 'Not Found' });
      if (repo.private && !authed) return send(res, 404, { message: 'Not Found' });

      const rest = parts.slice(3);
      if (!rest.length) return send(res, 200, repo);
      if (rest[0] === 'languages') return send(res, 200, { TypeScript: 18400, JavaScript: 900, Shell: 120 });
      if (rest[0] === 'readme') return send(res, 200, README, 'text/plain');
      if (rest[0] === 'commits') return send(res, 200, COMMITS.map((commit) => ({ sha: commit.sha, commit: { message: commit.message, author: { name: commit.author, date: commit.date } } })));
      if (rest[0] === 'git' && rest[1] === 'trees') {
        return send(res, 200, { tree: TREE.map((filePath) => ({ path: filePath, type: 'blob' })) });
      }
      if (rest[0] === 'contents') {
        const filePath = rest.slice(1).join('/');
        if (!(filePath in FILES)) return send(res, 404, { message: 'Not Found' });
        return send(res, 200, FILES[filePath], 'text/plain');
      }
    }

    return send(res, 404, { message: 'Not Found' });
  });
}

export async function startFakeGitHub({ port = PORT, requireToken = false } = {}) {
  const server = createFakeGitHub({ requireToken });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  return { server, port, url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

const invokedDirectly = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  startFakeGitHub().then(({ url }) => {
    process.stdout.write(`fake github on ${url}\n`);
  });
}
