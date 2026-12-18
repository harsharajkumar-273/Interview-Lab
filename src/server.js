import { assessment } from './assessment/api.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { paths, readJson } from './core/paths.js';
import { loadEnvFile, config, activeProvider } from './core/config.js';
import { llmStatus, probe } from './llm/index.js';
import {
  allTasks,
  getTask,
  publicTask,
  specMarkdown,
  visibleCases,
  hiddenCount,
  cases,
  taskCounts,
  starterFiles,
} from './core/catalog.js';
import { detectToolchains } from './core/runner.js';
import { githubSettings, githubStatus, listRepos } from './github/client.js';
import { importRepo } from './github/import.js';
import { listProjects, removeProject } from './core/projects.js';
import { invalidateTasks } from './core/catalog.js';
import {
  createSession,
  getSession,
  listSessions,
  workspaceFiles,
  readWorkspaceFile,
  writeWorkspaceFile,
  readTranscript,
  readSubmission,
  reportPath,
} from './core/store.js';
import * as engine from './interview/engine.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 4_000_000) reject(new Error('payload too large'));
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        reject(new Error(`invalid JSON body: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const monaco = pathname.startsWith('/vs/');
  const root = monaco ? path.join(paths.root, 'node_modules/monaco-editor/min/vs') : paths.public;
  if (monaco) pathname = pathname.slice(3);
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    return send(res, 404, { error: 'not found' });
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-cache' });
  fs.createReadStream(full).pipe(res);
}

/** The shape the UI needs for an imported project. */
function projectSummary(project) {
  return {
    id: project.id,
    title: project.title,
    subtitle: project.subtitle || '',
    level: project.level,
    round: 'ownership',
    timeBudgetMin: project.timeBudgetMin,
    importedAt: project.importedAt,
    repo: project.repo,
    stats: project.digest?.stats || null,
    questionCount: (project.analysis?.questions || []).length,
    offline: Boolean(project.analysis?.offline),
    model: project.analysis?.model || null,
    summary: project.analysis?.summary || '',
    risks: project.analysis?.risks || [],
  };
}

function sessionPayload(id) {
  const session = getSession(id);
  const task = getTask(session.taskId);
  return {
    session,
    task: task ? publicTask(task, { language: session.language }) : null,
    spec: task ? specMarkdown(task) : '',
    files: workspaceFiles(id),
    transcript: readTranscript(id),
    hiddenCount: task ? hiddenCount(task) : 0,
  };
}

export function buildHandler() {
  return async (req, res) => {
    const parsed = url.parse(req.url, true);
    const pathname = parsed.pathname || '/';
    const method = req.method || 'GET';

    try {
      if (!pathname.startsWith('/api/')) {
        if (method !== 'GET') return send(res, 405, { error: 'method not allowed' });
        return serveStatic(req, res, pathname);
      }

      const segments = pathname.split('/').filter(Boolean).slice(1); // drop "api"

      if (pathname === '/api/assessment') {
        if (method === 'GET') return send(res, 200, await assessment());
        if (method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) {
          return send(res, 405, { error: 'JSON POST required' });
        }
        return send(res, 200, await assessment(await readBody(req)));
      }

      // GET /api/status
      if (segments[0] === 'status' && method === 'GET') {
        return send(res, 200, {
          provider: llmStatus(),
          toolchains: detectToolchains(),
          counts: taskCounts(),
          port: config().server?.port,
          root: paths.root,
        });
      }

      // GET /api/probe
      if (segments[0] === 'probe' && method === 'GET') {
        return send(res, 200, { probe: await probe() });
      }

      // GET /api/repos - every task as a repository, with your attempt history
      if (segments[0] === 'repos' && !segments[1] && method === 'GET') {
        const sessions = listSessions();
        const repos = allTasks().map((task) => {
          const attempts = sessions.filter((s) => s.taskId === task.id);
          const scored = attempts.filter((a) => a.hasReport);
          return {
            ...publicTask(task),
            caseCount:
              task.round === 'project' || task.round === 'dsa' || task.round === 'debug'
                ? (cases(task).cases || []).length
                : 0,
            fileCounts: Object.fromEntries(
              (task.languages || []).map((lang) => [lang, starterFiles(task, lang).length]),
            ),
            attempts: attempts.length,
            scoredAttempts: scored.length,
            status: attempts.some((a) => a.accepted || (!task.languages?.length && a.overall !== null && !a.offline)) ? 'solved' : attempts.length ? 'attempted' : 'todo',
            submissions: attempts.reduce((sum, a) => sum + (a.submissions || 0), 0),
            lastVerdict: attempts.find((a) => a.lastVerdict)?.lastVerdict || null,
            lastAttemptAt: attempts[0]?.updatedAt || null,
            phases: [...new Set(attempts.map((a) => a.phase))],
          };
        });
        return send(res, 200, { repos });
      }

      // GET /api/repos/:id - repo page: trees per language, spec, attempts
      if (segments[0] === 'repos' && segments[1] && method === 'GET') {
        const task = getTask(segments[1]);
        if (!task) return send(res, 404, { error: `unknown repo ${segments[1]}` });
        const sessions = listSessions().filter((s) => s.taskId === task.id);
        return send(res, 200, {
          task: publicTask(task),
          spec: specMarkdown(task),
          caseCount: (cases(task).cases || []).length,
          trees: Object.fromEntries((task.languages || []).map((lang) => [lang, starterFiles(task, lang)])),
          visibleCases: visibleCases(task),
          hiddenCount: hiddenCount(task),
          attempts: sessions,
        });
      }

      // GET /api/tasks
      if (segments[0] === 'tasks' && !segments[1] && method === 'GET') {
        const tasks = allTasks().map((task) => ({
          ...publicTask(task),
          caseCount: task.round === 'project' || task.round === 'dsa' || task.round === 'debug' ? (cases(task).cases || []).length : 0,
        }));
        return send(res, 200, { tasks });
      }

      // GET /api/tasks/:id
      if (segments[0] === 'tasks' && segments[1] && method === 'GET') {
        const task = getTask(segments[1]);
        if (!task) return send(res, 404, { error: `unknown task ${segments[1]}` });
        return send(res, 200, {
          task: publicTask(task),
          spec: specMarkdown(task),
          visibleCases: visibleCases(task),
          hiddenCount: hiddenCount(task),
        });
      }

      // ------------------------------------------------------- GitHub imports
      if (segments[0] === 'github') {
        const flag = (value) => /^(1|true|yes|on)$/i.test(String(value || ''));

        if (segments[1] === 'status' && method === 'GET') {
          return send(res, 200, {
            ...githubStatus(),
            provider: llmStatus().provider,
            imports: listProjects().map(projectSummary),
          });
        }

        if (segments[1] === 'repos' && method === 'GET') {
          const repos = await listRepos({
            includeForks: flag(parsed.query.forks),
            includePrivate: flag(parsed.query.private) || githubSettings().includePrivate,
          });
          const imported = new Set(listProjects().map((project) => project.repo?.full));
          return send(res, 200, {
            repos: repos.map((repo) => ({ ...repo, imported: imported.has(repo.full) })),
          });
        }

        if (segments[1] === 'import' && method === 'POST') {
          const body = await readBody(req);
          const wanted = Array.isArray(body.repos) ? body.repos : body.repo ? [body.repo] : [];
          if (!wanted.length) return send(res, 400, { error: 'send {"repos": ["owner/name"]} - one or more repositories' });
          if (wanted.length > 8) return send(res, 400, { error: 'import at most 8 repositories at a time (each one is read and analysed)' });

          const results = [];
          for (const full of wanted) {
            try {
              const imported = await importRepo(String(full), { includePrivate: Boolean(body.includePrivate) });
              results.push({ full: String(full), ok: true, id: imported.id, project: projectSummary(imported.project) });
            } catch (err) {
              results.push({ full: String(full), ok: false, error: err.message });
            }
          }
          invalidateTasks();
          return send(res, 200, { results, imports: listProjects().map(projectSummary) });
        }

        if (segments[1] === 'imports' && !segments[2] && method === 'GET') {
          return send(res, 200, { imports: listProjects().map(projectSummary) });
        }

        if (segments[1] === 'imports' && segments[2] && method === 'DELETE') {
          const removed = removeProject(segments[2]);
          invalidateTasks();
          return removed ? send(res, 200, { removed: segments[2] }) : send(res, 404, { error: `no imported project ${segments[2]}` });
        }

        if (segments[1] === 'imports' && segments[2] && segments[3] === 'refresh' && method === 'POST') {
          const project = listProjects().find((item) => item.id === segments[2]);
          if (!project) return send(res, 404, { error: `no imported project ${segments[2]}` });
          const imported = await importRepo(project.repo.full, { includePrivate: true });
          invalidateTasks();
          return send(res, 200, { id: imported.id, project: projectSummary(imported.project) });
        }
      }

      // /api/sessions
      if (segments[0] === 'sessions') {
        if (!segments[1]) {
          if (method === 'GET') return send(res, 200, { sessions: listSessions() });
          if (method === 'POST') {
            const body = await readBody(req);
            const session = createSession({ taskId: body.taskId, language: body.language });
            const { opening } = await engine.startInterview(session.id);
            return send(res, 201, { ...sessionPayload(session.id), opening });
          }
          return send(res, 405, { error: 'method not allowed' });
        }

        const id = segments[1];
        const action = segments[2];

        if (!action && method === 'GET') return send(res, 200, sessionPayload(id));

        if (action === 'file') {
          const relative = parsed.query.path;
          if (!relative) return send(res, 400, { error: 'path query parameter required' });
          if (method === 'GET') return send(res, 200, { path: relative, content: readWorkspaceFile(id, relative) });
          if (method === 'PUT' || method === 'POST') {
            const body = await readBody(req);
            return send(res, 200, writeWorkspaceFile(id, body.path || relative, body.content ?? ''));
          }
        }

        if (action === 'test' && method === 'POST') {
          const body = await readBody(req);
          const mode = body.mode === 'submit' ? 'submit' : body.mode === 'custom' ? 'custom' : 'run';
          const run = await engine.runTests(id, {
            mode,
            visibleOnly: Boolean(body.visibleOnly),
            customCase: body.case || body.customCase || null,
          });
          return send(res, 200, {
            summary: run.summary,
            results: run.results,
            build: run.build,
            verdict: run.verdict,
            mode: run.mode,
            durationMs: run.durationMs,
            memoryKb: run.memoryKb || 0,
            customInput: run.customInput || null,
            session: run.session,
          });
        }

        if (action === 'submissions' && segments[3] && method === 'GET') {
          const found = readSubmission(id, segments[3]);
          if (!found) return send(res, 404, { error: `no submission at index ${segments[3]}` });
          return send(res, 200, found);
        }

        if (action === 'chat' && method === 'POST') {
          const body = await readBody(req);
          const result = await engine.say(id, body.message || '');
          return send(res, 200, {
            reply: result.reply,
            phase: result.phase,
            phaseLabel: result.phaseLabel,
            offline: result.offline,
            transcript: readTranscript(id),
          });
        }

        if (action === 'hint' && method === 'POST') {
          const result = await engine.hint(id);
          return send(res, 200, {
            hint: result.hint,
            level: result.level,
            max: result.max,
            penalty: result.penalty,
            transcript: readTranscript(id),
          });
        }

        if (action === 'score' && method === 'POST') {
          const result = await engine.score(id);
          return send(res, 200, { session: result.session, scorecard: result.scorecard, report: result.report });
        }

        if (action === 'report' && method === 'GET') {
          const file = reportPath(id);
          if (!fs.existsSync(file)) return send(res, 404, { error: 'no report yet - score the session first' });
          return send(res, 200, { markdown: fs.readFileSync(file, 'utf8'), path: file });
        }
      }

      return send(res, 404, { error: `no route for ${method} ${pathname}` });
    } catch (err) {
      const status = /no session|unknown task|unknown op/.test(err.message) ? 404 : 400;
      return send(res, status, { error: err.message });
    }
  };
}

export async function startServer({ port = 7373, open = true } = {}) {
  loadEnvFile();
  const handler = buildHandler();
  const server = http.createServer((req, res) => {
    handler(req, res).catch((err) => {
      try {
        send(res, 500, { error: err.message });
      } catch {
        /* response already gone */
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });

  const address = `http://127.0.0.1:${port}`;
  const status = llmStatus();
  process.stdout.write(`\n  MAANG Interview Lab\n`);
  process.stdout.write(`  ${address}\n`);
  process.stdout.write(
    `  interviewer: ${status.live ? status.provider + ' (' + status.fastModel + ')' : 'offline mock - add an API key to .env'}\n`,
  );
  process.stdout.write(`  sessions:    ${paths.sessions}\n\n`);

  if (open && process.env.LAB_NO_OPEN !== '1') {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
    import('node:child_process')
      .then(({ spawn }) => spawn(opener, [address], { stdio: 'ignore', detached: true }).unref())
      .catch(() => {});
  }

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (import.meta.url === url.pathToFileURL(process.argv[1] || '').href) {
  startServer({ port: Number(process.env.LAB_PORT || 7373) }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
