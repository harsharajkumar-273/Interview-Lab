#!/usr/bin/env node
/**
 * MAANG Interview Lab - CLI.
 *
 *   lab list                       tasks available, grouped by round
 *   lab task <id>                  print a task brief
 *   lab start <id> [--lang x]      open a session and start the interview
 *   lab chat <session> [msg...]    talk to the interviewer (omit msg for REPL)
 *   lab hint <session>             take the next hint (costs score)
 *   lab test <session> [--visible] run the hidden suite
 *   lab score <session>            rubric scorecard + report.md
 *   lab report <session>           print the saved report
 *   lab sessions                   your practice history
 *   lab serve [--port 7373]        web UI
 *   lab doctor                     environment + provider diagnostics
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadEnvFile, config, activeProvider, modelFor, PROVIDERS } from './core/config.js';
import { llmStatus, ledger } from './llm/index.js';
import { allTasks, getTask, publicTask, specMarkdown, taskCounts, cases, validateTask } from './core/catalog.js';
import { detectToolchains, LANGUAGE_KEYS, resolveLanguage } from './core/runner.js';
import { createSession, getSession, listSessions, workspaceFiles, reportPath, sessionDir } from './core/store.js';
import * as engine from './interview/engine.js';
import { paths } from './core/paths.js';
import { githubStatus } from './github/client.js';
import { listProjects } from './core/projects.js';

loadEnvFile();

const color = {
  dim: (t) => `\u001b[2m${t}\u001b[0m`,
  bold: (t) => `\u001b[1m${t}\u001b[0m`,
  green: (t) => `\u001b[32m${t}\u001b[0m`,
  red: (t) => `\u001b[31m${t}\u001b[0m`,
  yellow: (t) => `\u001b[33m${t}\u001b[0m`,
  cyan: (t) => `\u001b[36m${t}\u001b[0m`,
  magenta: (t) => `\u001b[35m${t}\u001b[0m`,
};

const argv = process.argv.slice(2);
const command = argv[0];
const rest = argv.slice(1);
const hasFlag = (name) => rest.includes(`--${name}`);
const flagValue = (name, fallback = null) => {
  const index = rest.indexOf(`--${name}`);
  return index === -1 ? fallback : rest[index + 1];
};
const positional = rest.filter((arg, i) => !arg.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')));

function width() {
  return Math.min(100, Math.max(70, stdout.columns || 90));
}

function wrap(text, indent = '') {
  const max = width() - indent.length;
  const out = [];
  for (const paragraph of String(text).split(/\n/)) {
    if (!paragraph.trim()) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if ((line + ' ' + word).trim().length > max) {
        out.push(indent + line.trim());
        line = word;
      } else {
        line += ` ${word}`;
      }
    }
    if (line.trim()) out.push(indent + line.trim());
  }
  return out.join('\n');
}

function rule(label = '') {
  const line = '─'.repeat(width());
  return label ? `${color.dim(line.slice(0, 2))} ${color.bold(label)} ${color.dim(line.slice(label.length + 4))}` : color.dim(line);
}

function say(text) {
  process.stdout.write(`${text}\n`);
}

function fail(message) {
  say(color.red(`error: ${message}`));
  process.exitCode = 1;
}

// ------------------------------------------------------------------ commands
function cmdList() {
  const roundFilter = flagValue('round');
  const tasks = allTasks().filter((t) => !roundFilter || t.round === roundFilter);
  const counts = taskCounts();

  say('');
  say(color.bold('  MAANG Interview Lab'));
  say(
    color.dim(
      `  ${tasks.length} rounds ready · project ${counts.project} · dsa ${counts.dsa} · design ${counts.design} · behavioral ${counts.behavioral} · debug ${counts.debug}`,
    ),
  );
  say('');

  let currentRound = null;
  for (const task of tasks) {
    if (task.round !== currentRound) {
      currentRound = task.round;
      say(`  ${color.cyan(currentRound.toUpperCase())}`);
    }
    const counts2 = (() => {
      if (task.round === 'project' || task.round === 'dsa' || task.round === 'debug') {
        try {
          const total = (cases(task).cases || []).length;
          return `${total} cases`;
        } catch {
          return 'unverified';
        }
      }
      return 'discussion round';
    })();
    const langs = (task.languages || []).join('/') || '—';
    say(`    ${task.id.padEnd(26)} ${color.dim(counts2.padEnd(15))} ${color.dim(langs)}`);
    say(`    ${color.dim(' '.repeat(26))} ${wrap(task.title || '', '').split('\n')[0]}`);
  }
  say('');
  say(color.dim('  lab start <id> --lang python     open a session'));
  say(color.dim('  lab serve                        web UI (editor + live interviewer)'));
  say('');
}

function cmdTask(args = []) {
  const id = args[0];
  const task = getTask(id);
  if (!task) return fail(`unknown task "${id}" - run lab list`);
  const problems = validateTask(task);
  say('');
  say(rule(task.title));
  say(color.dim(`  ${task.id} · ${task.round} · ${task.difficulty} · ${task.timeBudgetMin} min · ${(task.languages || []).join(', ')}`));
  say('');
  say(wrap(task.brief || '', '  '));
  say('');
  if (problems.length) say(color.yellow(`  manifest problems: ${problems.join('; ')}`));
  say(rule('spec.md'));
  say(wrap(specMarkdown(task), '  '));
  say('');
}

async function cmdStart(args = []) {
  const id = args[0];
  if (!id) return fail('usage: lab start <task-id> [--lang python]  (see lab list)');
  const task = getTask(id);
  if (!task) return fail(`unknown task "${id}" - run lab list`);
  const lang = flagValue('lang');
  const session = createSession({ taskId: task.id, language: lang });
  const { opening } = await engine.startInterview(session.id);

  say('');
  say(rule(`${task.title} · ${session.language} · ${task.timeBudgetMin} min`));
  say('');
  say(color.magenta('  INTERVIEWER'));
  say(wrap(opening, '  '));
  say('');
  say(rule('session'));
  say(color.dim(`  id      ${session.id}`));
  say(color.dim(`  files   ${workspaceFiles(session.id).join(', ')}`));
  say(color.dim(`  edit    ${path.join(sessionDir(session.id), 'workspace')}`));
  say('');
  say(color.dim('  lab chat <session>        talk to the interviewer'));
  say(color.dim('  lab test <session>        run the hidden suite'));
  say(color.dim('  lab hint <session>        take a hint (costs score)'));
  say('');
}

function resolveSession(idOrLatest) {
  if (idOrLatest) {
    try {
      return getSession(idOrLatest);
    } catch {
      const sessions = listSessions();
      const match = sessions.find((s) => s.id.startsWith(idOrLatest));
      if (match) return getSession(match.id);
      throw new Error(`no session "${idOrLatest}" - lab sessions`);
    }
  }
  const [latest] = listSessions();
  if (!latest) throw new Error('no sessions yet - lab start <task>');
  return getSession(latest.id);
}

async function cmdChat() {
  const sessionId = positional[0];
  const session = resolveSession(sessionId);
  const message = positional.slice(1).join(' ').trim();

  if (message) {
    const result = await engine.say(session.id, message);
    renderReply(result);
    return;
  }

  // Interactive REPL
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const current = getSession(session.id);
  say('');
  say(rule(`${current.title} · ${current.language} · phase: ${engine.phaseSpec(current.round, current.phase).label}`));
  say(color.dim('  talk to the interviewer. /test /hint /score /report /phase /quit'));
  say('');
  try {
    while (true) {
      const answer = await rl.question(color.cyan('you › '));
      const text = answer.trim();
      if (!text) continue;
      if (text === '/quit' || text === '/exit') break;
      if (text === '/hint') {
        const result = await engine.hint(current.id);
        renderHint(result);
        continue;
      }
      if (text === '/test') {
        await renderTests(current.id, { visibleOnly: false });
        continue;
      }
      if (text === '/score') {
        await renderScore(current.id);
        continue;
      }
      if (text === '/report') {
        renderReport(current.id);
        continue;
      }
      if (text === '/phase') {
        const live = getSession(current.id);
        say(color.dim(`  phase: ${live.phase} · hints ${live.hintsUsed} · turns ${live.turns}`));
        continue;
      }
      const result = await engine.say(current.id, text);
      renderReply(result);
    }
  } finally {
    rl.close();
  }
  say('');
  say(color.dim('  next: lab score ' + current.id));
  say('');
}

function renderReply(result) {
  say('');
  say(color.magenta(`  INTERVIEWER ${color.dim(`(${result.phaseLabel})`)}`));
  say(wrap(result.reply, '  '));
  say('');
}

function renderHint(result) {
  say('');
  say(color.yellow(`  HINT ${result.level}/${result.max} ${color.dim(`(-${result.penalty} on the score)`)}`));
  say(wrap(result.hint, '  '));
  say('');
}

async function renderTests(sessionId, { visibleOnly = false, mode = 'run' } = {}) {
  const run = await engine.runTests(sessionId, { mode, visibleOnly });
  say('');
  const verdict = run.verdict || '';
  const verdictColour = verdict === 'Accepted' ? color.green : color.red;
  say(rule(`${verdict ? verdictColour(verdict) + ' · ' : ''}${run.language} · ${mode === 'submit' ? 'submit' : 'run'}`));
  if (run.build) {
    say(color.red(`  ${run.build.stage} failed`));
    say(wrap(String(run.build.message || ''), '  '));
    say('');
    return;
  }
  for (const result of run.results) {
    const icon = { pass: color.green('PASS'), fail: color.red('FAIL'), error: color.red('ERROR'), timeout: color.yellow('TIME'), skipped: color.dim('SKIP') }[result.status] || result.status;
    const lock = result.visible ? '  ' : color.dim('🔒');
    say(`  ${icon} ${lock} ${result.id.padEnd(34)} ${color.dim(String(result.message || '').slice(0, 60))}`);
    if (result.status !== 'pass' && (result.visible || hasFlag('verbose'))) {
      if (result.input) say(color.dim(wrap(`input:    ${JSON.stringify(result.input)}`, '        ')));
      if (result.expected !== null && result.expected !== undefined) {
        say(color.dim(wrap(`expected: ${JSON.stringify(result.expected)}`, '        ')));
      }
      if (result.actual !== undefined) say(color.dim(wrap(`actual:   ${JSON.stringify(result.actual)}`, '        ')));
    }
    if (hasFlag('verbose') && result.console?.length) {
      for (const line of result.console.slice(0, 5)) say(color.dim(`        | ${line}`));
    }
  }
  const s = run.summary;
  const extra = [run.verdict ? `verdict ${run.verdict}` : null, run.durationMs ? `${(run.durationMs / 1000).toFixed(2)}s` : null, run.memoryKb ? `${Math.round(run.memoryKb / 1024)} MB peak` : null]
    .filter(Boolean)
    .join(' · ');
  say('');
  say(
    `  ${s.pass}/${s.total} passed · weighted ${s.weightedScore.toFixed(2)} · ${s.fail} failed · ${s.error} errors · ${s.timeout} timeouts`,
  );
  if (extra) say(color.dim(`  ${extra}`));
  say('');
}

async function cmdTest() {
  const session = resolveSession(positional[0]);
  // LeetCode semantics: `test` runs the visible cases, `submit` runs everything.
  await renderTests(session.id, { mode: 'run', visibleOnly: !hasFlag('all') });
}

async function cmdSubmit() {
  const session = resolveSession(positional[0]);
  await renderTests(session.id, { mode: 'submit' });
}

async function cmdHint() {
  const session = resolveSession(positional[0]);
  const result = await engine.hint(session.id);
  renderHint(result);
}

async function renderScore(sessionId) {
  const { scorecard } = await engine.score(sessionId);
  const summaryLine =
    scorecard.unscored || scorecard.overall === null
      ? scorecard.verdict
      : `${scorecard.verdict} · ${scorecard.overall.toFixed(2)}/5`;
  say('');
  say(rule(summaryLine));
  for (const dim of scorecard.dimensions) {
    if (dim.score === null || dim.score === undefined) {
      say(`  ${dim.label.padEnd(36)} ${color.dim('not scored')}`);
      continue;
    }
    const filled = Math.round(dim.score);
    const bar = `${'█'.repeat(filled)}${'░'.repeat(5 - filled)}`;
    say(`  ${dim.label.padEnd(36)} ${bar} ${dim.score.toFixed(1)}`);
    if (dim.evidence) say(color.dim(wrap(dim.evidence, '      ')));
  }
  say('');
  if (scorecard.summary) say(wrap(scorecard.summary, '  '));
  say('');
  if (scorecard.nextSteps?.length) {
    say(color.bold('  Next 7 days'));
    for (const step of scorecard.nextSteps) say(`    • ${step}`);
    say('');
  }
  if (scorecard.offline) say(color.yellow(`  scored offline: ${scorecard.error || 'no API key configured'}`));
  say('');
}

async function cmdScore() {
  const session = resolveSession(positional[0]);
  await renderScore(session.id);
  const session2 = getSession(session.id);
  say(color.dim(`  report: ${reportPath(session2.id)}`));
  say('');
}

function cmdReport() {
  const session = resolveSession(positional[0]);
  const file = reportPath(session.id);
  if (!fs.existsSync(file)) {
    say('');
    say(color.yellow('  no report yet - run: lab score ' + session.id));
    say('');
    return;
  }
  say('');
  process.stdout.write(fs.readFileSync(file, 'utf8'));
}

function cmdSessions() {
  const sessions = listSessions();
  say('');
  if (!sessions.length) {
    say(color.dim('  no sessions yet - lab start <task>'));
    say('');
    return;
  }
  for (const session of sessions.slice(0, 20)) {
    const tests = session.tests ? `${session.tests.pass}/${session.tests.total}` : '—';
    const scored = session.hasReport ? color.green('scored') : color.dim(session.phase);
    say(
      `  ${session.id.padEnd(42)} ${color.dim(tests.padEnd(8))} ${scored} ${color.dim(session.updatedAt.slice(0, 16).replace('T', ' '))}`,
    );
  }
  say('');
}

async function cmdDoctor() {
  const status = llmStatus();
  const toolchains = detectToolchains();
  const cfg = config();
  say('');
  say(rule('environment'));
  say(`  node        ${process.version}`);
  say(`  repo        ${color.dim(paths.root)}`);
  say('');
  say(rule('languages'));
  for (const lang of LANGUAGE_KEYS) {
    const info = toolchains[lang];
    say(`  ${lang.padEnd(8)} ${info.available ? color.green(info.version || 'ok') : color.red('MISSING - ' + (info.error || ''))}`);
  }
  say('');
  say(rule('model provider'));
  say(`  requested   ${cfg.llm.provider} ${color.dim('(LLM_PROVIDER)')}`);
  say(`  active      ${status.live ? color.green(status.provider) : color.yellow(status.provider + ' (offline fallback)')}`);
  if (!status.live) say(color.yellow(`  reason      ${status.reason}`));
  if (status.live) {
    say(`  fast model  ${status.fastModel}`);
    say(`  strong      ${status.strongModel}`);
    say(color.dim(`  fast chain  ${(status.fastChain || []).join(' → ')}`));
    say(color.dim(`  strong chain ${(status.strongChain || []).join(' → ')}`));
    say(color.dim('  retired or throttled models fall through automatically; probe with: lab doctor --probe'));
  }
  const keyInfo = Object.entries(PROVIDERS)
    .filter(([name]) => name !== 'mock')
    .map(([name, spec]) => `${name}: ${spec.keyVars.some((v) => process.env[v]) ? color.green('key set') : color.dim('no key')}`);
  say(`  keys        ${keyInfo.join(' · ')}`);
  const gh = githubStatus();
  say(
    `  github      ${
      gh.authenticated
        ? color.green('token set') + (gh.user ? color.dim(` · ${gh.user}`) : '')
        : gh.user
          ? color.yellow(`public only · ${gh.user}`)
          : color.dim('not connected - set GITHUB_TOKEN to import your projects')
    }`,
  );
  if (gh.configured) say(color.dim(`  imports     ${listProjects().length} project(s) in imports/ · new: ＋ Import from GitHub in the web UI`));
  say('');
  say(rule('content'));
  const counts = taskCounts();
  say(`  rounds      ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  const broken = allTasks().filter((t) => validateTask(t).length);
  say(`  manifests   ${broken.length ? color.red(`${broken.length} with problems`) : color.green('all valid')}`);
  say('');
  if (!status.live) {
    say(color.yellow('  Add a key to .env (copy .env.example) to get real interviewer turns and scoring.'));
    say(color.dim('  Everything else - tasks, tests, harness, reports - works without one.'));
    say('');
  }
  if (hasFlag('probe') && status.live) {
    const { probe } = await import('./llm/index.js');
    say(rule('live probe'));
    const result = await probe();
    if (result.ok) say(`  ${color.green('ok')} ${result.model || 'model'} responded in ${result.ms}ms`);
    else say(`  ${color.red('failed')} ${result.error || 'no response'}`);
    say('');
  }
}

async function cmdServe() {
  const port = Number(flagValue('port') || process.env.LAB_PORT || config().server?.port || 7373);
  const { startServer } = await import('./server.js');
  await startServer({ port, open: !hasFlag('no-open') });
}

function usage() {
  say('');
  say(color.bold('  MAANG Interview Lab'));
  say('');
  say('  lab list [--round project]           tasks by round');
  say('  lab task <id>                        print a brief');
  say('  lab start <id> [--lang python]       open a session');
  say('  lab chat <session> [message]         interviewer (no message = REPL)');
  say('  lab hint <session>                   next hint (costs score)');
  say('  lab test <session> [--all]           run the visible cases');
  say('  lab submit <session>                 submit against the full suite');
  say('  lab score <session>                  rubric scorecard');
  say('  lab report <session>                 saved markdown report');
  say('  lab sessions                         history');
  say('  lab serve [--port 7373]              web UI');
  say('  lab doctor                           diagnostics');
  say('');
}

const commands = {
  list: cmdList,
  ls: cmdList,
  task: cmdTask,
  start: cmdStart,
  chat: cmdChat,
  talk: cmdChat,
  hint: cmdHint,
  test: cmdTest,
  run: cmdTest,
  submit: cmdSubmit,
  score: cmdScore,
  report: cmdReport,
  sessions: cmdSessions,
  ps: cmdSessions,
  serve: cmdServe,
  ui: cmdServe,
  doctor: cmdDoctor,
  help: usage,
};

async function main() {
  if (!command || command === '--help' || command === '-h') return usage();
  const handler = commands[command];
  if (!handler) {
    usage();
    return fail(`unknown command "${command}"`);
  }
  try {
    await handler(positional);
  } catch (err) {
    fail(err.message);
    if (process.env.DEBUG) say(err.stack);
  }
}

main();
