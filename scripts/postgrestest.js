import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { challenge, repaired, postgresIds } from '../src/assessment/catalog.js';
import { springRun, preview, closePreview } from '../src/assessment/spring.js';
import { paths, ensureDir } from '../src/core/paths.js';

for (const id of postgresIds) {
  const repo = challenge(id);
  const starter = await springRun(repo.files, repo.cases);
  assert.equal(starter.find((t) => t.error)?.error, undefined);
  assert.deepEqual(
    starter.map((t) => t.pass),
    repo.cases.map((t) => t.preserve),
  );
  const green = await springRun(repaired(repo), repo.cases);
  assert.ok(
    green.every((t) => t.pass),
    JSON.stringify(green.filter((t) => !t.pass)),
  );
  for (const bug of repo.patches) {
    const partial = repaired(
      repo,
      repo.patches.filter((p) => p !== bug),
    );
    const failed = (await springRun(partial, repo.cases)).filter((t) => !t.pass);
    assert.ok(failed.some((t) => t.hidden) && failed.some((t) => !t.hidden), bug.issue);
  }
  console.log(id, green.length, 'reference checks and four independent defects verified');
}

const original = paths.sessions;
paths.sessions = fs.mkdtempSync(path.join(ensureDir(paths.cache), 'preview-test-'));
const s = { id: 'test', files: repaired(challenge('pg-payouts')) };
try {
  const { url } = await preview(s, 'preview');
  const scans = await Promise.all(
    [1, 2].map(() =>
      fetch(url + '/api/settlements/north', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reference: 'batch-1' }),
      }),
    ),
  );
  assert.deepEqual(scans.map((r) => r.status).sort(), [200, 200]);
  const saved = await preview(s, 'preview');
  assert.equal(saved.tables.payout.length, 1);
  const fresh = await preview(s, 'reset');
  assert.equal(fresh.tables.payout.length, 0);
  console.log('Concurrent requests, PostgreSQL persistence and reset verified');
} finally {
  await closePreview(s.id);
  fs.rmSync(paths.sessions, { recursive: true, force: true });
  paths.sessions = original;
}
