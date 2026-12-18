import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { paths, copyDir } from '../src/core/paths.js';
import { createSession, workspaceDir, writeWorkspaceFile } from '../src/core/store.js';
import { runTests, score } from '../src/interview/engine.js';

test('scoring checks current code, reusing only unchanged full submissions', async t => {
  const original = { ...paths };
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-score-'));
  paths.sessions = temp;
  const provider = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = 'mock';
  t.after(() => {
    Object.assign(paths, original);
    if (provider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = provider;
    fs.rmSync(temp, { recursive: true, force: true });
  });
  const { id } = createSession({ taskId: 'lru-cache', language: 'js' });
  copyDir(path.join(paths.tasks, 'dsa/lru-cache/solution/js'), workspaceDir(id));
  const sample = await runTests(id, { mode: 'submit', visibleOnly: true });
  assert.equal(sample.mode, 'run');
  assert.equal(sample.session.accepted, undefined);
  const full = await score(id);
  assert.ok(full.scorecard.tests.total > sample.summary.total);
  assert.equal(full.session.lastVerdict, 'Accepted');
  assert.equal((await score(id)).session.submissions.length, 1);
  writeWorkspaceFile(id, 'lruCache.mjs', 'throw new Error("unfinished edit");');
  const revised = await score(id);
  assert.equal(revised.session.submissions.length, 2);
  assert.notEqual(revised.session.lastVerdict, 'Accepted');
  assert.equal(revised.scorecard.tests.pass, 0);
});
