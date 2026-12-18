#!/usr/bin/env node
/**
 * Task suite self-test.
 *
 * For every task in tasks/:
 *   - validate the manifest and starter layout
 *   - run the author's reference solution for each supported language and
 *     require a 100% pass rate (a task whose reference fails is a broken task)
 *   - compile/load the starter scaffold and require it to run without a build
 *     error (starters should fail cases, not fail to build)
 *
 * Usage:
 *   node scripts/selftest.js                      # everything
 *   node scripts/selftest.js --langs python,js    # subset of languages
 *   node scripts/selftest.js --task lru-cache     # one task
 *   node scripts/selftest.js --rounds design      # one round
 *   node scripts/selftest.js --no-starters        # skip starter compile checks
 */
import fs from 'node:fs';
import { allTasks, validateTask, hasReference, cases } from '../src/core/catalog.js';
import { runCases, materialize, detectToolchains, resolveLanguage, LANGUAGE_KEYS } from '../src/core/runner.js';
import { loadEnvFile } from '../src/core/config.js';
import { paths } from '../src/core/paths.js';

loadEnvFile();

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name, fallback = null) => {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? fallback : argv[index + 1];
};

const requestedLangs = (value('langs') || LANGUAGE_KEYS.join(','))
  .split(',')
  .map((lang) => lang.trim())
  .filter(Boolean)
  .map(resolveLanguage);
const taskFilter = value('task');
const roundFilter = (value('rounds') || '').split(',').map((r) => r.trim()).filter(Boolean);
const checkStarters = !flag('no-starters');
const FAILURE_STAGES = new Set(['compile', 'precheck', 'load', 'runtime']);

const toolchains = detectToolchains();
const missing = requestedLangs.filter((lang) => !toolchains[lang].available);

const green = (t) => `\u001b[32m${t}\u001b[0m`;
const red = (t) => `\u001b[31m${t}\u001b[0m`;
const dim = (t) => `\u001b[2m${t}\u001b[0m`;

console.log(`\nMAANG Interview Lab - task self-test`);
console.log(dim(`root: ${paths.root}`));
for (const lang of LANGUAGE_KEYS) {
  const info = toolchains[lang];
  console.log(`  ${lang.padEnd(7)} ${info.available ? green(info.version || 'ok') : red(info.error || 'missing')}`);
}
if (missing.length) console.log(red(`\nmissing toolchains (skipped): ${missing.join(', ')}`));

const tasks = allTasks({ fresh: true }).filter((task) => {
  if (taskFilter && !task.id.includes(taskFilter)) return false;
  if (roundFilter.length && !roundFilter.includes(task.round)) return false;
  return true;
});

let failures = 0;
let checked = 0;
const rows = [];

for (const task of tasks) {
  const problems = validateTask(task);
  if (problems.length) {
    failures += 1;
    rows.push([red('INVALID'), task.id, problems.join('; ')]);
    continue;
  }

  const spec = cases(task);
  const coded = task.round === 'project' || task.round === 'dsa' || task.round === 'debug';
  if (!coded) {
    rows.push([green('OK'), task.id, `${task.round} round - written round, no code cases`]);
    continue;
  }

  for (const rawLang of task.languages || []) {
    const lang = resolveLanguage(rawLang);
    if (!requestedLangs.includes(lang)) continue;
    if (!toolchains[lang].available) {
      rows.push([dim('SKIP'), `${task.id}/${lang}`, 'toolchain missing']);
      continue;
    }
    checked += 1;

    if (!hasReference(task, lang)) {
      failures += 1;
      rows.push([red('NO REF'), `${task.id}/${lang}`, 'solution/ missing - task cannot be verified']);
      continue;
    }

    const started = Date.now();
    const run = await runCases({
      task,
      language: lang,
      solutionDir: materialize(task, lang, { from: 'solution' }),
      caseList: spec.cases,
      tag: 'selftest',
    });
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);

    if (run.build && FAILURE_STAGES.has(run.build.stage)) {
      failures += 1;
      rows.push([red('BUILD'), `${task.id}/${lang}`, `${run.build.message || 'build failed'}`.slice(0, 220)]);
      continue;
    }
    const failed = run.results.filter((r) => r.status !== 'pass');
    if (failed.length) {
      failures += 1;
      rows.push([
        red('FAIL'),
        `${task.id}/${lang}`,
        `${failed.length}/${run.summary.total} cases failed: ${failed
          .slice(0, 2)
          .map((r) => `${r.id} (${(r.message || '').slice(0, 90)})`)
          .join(' | ')}`,
      ]);
      continue;
    }
    rows.push([green('PASS'), `${task.id}/${lang}`, `${run.summary.pass}/${run.summary.total} cases, ${elapsed}s`]);
  }

  if (checkStarters) {
    for (const rawLang of task.languages || []) {
      const lang = resolveLanguage(rawLang);
      if (!requestedLangs.includes(lang) || !toolchains[lang].available) continue;
      const probe = await runCases({
        task,
        language: lang,
        solutionDir: materialize(task, lang, { from: 'starter' }),
        caseList: (spec.cases || []).slice(0, 2),
        tag: 'starter',
      });
      if (probe.build && FAILURE_STAGES.has(probe.build.stage)) {
        failures += 1;
        rows.push([red('STARTER'), `${task.id}/${lang}`, `${probe.build.message || 'build failed'}`.slice(0, 220)]);
      } else {
        rows.push([dim('starter'), `${task.id}/${lang}`, 'compiles and runs (expected to fail cases)']);
      }
    }
  }
}

console.log('');
for (const [status, label, detail] of rows) {
  console.log(`  ${status.padEnd(18)} ${label.padEnd(38)} ${dim(detail)}`);
}
console.log('');
const taskKinds = new Set(tasks.map((t) => t.round));
console.log(
  `${tasks.length} tasks across ${taskKinds.size} rounds, ${checked} reference runs, ${failures === 0 ? green('all good') : red(`${failures} problem(s)`)}`,
);
process.exit(failures === 0 ? 0 : 1);
