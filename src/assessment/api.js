import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { paths, ensureDir, readJson } from '../core/paths.js';
import { llmStatus } from '../llm/index.js';
import { generate } from './generate.js';
import { listProjects } from '../core/projects.js';
import { challenge, allIds, editable, extraTests } from './catalog.js';
import { execute, run } from './runner.js';
import { springRun, preview, closePreview } from './spring.js';
import { grade, changes } from './grader.js';
import { assist, review } from './coaching.js';

const root = () => ensureDir(path.join(paths.sessions, '_assessments'));
const uuid = /^[0-9a-f-]{36}$/;
function persist(s) {
  const file = path.join(root(), s.id + '.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(s));
  fs.renameSync(file + '.tmp', file);
}
function read(id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw Error('Invalid attempt ID');
  return readJson(path.join(root(), id + '.json'));
}
function history() {
  return fs
    .readdirSync(root())
    .filter((name) => name.endsWith('.json') && uuid.test(name.slice(0, -5)))
    .map((name) => {
      const { id, repo, started, report, timed, deadline } = read(name.slice(0, -5));
      return {
        id,
        repo,
        started,
        timed,
        deadline,
        complete: Boolean(report),
        passed: report?.tests.filter((t) => t.pass && !t.custom).length,
        total: report?.tests.filter((t) => !t.custom).length,
      };
    })
    .sort((a, b) => b.started - a.started);
}
function event(s, type, label, detail) {
  s.events.push({ type, label, at: Date.now(), detail });
}
const busy = new Set();
async function locked(id, work) {
  if (busy.has(id)) throw Error('Operation in progress. Try again shortly.');
  busy.add(id);
  try {
    return await work();
  } finally {
    busy.delete(id);
  }
}
async function finish(s, repo, now) {
  if (['spring', 'postgres'].includes(repo.stack)) await closePreview(s.id);
  s.report = await grade(repo, s, now);
  event(s, 'finish', now > s.deadline ? 'Time expired' : 'Submitted');
  persist(s);
}
export async function assessment(body = {}) {
  const { action, id } = body;
  if (!action)
    return {
      projects: listProjects().map((p) => ({ id: p.id, title: p.title })),
      repos: allIds().map((id) => challenge(id).info),
      history: history(),
      provider: llmStatus().provider,
    };
  if (action === 'generate') return generate(body.project);
  if (action === 'start') {
    const repo = challenge(body.repo);
    const started = Date.now();
    const session = {
      id: randomUUID(),
      started,
      deadline: started + repo.minutes * 60000,
      timed: body.timed !== false,
      repo: repo.id,
      files: repo.files,
      events: [],
      messages: [],
      notes: '',
      results: [],
      revision: 0,
    };
    event(session, 'start', 'Workspace created');
    persist(session);
    return { id: session.id };
  }
  const s = read(id);
  const repo = challenge(s.repo);
  if (!s.report && s.timed && Date.now() >= s.deadline) {
    await locked(id, () => finish(s, repo, Date.now()));
  }
  if (action === 'open')
    return { ...s, info: repo.info, base: repo.files, now: Date.now(), provider: llmStatus().provider };
  if (action === 'diff') return { diff: changes(repo, s.files) };
  if (action === 'review' && s.report && !s.report.review) {
    return locked(id, async () => {
      s.report.review = await review(s);
      persist(s);
      return s.report;
    });
  }
  if (s.report) return { complete: true };
  if (busy.has(id)) throw Error('Attempt is busy.');
  if (body.revision !== s.revision) throw Error('Another tab saved this attempt. Reload before continuing.');
  if (action === 'save') {
    const before = { files: { ...s.files } };
    const changed = [];
    for (const [name, source] of Object.entries(body.files || {})) {
      if (!Object.hasOwn(s.files, name) || !editable(name) || typeof source !== 'string' || source.length > 32000)
        throw Error('Invalid file or file over 32,000 characters');
      if (source !== s.files[name]) changed.push(name);
      s.files[name] = source;
    }
    if (typeof body.notes === 'string') s.notes = body.notes.slice(0, 5000);
    if (changed.length) {
      const last = s.events.at(-1);
      const label = changed.join(', ');
      if (last.type !== 'edit' || last.label !== label)
        event(s, 'edit', label, changes(before, s.files).slice(0, 4000));
      else last.detail = (last.detail + '\n' + changes(before, s.files)).slice(-4000);
      s.results = [];
    }
    if (body.decision) event(s, 'patch', String(body.decision).slice(0, 120));
    s.revision++;
    persist(s);
    return { revision: s.revision };
  }
  if (['spring', 'postgres'].includes(repo.stack) && ['preview', 'inspect', 'reset', 'stop'].includes(action)) {
    return locked(id, async () => {
      const result = await preview(s, action);
      event(
        s,
        'app',
        {
          preview: 'Built and started Spring Boot',
          inspect: 'Inspected SQL tables',
          reset: 'Reset preview database',
          stop: 'Stopped Spring Boot',
        }[action],
      );
      persist(s);
      return result;
    });
  }
  if (action === 'invoke') {
    if (['spring', 'postgres'].includes(repo.stack)) {
      return locked(id, async () => {
        const [result] = await springRun(s.files, [{ input: body.input }]);
        if (result.error) throw Error(result.error);
        event(s, 'invoke', 'Manual HTTP scenario', JSON.stringify(result).slice(0, 3000));
        persist(s);
        return { actual: result.actual };
      });
    }
    if (body.input === undefined || JSON.stringify(body.input).length > 24000)
      throw Error('Use a JSON input under 24 KB.');
    return locked(id, async () => {
      const logs = [];
      const actual = await execute(s.files, body.input, 250, logs);
      event(s, 'invoke', 'Manual reproduction', JSON.stringify({ input: body.input, actual }).slice(0, 4000));
      persist(s);
      return { actual, logs };
    });
  }
  if (action === 'run') {
    return locked(id, async () => {
      const tests = [...repo.cases.filter((t) => !t.hidden), ...extraTests(s.files)];
      const selected = body.index == null ? tests : [tests[body.index]];
      if (!selected.length || selected.some((t) => !t?.name)) throw Error('No such test');
      s.results = await (['spring', 'postgres'].includes(repo.stack) ? springRun : run)(s.files, selected);
      event(
        s,
        'run',
        s.results.filter((t) => t.pass).length + '/' + selected.length + ' passed',
        s.results.map((t) => (t.pass ? '✓ ' : '× ') + t.name).join('\n'),
      );
      persist(s);
      return { results: s.results };
    });
  }
  if (action === 'ask') {
    const question = String(body.question || '')
      .trim()
      .slice(0, 3000);
    if (!question || !Object.hasOwn(s.files, body.file)) throw Error('Select a file and enter a question.');
    const answer = await assist(s, question, body.file);
    const fresh = read(id);
    if (fresh.report || busy.has(id)) throw Error('Attempt changed while waiting for the assistant.');
    const turn = { question, file: body.file, ...answer };
    fresh.messages.push(turn);
    event(fresh, 'ask', question, answer.message);
    persist(fresh);
    return turn;
  }
  if (action === 'submit') {
    await locked(id, () => finish(s, repo, Date.now()));
    return { complete: true };
  }
  throw Error('Unknown assessment action');
}
