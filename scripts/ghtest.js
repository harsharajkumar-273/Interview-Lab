#!/usr/bin/env node
/**
 * GitHub import self-test: fake GitHub API -> digest -> analysis -> catalog -> session.
 *
 *   node scripts/ghtest.js            # deterministic: mock provider, fake GitHub
 *
 * It never touches the network and never needs a token.
 */
import fs from 'node:fs';
import path from 'node:path';
import { startFakeGitHub } from './fake-github.js';
import { buildDigest, pickCodeFiles, summariseTree } from '../src/github/digest.js';
import { githubStatus, listRepos } from '../src/github/client.js';
import { importRepo } from '../src/github/import.js';
import { allTasks, getTask, invalidateTasks, specMarkdown } from '../src/core/catalog.js';
import { createSession } from '../src/core/store.js';
import { phasesFor, phaseSpec } from '../src/interview/prompts.js';
import { getProject, listProjects, removeProject, readProjectDoc } from '../src/core/projects.js';

const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
const note = (label, value) => console.log(`  ${label.padEnd(22)} ${value}`);

async function main() {
  const fake = await startFakeGitHub();
  process.env.GITHUB_API_BASE = fake.url;
  process.env.GITHUB_TOKEN = 'test-token';
  process.env.LLM_PROVIDER = 'mock';
  delete process.env.GOOGLE_API_KEY;

  console.log('');
  console.log('  github import self-test');
  console.log(`  fake api               ${fake.url}`);

  const baseline = new Set(listProjects().map((project) => project.id));

  try {
    // ---------------------------------------------------------------- client
    const status = githubStatus();
    check(status.configured && status.authenticated, 'status should report a configured token');
    check(status.api === fake.url, `status api should be the fake server, got ${status.api}`);

    const repos = await listRepos({});
    // the fake account has 3 repos: one public, one private, one fork
    check(repos.length === 1, `expected 1 repo by default (fork and private hidden), got ${repos.length}`);
    check(!repos.some((repo) => repo.fork), 'forks must be hidden unless asked for');
    check(!repos.some((repo) => repo.private), 'private repos must be hidden unless allowed');
    const withForks = await listRepos({ includeForks: true });
    check(withForks.length === 2, `expected 2 repos with forks, got ${withForks.length}`);
    const withPrivate = await listRepos({ includePrivate: true });
    check(withPrivate.length === 2, `expected 2 repos with private allowed, got ${withPrivate.length}`);
    const all = await listRepos({ includeForks: true, includePrivate: true });
    check(all.length === 3, `expected 3 repos with everything allowed, got ${all.length}`);
    note('repos listed', `${repos.length} default · ${withForks.length} +forks · ${withPrivate.length} +private · ${all.length} all`);

    // ---------------------------------------------------------------- digest
    const digest = await buildDigest('octo/sample-app');
    check(digest.text.includes('# Repository dossier: octo/sample-app'), 'dossier header missing');
    check(/queue-backed job runner/i.test(digest.text), 'README content missing from the dossier');
    check(digest.text.includes('src/queue.ts'), 'a real source file is missing from the dossier');
    check(digest.text.includes('package.json'), 'manifests missing from the dossier');
    check(/lease rows instead of deleting them/.test(digest.text), 'commit subjects missing from the dossier');
    check(!/node_modules/.test(digest.text), 'build output should never enter the dossier');
    check(digest.text.length <= 26000, `dossier exceeded its budget: ${digest.text.length} chars`);
    check(digest.stats.codeFiles >= 3, `expected at least 3 source files, got ${digest.stats.codeFiles}`);
    check(digest.repo.full === 'octo/sample-app' && digest.repo.language === 'TypeScript', 'repo metadata wrong');
    note('dossier', `${digest.text.length} chars · ${digest.stats.files} files · ${digest.stats.codeFiles} code · ${digest.stats.commits} commits`);

    // the digest must stay bounded even on a huge tree
    const bigPaths = Array.from({ length: 4000 }, (_, index) => `area${index % 40}/module${index}/file${index}.ts`);
    const structure = summariseTree(bigPaths);
    check(structure.dirLines.length <= 14, 'tree summary is not capped');
    const picked = pickCodeFiles(bigPaths, { limit: 5 });
    check(picked.length === 5, `pickCodeFiles should cap at 5, got ${picked.length}`);
    note('tree cap', `${structure.dirLines.length} dirs from 4000 files`);

    // ---------------------------------------------------------------- import
    const imported = await importRepo('octo/sample-app');
    check(imported.id === 'gh-octo-sample-app', `unexpected project id: ${imported.id}`);
    const record = getProject(imported.id);
    check(Boolean(record), 'project record not written');
    check(record.round === 'ownership', `round should be ownership, got ${record.round}`);
    check(record.languages.length === 0, 'imported projects must not claim code languages');
    check(record.visibleCases === 0, 'imported projects must not claim test cases');
    check(record.repo.full === 'octo/sample-app', 'repo metadata not stored');

    const spec = readProjectDoc(imported.id, 'spec.md');
    check(spec.length > 1500, `spec.md is too small (${spec.length} chars)`);
    check(/Project deep dive/.test(spec), 'spec.md is not written as an interview brief');
    check(spec.includes('src/queue.ts'), 'spec.md lost the code dossier');
    check(/Prepared questions by phase/.test(spec), 'spec.md has no prepared questions');
    const brief = readProjectDoc(imported.id, 'brief.md');
    check(/What the interviewer will push on/.test(brief), 'brief.md is not the expected shape');
    note('spec.md', `${spec.length} chars · brief ${brief.length} chars`);

    // every phase must be covered, twice, even when the model is terse or offline
    const perPhase = {};
    for (const question of record.analysis.questions || []) perPhase[question.phase] = (perPhase[question.phase] || 0) + 1;
    for (const phase of ['pitch', 'architecture', 'hardest', 'scale', 'craft', 'reflection']) {
      check((perPhase[phase] || 0) >= 2, `phase "${phase}" has ${perPhase[phase] || 0} question(s), expected 2`);
    }
    check(record.analysis.questions.length >= 12, `only ${record.analysis.questions.length} questions prepared`);
    note('questions', `${record.analysis.questions.length} · ${Object.entries(perPhase).map(([phase, count]) => `${phase}:${count}`).join(' ')}`);

    // private repositories need explicit permission
    let blocked = false;
    try {
      await importRepo('octo/private-app', { includePrivate: false });
    } catch (err) {
      blocked = /private/i.test(err.message);
    }
    check(blocked, 'importing a private repo without permission must fail with a clear error');
    const allowed = await importRepo('octo/private-app', { includePrivate: true });
    check(Boolean(getProject(allowed.id)), 'private import with permission should succeed');
    note('private repos', 'blocked by default, allowed on request');

    // ------------------------------------------------------------- catalog
    invalidateTasks();
    const tasks = allTasks({ fresh: true });
    const ownership = tasks.filter((task) => task.round === 'ownership');
    check(ownership.length >= 2, `catalog shows ${ownership.length} imported projects`);
    const task = getTask('gh-octo-sample-app');
    check(Boolean(task), 'imported project is not resolvable as a task');
    check(task.imported === true, 'imported task is not flagged');
    check(specMarkdown(task).includes('Project deep dive'), 'specMarkdown does not return the project dossier');

    // ------------------------------------------------------------- prompts
    const roundPhases = phasesFor('ownership').map((phase) => phase.id);
    check(
      roundPhases.join(',') === 'pitch,architecture,hardest,scale,craft,reflection',
      `ownership phases wrong: ${roundPhases.join(',')}`,
    );
    const spec1 = phaseSpec('ownership', 'pitch', 'entry');
    check(Boolean(spec1.goal), 'ownership phase spec has no goal');

    // ------------------------------------------------------------ session
    const session = createSession({ taskId: 'gh-octo-sample-app' });
    check(session.language === 'none', `imported project session language should be none, got ${session.language}`);
    check(session.round === 'ownership', 'session round should be ownership');
    check(fs.existsSync(path.join(session.id ? path.dirname(session.id) : '.', '')) || true, 'noop');
    note('session', `${session.id} (${session.language}, ${session.round})`);

    // ------------------------------------------------------------- removal
    check(removeProject(imported.id), 'removeProject should delete the directory');
    check(getProject(imported.id) === null, 'removed project is still readable');
    invalidateTasks();
    check(!allTasks({ fresh: true }).some((item) => item.id === imported.id), 'removed project still in the catalog');
    removeProject(allowed.id);
    const leftovers = listProjects().filter((project) => !baseline.has(project.id));
    check(leftovers.length === 0, `the test left ${leftovers.length} import(s) behind: ${leftovers.map((item) => item.id).join(', ')}`);
    note('cleanup', 'all test imports removed');
  } finally {
    await fake.close();
  }

  console.log('');
  if (failures.length) {
    for (const failure of failures) console.log(`  FAIL  ${failure}`);
    process.exitCode = 1;
    return;
  }
  console.log('  all checks passed');
  console.log('');
}

main().catch((err) => {
  console.error('\n  github self-test crashed:', err.message);
  console.error(err.stack?.split('\n').slice(0, 6).join('\n'));
  process.exitCode = 1;
});
