import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths, ensureDir, copyDir, walkFiles } from './paths.js';
import { config } from './config.js';

export const LANGUAGES = {
  python: {
    label: 'Python',
    key: 'python',
    adapter: 'adapter.py',
    sources: ['.py'],
    version: ['python3', ['--version']],
    monogram: 'py',
  },
  js: {
    label: 'JavaScript',
    key: 'js',
    adapter: 'adapter.mjs',
    sources: ['.mjs', '.js'],
    version: ['node', ['--version']],
    monogram: 'js',
  },
  java: {
    label: 'Java',
    key: 'java',
    adapter: 'Adapter.java',
    sources: ['.java'],
    version: ['javac', ['-version']],
    monogram: 'java',
  },
  cpp: {
    label: 'C++',
    key: 'cpp',
    adapter: 'adapter.cpp',
    sources: ['.cpp', '.hpp', '.h', '.cc'],
    version: [process.env.CXX || 'clang++', ['--version']],
    monogram: 'c++',
  },
};

export const LANGUAGE_KEYS = Object.keys(LANGUAGES);

export function resolveLanguage(input) {
  const needle = String(input || '').toLowerCase();
  const aliases = {
    py: 'python',
    python3: 'python',
    js: 'js',
    javascript: 'js',
    node: 'js',
    nodejs: 'js',
    java: 'java',
    cpp: 'cpp',
    'c++': 'cpp',
    cxx: 'cpp',
    'clang++': 'cpp',
  };
  const key = aliases[needle] || needle;
  if (!LANGUAGES[key]) {
    throw new Error(`unknown language "${input}" - choose one of ${LANGUAGE_KEYS.join(', ')}`);
  }
  return key;
}

export function detectToolchains() {
  const out = {};
  for (const [key, spec] of Object.entries(LANGUAGES)) {
    const [cmd, args] = spec.version;
    const result = spawnSync(cmd, args, { encoding: 'utf8', timeout: 10000 });
    const ok = result.status === 0 && !result.error;
    out[key] = {
      available: ok,
      command: cmd,
      version: ok ? String(result.stdout || result.stderr).split('\n')[0].trim() : null,
      error: ok ? null : result.error?.message || `exit ${result.status}`,
    };
  }
  return out;
}

function hashSources(dir, extraFiles = [], salt = '') {
  const hash = crypto.createHash('sha1');
  hash.update(salt);
  for (const file of walkFiles(dir)) {
    hash.update(file);
    hash.update(fs.readFileSync(path.join(dir, file)));
  }
  for (const file of extraFiles) {
    if (!fs.existsSync(file)) continue;
    hash.update(path.basename(file));
    hash.update(fs.readFileSync(file));
  }
  return hash.digest('hex').slice(0, 12);
}

function listSources(dir, extensions) {
  return walkFiles(dir)
    .filter((f) => extensions.some((ext) => f.endsWith(ext)))
    .map((f) => path.join(dir, f));
}

function writeCasesFile(casesSpec, tag) {
  const dir = ensureDir(path.join(paths.cache, 'cases'));
  const file = path.join(dir, `${tag}-${crypto.randomBytes(4).toString('hex')}.json`);
  fs.writeFileSync(file, JSON.stringify(casesSpec, null, 2));
  return file;
}

/**
 * Run a process, streaming stdout lines to `onLine`.
 * Returns { code, stdout, stderr, timedOut, durationMs }.
 */
function runProcess(command, args, { cwd, timeoutMs, onLine, env } = {}) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...(env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let buffer = '';
    let peakRssKb = 0;

    // Peak memory is sampled from the OS rather than measured in-process, so it works
    // identically for python, node, the JVM and a native binary.
    const sampleMemory = () => {
      if (!child.pid) return;
      try {
        const probe = spawnSync('ps', ['-o', 'rss=', '-p', String(child.pid)], { encoding: 'utf8', timeout: 2000 });
        const kb = Number(String(probe.stdout || '').trim());
        if (Number.isFinite(kb) && kb > peakRssKb) peakRssKb = kb;
      } catch {
        /* memory is best effort */
      }
    };
    const firstSample = setTimeout(sampleMemory, 20);
    if (typeof firstSample.unref === 'function') firstSample.unref();
    const sampler = setInterval(sampleMemory, 100);
    if (typeof sampler.unref === 'function') sampler.unref();

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      stdout += text;
      if (!onLine) return;
      buffer += text;
      let index = buffer.indexOf('\n');
      while (index !== -1) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (line) onLine(line);
        index = buffer.indexOf('\n');
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 20000) stderr = stderr.slice(-20000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      clearTimeout(firstSample);
      clearInterval(sampler);
      resolve({ code: -1, stdout, stderr: `${stderr}\n${err.message}`, timedOut, durationMs: Date.now() - startedAt, peakRssKb });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      clearTimeout(firstSample);
      clearInterval(sampler);
      if (buffer.trim() && onLine) onLine(buffer.trim());
      resolve({ code, stdout, stderr, timedOut, durationMs: Date.now() - startedAt, peakRssKb });
    });
  });
}

/**
 * Build (if needed) and run the cases for one language.
 * @returns {Promise<{ok:boolean, language:string, results:object[], summary:object, build?:object}>}
 */
export async function runCases({ task, language, solutionDir, caseList, tag = 'run', timeoutMs }) {
  const lang = resolveLanguage(language);
  const spec = LANGUAGES[lang];
  const languageConfig = config().runner || {};
  const list = caseList && caseList.length ? caseList : (JSON.parse(fs.readFileSync(path.join(task.dir, 'cases.json'), 'utf8')).cases || []);
  const casesSpec = { version: 1, cases: list };
  const casesFile = writeCasesFile(casesSpec, `${task.id}-${lang}-${tag}`);

  const perCaseTimeout = languageConfig.caseTimeoutMs || 20000;
  const totalTimeout =
    timeoutMs ||
    Math.min(
      300000,
      Math.max(15000, list.reduce((sum, c) => sum + (c.timeoutMs || perCaseTimeout), 0) + 10000),
    );

  const adapterPath = path.join(solutionDir, spec.adapter);
  if (!fs.existsSync(adapterPath)) {
    return {
      ok: false,
      language: lang,
      results: [],
      summary: summarize([]),
      build: {
        stage: 'precheck',
        message: `Missing ${spec.adapter} in your workspace. Every task needs this file: it is the harness entry point (see the task brief).`,
      },
    };
  }

  let command;
  let args;
  let cwd = solutionDir;
  let build = null;

  if (lang === 'python') {
    command = process.env.PYTHON || 'python3';
    args = [path.join(paths.harness, 'drivers', 'python', 'driver.py'), casesFile, solutionDir];
    process.env.PYTHONDONTWRITEBYTECODE = '1';
  } else if (lang === 'js') {
    command = process.env.NODE || 'node';
    args = [path.join(paths.harness, 'drivers', 'js', 'driver.mjs'), casesFile, solutionDir];
  } else if (lang === 'java') {
    const support = path.join(paths.harness, 'drivers', 'java');
    const hash = hashSources(solutionDir, [path.join(support, 'Json.java'), path.join(support, 'Driver.java')], 'java-v1');
    const buildDir = path.join(paths.buildCache, task.id, 'java', hash);
    const classesDir = path.join(buildDir, 'classes');
    if (!fs.existsSync(path.join(classesDir, 'Driver.class'))) {
      fs.rmSync(buildDir, { recursive: true, force: true });
      ensureDir(buildDir);
      fs.copyFileSync(path.join(support, 'Json.java'), path.join(buildDir, 'Json.java'));
      fs.copyFileSync(path.join(support, 'Driver.java'), path.join(buildDir, 'Driver.java'));
      for (const file of listSources(solutionDir, ['.java'])) {
        fs.copyFileSync(file, path.join(buildDir, path.basename(file)));
      }
      const sources = fs.readdirSync(buildDir).filter((f) => f.endsWith('.java'));
      const compiled = await runProcess('javac', ['-encoding', 'UTF-8', '-d', classesDir, ...sources], {
        cwd: buildDir,
        timeoutMs: languageConfig.compileTimeoutMs || 120000,
      });
      if (compiled.code !== 0) {
        return {
          ok: false,
          language: lang,
          results: [],
          summary: summarize([]),
          build: { stage: 'compile', message: tail(compiled.stderr) || 'javac failed', output: compiled.stdout },
        };
      }
    }
    command = 'java';
    args = ['-XX:+UseSerialGC', '-Xss2m', '-cp', classesDir, 'Driver', casesFile, solutionDir];
    build = { stage: 'cached', dir: buildDir };
  } else if (lang === 'cpp') {
    const support = path.join(paths.harness, 'drivers', 'cpp');
    const hash = hashSources(
      solutionDir,
      [path.join(support, 'json.hpp'), path.join(support, 'harness_api.h'), path.join(support, 'driver.cpp')],
      'cpp-v1',
    );
    const buildDir = path.join(paths.buildCache, task.id, 'cpp', hash);
    const binary = path.join(buildDir, 'driver');
    if (!fs.existsSync(binary)) {
      fs.rmSync(buildDir, { recursive: true, force: true });
      ensureDir(buildDir);
      for (const name of ['json.hpp', 'harness_api.h', 'driver.cpp']) {
        fs.copyFileSync(path.join(support, name), path.join(buildDir, name));
      }
      const sources = listSources(solutionDir, ['.cpp', '.cc']);
      const compiler = process.env.CXX || 'clang++';
      const compiled = await runProcess(
        compiler,
        ['-std=c++20', '-O2', '-pthread', '-I', buildDir, '-o', binary, path.join(buildDir, 'driver.cpp'), ...sources],
        { cwd: buildDir, timeoutMs: languageConfig.compileTimeoutMs || 120000 },
      );
      if (compiled.code !== 0) {
        return {
          ok: false,
          language: lang,
          results: [],
          summary: summarize([]),
          build: { stage: 'compile', message: tail(compiled.stderr) || `${compiler} failed` },
        };
      }
    }
    command = binary;
    args = [casesFile, solutionDir];
    build = { stage: 'cached', dir: buildDir };
  }

  const collected = new Map();
  const consoleByCase = new Map();
  let current = null;
  let loadError = null;

  const exec = await runProcess(command, args, {
    cwd,
    timeoutMs: totalTimeout,
    onLine: (line) => {
      let payload;
      try {
        payload = JSON.parse(line);
      } catch {
        // Anything the candidate printed (or the runtime complained about) is
        // attributed to the case that was running, so the UI has a console.
        const bucket = current || '_console';
        const list = consoleByCase.get(bucket) || [];
        if (list.length < 200) list.push(line.slice(0, 2000));
        consoleByCase.set(bucket, list);
        return;
      }
      if (payload.done) return;
      if (payload.status === 'running') {
        current = payload.id;
        return;
      }
      if (payload.id === '_load' || payload.status === 'compile_error') {
        loadError = payload;
        return;
      }
      collected.set(payload.id, payload);
      current = null;
    },
  });

  if (loadError) {
    return {
      ok: false,
      language: lang,
      results: [],
      summary: summarize([]),
      build: { stage: 'load', message: loadError.message || 'could not load adapter', output: loadError.trace || '' },
    };
  }

  const results = list.map((testCase) => {
    const detail = describeCase(testCase);
    const consoleLines = consoleByCase.get(testCase.id) || [];
    const found = collected.get(testCase.id);
    if (found) {
      return {
        ...found,
        name: testCase.name || '',
        weight: testCase.weight ?? 1,
        visible: Boolean(testCase.visible),
        input: detail.input,
        expected: detail.expected,
        mode: detail.mode,
        console: consoleLines,
      };
    }
    const stuck = exec.timedOut && (!current || current === testCase.id);
    return {
      id: testCase.id,
      name: testCase.name || '',
      weight: testCase.weight ?? 1,
      visible: Boolean(testCase.visible),
      input: detail.input,
      expected: detail.expected,
      mode: detail.mode,
      console: consoleLines,
      status: stuck ? 'timeout' : 'skipped',
      message: stuck
        ? `no result within ${Math.round(totalTimeout / 1000)}s - the process was killed (likely a deadlock, infinite loop or blocking call)`
        : 'case did not report a result',
    };
  });

  if (exec.code !== 0 && results.every((r) => r.status !== 'pass')) {
    // Surface a runtime crash (segfault, JVM error, uncaught top-level throw)
    const hint = tail(exec.stderr);
    if (hint) results.push({ id: '_runtime', status: 'error', message: hint, weight: 0, name: 'runtime' });
  }

  return {
    ok: results.some((r) => r.status === 'pass') || results.every((r) => r.status === 'pass'),
    language: lang,
    results,
    summary: summarize(results),
    build,
    durationMs: exec.durationMs,
    memoryKb: exec.peakRssKb || 0,
    stderr: exec.stderr ? tail(exec.stderr) : '',
  };
}

/** Turn a case spec into the input/expectation a LeetCode-style panel displays. */
export function describeCase(testCase) {
  const mode = testCase.mode || 'call';
  let input;
  if (mode === 'steps') input = { steps: testCase.steps || [] };
  else if (mode === 'concurrency') {
    input = {
      threads: testCase.threads,
      iterations: testCase.iterations,
      op: testCase.op,
      args: testCase.args || {},
      then: testCase.then || [],
    };
  } else if (mode === 'aggregate') {
    input = { op: testCase.op, args: testCase.args || {}, count: testCase.count, setup: testCase.setup || [] };
  } else {
    input = { op: testCase.op, args: testCase.args || {} };
  }

  let expected;
  if ('expect' in testCase) expected = testCase.expect;
  else if ('expectShape' in testCase) expected = { shape: testCase.expectShape };
  else if ('expectApprox' in testCase) expected = { approx: testCase.expectApprox };
  else if ('expectError' in testCase) expected = { raises: testCase.expectError || 'any error' };
  else if ('expectSameAs' in testCase) expected = { sameAs: testCase.expectSameAs };
  else if ('expectDifferentFrom' in testCase) expected = { differentFrom: testCase.expectDifferentFrom };
  else if ('expectContains' in testCase) expected = { contains: testCase.expectContains };
  else if ('expectAny' in testCase) expected = { oneOf: testCase.expectAny };
  else if (mode === 'aggregate') expected = { properties: testCase.assert || [] };
  else expected = null;

  return { mode, input, expected };
}

export function summarize(results) {
  const relevant = results.filter((r) => r.id !== '_runtime');
  const counts = { total: relevant.length, pass: 0, fail: 0, error: 0, timeout: 0, skipped: 0 };
  let weightTotal = 0;
  let weightPassed = 0;
  for (const result of relevant) {
    const weight = result.weight ?? 1;
    weightTotal += weight;
    if (counts[result.status] !== undefined) counts[result.status] += 1;
    if (result.status === 'pass') weightPassed += weight;
  }
  return {
    ...counts,
    weightedScore: weightTotal ? Number((weightPassed / weightTotal).toFixed(3)) : 0,
    passRate: counts.total ? Number((counts.pass / counts.total).toFixed(3)) : 0,
  };
}

/** Copy a task's starter (or reference solution) into a fresh workspace dir. */
export function materialize(task, language, { from = 'starter', dest } = {}) {
  const source = from === 'solution' ? path.join(task.dir, 'solution', language) : path.join(task.dir, 'starter', language);
  if (!fs.existsSync(source)) throw new Error(`no ${from} files for ${language} in ${task.id}`);
  const target = dest || fs.mkdtempSync(path.join(os.tmpdir(), `lab-${task.id}-`));
  ensureDir(target);
  copyDir(source, target);
  return target;
}

/** Run the task's reference solution (used by scripts/selftest.js). */
export async function runReference(task, language) {
  const workspace = materialize(task, language, { from: 'solution' });
  try {
    const spec = JSON.parse(fs.readFileSync(path.join(task.dir, 'cases.json'), 'utf8'));
    return await runCases({
      task,
      language,
      solutionDir: workspace,
      caseList: spec.cases,
      tag: `ref-${language}`,
    });
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}

function tail(text, limit = 2400) {
  const value = String(text || '').trim();
  return value.length > limit ? `...${value.slice(-limit)}` : value;
}
