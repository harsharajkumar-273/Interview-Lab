import { spawn, execFileSync, execFile } from 'node:child_process';
import { promisify, isDeepStrictEqual } from 'node:util';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { paths, ensureDir } from '../core/paths.js';
import { database } from './postgres.js';
import { bundle, uiScenario } from './react.js';
import { execute } from './runner.js';

const command = promisify(execFile);
const runtime = path.join(paths.root, 'spring');

const previews = new Map();
const children = new Set();
const resolving = {};

function javaHome() {
  if (process.env.LAB_JAVA_HOME) return process.env.LAB_JAVA_HOME;
  if (process.platform === 'darwin')
    return execFileSync('/usr/libexec/java_home', ['-v', '17'], { encoding: 'utf8' }).trim();
  return process.env.JAVA_HOME || path.dirname(path.dirname(fs.realpathSync('/usr/bin/javac')));
}
async function dependencies(pg) {
  const classpath = path.join(paths.cache, 'spring', pg ? 'pg-classpath' : 'classpath');
  if (!fs.existsSync(classpath)) {
    ensureDir(path.dirname(classpath));
    resolving[classpath] ??= command(
      'mvn',
      [
        '-B',
        '-ntp',
        '-f',
        path.join(runtime, pg ? 'pg' : '', 'pom.xml'),
        'dependency:build-classpath',
        '-DincludeScope=runtime',
        '-Dmdep.outputFile=' + classpath,
      ],
      {
        env: { ...process.env, JAVA_HOME: javaHome() },
        timeout: 180000,
      },
    ).finally(() => {
      delete resolving[classpath];
    });
    await resolving[classpath];
  }
  return fs.readFileSync(classpath, 'utf8').trim();
}
async function stop(proc) {
  if (proc?.exitCode == null && proc?.signalCode == null && proc?.pid) {
    const closed = once(proc, 'close');
    proc.kill();
    const force = setTimeout(() => proc.kill('SIGKILL'), 3000);
    await closed;
    clearTimeout(force);
  }
}
export async function closePreview(id) {
  const prior = previews.get(id);
  if (!prior) return;
  previews.delete(id);
  clearTimeout(prior.timer);
  await shutdown(prior);
  fs.rmSync(prior.classes, { recursive: true, force: true });
}
process.on('exit', () => {
  for (const child of children) child.kill();
});

const isPostgres = (files) => Object.hasOwn(files, 'src/ui/main.jsx');
async function shutdown(app) {
  if (!app) return;
  try {
    await app.browser?.close();
  } finally {
    await stop(app.proc);
    await app.db?.close();
  }
}
async function start(files, work, fixture = false) {
  const pg = isPostgres(files);
  const cp = await dependencies(pg);
  const folder = pg ? ensureDir(path.join(work, 'app')) : work;
  const db = pg ? await database(path.join(work, 'postgres')) : null;
  try {
    const app = await launch(files, folder, fixture, cp, db);
    return { ...app, db };
  } catch (err) {
    await db?.close();
    throw err;
  }
}

async function launch(files, work, fixture, cp, db) {
  const java = fs.realpathSync(path.join(javaHome(), 'bin/java'));
  const classes = fs.mkdtempSync(path.join(work, 'classes-'));
  const sources = [];
  const env = { HOME: work, LANG: 'en_US.UTF-8', PATH: '/usr/bin:/bin', TMPDIR: work };
  if (fixture) env.LAB_TEST_TOKEN = randomUUID();
  for (const [name, source] of Object.entries(files)) {
    if (!name.startsWith('src/main/')) continue;
    if (name.includes('..') || !/^src\/main\/(java|resources)\/[\w./-]+$/.test(name))
      throw Error('Invalid source path');
    const sourceFile = name.startsWith('src/main/java/');
    const file = sourceFile ? path.join(work, name) : path.join(classes, name.slice('src/main/resources/'.length));
    ensureDir(path.dirname(file));
    fs.writeFileSync(file, source);
    if (sourceFile) sources.push(file);
  }
  if (db) {
    try {
      await bundle(files, classes);
    } catch (err) {
      throw Error('React build failed: ' + err.message);
    }
    env.SPRING_DATASOURCE_USERNAME = 'practice';
    env.SPRING_DATASOURCE_PASSWORD = db.password;
  }
  try {
    await command(
      path.join(javaHome(), 'bin/javac'),
      [
        '-proc:none',
        '-parameters',
        '--release',
        '17',
        '-encoding',
        'UTF-8',
        '-cp',
        cp,
        '-d',
        classes,
        path.join(runtime, db ? 'pg' : '', 'Workbench.java'),
        ...sources,
      ],
      { cwd: work, env, timeout: 30000 },
    );
  } catch (err) {
    throw Error(
      'Java compilation failed\n' + (err.stderr || err.message).replaceAll(work + '/', '').slice(0, 3200),
    );
  }
  const args = [
    '-Xmx192m',
    '-XX:ActiveProcessorCount=2',
    '-XX:-UsePerfData',
    '-Djava.io.tmpdir=' + work,
    '-Duser.home=' + work,
    '-cp',
    classes + path.delimiter + cp,
    'lab.Application',
    '--server.address=127.0.0.1',
    '--server.port=0',
    db
      ? '--spring.datasource.url=jdbc:postgresql://127.0.0.1:' + db.port + '/postgres?sslmode=disable'
      : '--spring.datasource.url=jdbc:h2:' +
        (fixture ? 'mem:checks;DB_CLOSE_DELAY=-1' : 'file:./store;DB_CLOSE_ON_EXIT=FALSE'),
    '--logging.level.root=WARN',
    '--logging.level.org.springframework.web.servlet.DispatcherServlet=DEBUG',
  ];
  let executable = java;
  if (process.platform === 'darwin') {
    executable = '/usr/bin/sandbox-exec';
    let policy = path.join(runtime, 'runtime.sb');
    if (db) {
      const rules =
        fs.readFileSync(policy, 'utf8') + '\n(allow network-outbound (remote tcp "localhost:' + db.port + '"))\n';
      policy = path.join(work, 'practice.sb');
      fs.writeFileSync(policy, rules);
    }
    args.unshift(
      '-D',
      'WORK=' + fs.realpathSync(work),
      '-D',
      'JAVA=' + java,
      '-D',
      'JDK=' + fs.realpathSync(javaHome()),
      '-D',
      'JARS=' + path.join(os.homedir(), '.m2/repository'),
      '-f',
      policy,
      java,
    );
  } else if (process.env.LAB_TRUST_LOCAL_JAVA !== '1') {
    throw Error('The local Java runner requires macOS or explicit LAB_TRUST_LOCAL_JAVA=1 for trusted local code.');
  }
  const proc = spawn(executable, args, { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(proc);
  let logs = '';
  proc.once('close', () => children.delete(proc));
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(Error('Spring startup timed out. ' + logs.slice(-1500)));
    }, 30000);
    const fail = (err) => {
      clearTimeout(timeout);
      reject(err);
    };
    proc.once('error', fail);
    proc.once('close', (code, signal) =>
      fail(Error('Spring startup failed. ' + code + ' ' + signal + ' ' + logs.slice(-2400))),
    );
    function append(chunk) {
      logs = (logs + chunk).slice(-16000);
      const match = logs.match(/LAB_BOUND=(\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(Number(match[1]));
      }
    }
    proc.stdout.on('data', append);
    proc.stderr.on('data', append);
  });
  return { url: 'http://127.0.0.1:' + port, proc, classes, token: env.LAB_TEST_TOKEN, logs: () => logs };
}

export async function preview(s, action) {
  let app = previews.get(s.id);
  if (action === 'stop') {
    await closePreview(s.id);
    return { stopped: true };
  }
  if (
    action === 'preview' ||
    action === 'reset' ||
    !app ||
    app.proc.exitCode !== null ||
    app.proc.signalCode !== null
  ) {
    await closePreview(s.id);
    const work = ensureDir(path.join(paths.sessions, '_spring', s.id));
    if (action === 'reset' && isPostgres(s.files) && fs.existsSync(path.join(work, 'postgres'))) {
      fs.renameSync(path.join(work, 'postgres'), path.join(work, 'backup-' + Date.now()));
    }
    if (action === 'reset' && fs.existsSync(path.join(work, 'store.mv.db'))) {
      fs.renameSync(path.join(work, 'store.mv.db'), path.join(work, 'backup-' + Date.now() + '.mv.db'));
    }
    app = await start(s.files, work);
    app.version = JSON.stringify(s.files);
    previews.set(s.id, app);
  }
  clearTimeout(app.timer);
  app.timer = setTimeout(() => closePreview(s.id), 30 * 60000).unref();
  const result = await fetch(app.url + '/_lab/tables', { signal: AbortSignal.timeout(5000) });
  if (!result.ok) throw Error('Could not load the database inspector');
  return {
    url: app.url,
    stale: app.version !== JSON.stringify(s.files),
    tables: await result.json(),
    logs: app.logs(),
  };
}

function matches(actual, expected) {
  if (Array.isArray(expected))
    return (
      Array.isArray(actual) && actual.length === expected.length && expected.every((v, i) => matches(actual[i], v))
    );
  if (expected && typeof expected === 'object')
    return (
      !!actual &&
      typeof actual === 'object' &&
      !Array.isArray(actual) &&
      Object.keys(expected).length > 0 &&
      Object.entries(expected).every(([k, v]) => Object.hasOwn(actual, k) && matches(actual[k], v))
    );
  return isDeepStrictEqual(actual, expected);
}
async function scenario(app, files, input) {
  if (input?.view) {
    if (app.db) throw Error('Use ui and read to test a React view.');
    const src = files['src/main/resources/static/display.js'];
    return execute({ 'src/index.js': src + '\nmodule.exports=display;' }, input.view);
  }
  if (input?.ui && !app.db) throw Error('Browser steps require a React mock.');
  const requests = input?.requests ?? [];
  if (!Array.isArray(requests) || requests.length > 12 || (!input?.ui && !requests.length))
    throw Error('Provide 1–12 requests or a frontend test.');
  const seed = await fetch(app.url + '/_lab/fixture', {
    method: 'POST',
    headers: { 'X-Lab-Fixture': app.token },
    signal: AbortSignal.timeout(4000),
  });
  if (!seed.ok) throw Error('Could not reset the test fixtures.');
  const results = [];
  const view = input.ui && app.db ? await uiScenario(app, input) : null;
  for (const req of requests) {
    if (typeof req?.path !== 'string' || !/^\/api\/[\w/-]+$/.test(req.path))
      throw Error('Use a relative /api/ endpoint.');
    const res = await fetch(app.url + req.path, {
      method: req.body === undefined ? 'GET' : 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(3500),
    });
    const raw = await res.text();
    if (raw.length > 50000) throw Error('Response exceeds 50 KB');
    results.push({ status: res.status, body: raw ? JSON.parse(raw) : null });
  }
  return view ? { view, responses: results } : results;
}
export async function springRun(files, cases) {
  if (!cases.length) return [];
  const work = fs.mkdtempSync(path.join(ensureDir(path.join(paths.cache, 'spring')), 'check-'));
  let app;
  try {
    app = await start(files, work, true);
    const rows = [];
    for (const test of cases) {
      try {
        const actual = await scenario(app, files, test.input);
        rows.push({ ...test, actual, pass: matches(actual, test.expected) });
      } catch (err) {
        rows.push({ ...test, error: err.message, pass: false });
      }
    }
    return rows;
  } catch (err) {
    if (
      !err.message.startsWith('React build failed') &&
      !err.message.startsWith('Java compilation failed') &&
      !err.message.startsWith('Spring startup failed')
    )
      throw err;
    return cases.map((t) => ({ ...t, error: err.message, pass: false }));
  } finally {
    await shutdown(app);
    fs.rmSync(work, { recursive: true, force: true });
  }
}
