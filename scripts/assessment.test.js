import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { paths } from '../src/core/paths.js';
import { ids, challenge, repaired, custom, editable } from '../src/assessment/catalog.js';
import { run, execute } from '../src/assessment/runner.js';
import { assessment } from '../src/assessment/api.js';
import { validateEdits } from '../src/assessment/coaching.js';

for (const id of ids)
  test(id + ' has three independently detectable bugs and a working reference', async () => {
    const repo = challenge(id);
    const starter = await run(repo.files, repo.cases);
    assert.equal(starter.filter((t) => !t.pass && !t.hidden).length, 3);
    assert.ok(starter.every((t) => t.preserve === t.pass && !t.error));
    assert.ok((await run(repaired(repo), repo.cases)).every((t) => t.pass));
    for (const patch of repo.patches) {
      const files = repaired(
        repo,
        repo.patches.filter((p) => p !== patch),
      );
      const failed = (await run(files, repo.cases)).filter((t) => !t.pass);
      assert.ok(
        failed.some((t) => !t.hidden),
        patch.issue + ' needs a public check',
      );
      assert.ok(
        failed.some((t) => t.hidden),
        patch.issue + ' needs hidden coverage',
      );
    }
  });

test('restricted runtime and patch review', async () => {
  const file = 'src/index.js';
  const files = { [file]: 'module.exports=()=>[typeof process, typeof fetch,typeof window]' };
  assert.deepEqual(await execute(files, {}), ['undefined', 'undefined', 'undefined']);
  await assert.rejects(execute({ [file]: 'while(true){}' }, {}, 30), /interrupted/);
  await assert.rejects(execute({ [file]: "require('fs')" }, {}), /relative/);
  const edit = { file, before: '()=>', after: 'input=>' };
  assert.deepEqual(validateEdits(files, [edit]), [edit]);
  assert.deepEqual(validateEdits(files, [{ ...edit, before: 'typeof' }]), []);
  assert.deepEqual(validateEdits(files, [{ ...edit, file: 'tests/public.json' }]), []);
});

test('attempt lifecycle, deadlines, private fixtures, original regression credit and persistence', async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-repos-'));
  const previous = paths.sessions;
  paths.sessions = temp;
  t.after(() => {
    paths.sessions = previous;
    fs.rmSync(temp, { recursive: true, force: true });
  });
  const { id } = await assessment({ action: 'start', repo: 'checkout' });
  const req = (action, body = {}) => assessment({ action, id, revision: 0, ...body });
  const s = await req('open');
  assert.equal(s.report, undefined);
  assert.ok(!JSON.stringify(s).includes('Threshold across SKUs'));
  assert.equal((await req('run', { index: 1 })).results.length, 1);
  await assert.rejects(req('run', { index: 6 }));
  await assert.rejects(req('save', { files: { 'tests/public.json': '[]' } }));
  const fixed = repaired(challenge('checkout'));
  const input = { lines: [{ unitCents: 1525, quantity: 1 }], taxBps: 1250, coupon: 'SAVE10' };
  fixed[custom] = JSON.stringify([{ name: 'custom', input, expected: await execute(fixed, input) }]);
  const files = Object.fromEntries(Object.entries(fixed).filter(([k]) => editable(k)));
  await req('save', { files });
  await assert.rejects(req('save', { files }), /Another tab/);
  await req('submit', { revision: 1 });
  const { report } = await req('open');
  assert.equal(
    report.dimensions.reduce((v, d) => v + d.points, 0),
    70,
  );
  assert.ok(report.tests.every((t) => t.pass));
  assert.ok((await req('save', { files })).complete);
  const second = await assessment({ action: 'start', repo: 'orders' });
  const file = path.join(temp, '_assessments', second.id + '.json');
  const expired = JSON.parse(fs.readFileSync(file));
  expired.deadline = 0;
  fs.writeFileSync(file, JSON.stringify(expired));
  assert.ok((await assessment({ id: second.id, action: 'open' })).report);
  assert.equal((await assessment()).history.length, 2);
});

test('GitHub exercise validator accepts a valid challenge and refuses a faulty oracle', async () => {
  const { verifyGenerated } = await import('../src/assessment/generate.js');
  const repo = challenge('checkout');
  const files = Object.fromEntries(Object.entries(repo.files).filter(([k]) => k.endsWith('.js')));
  const data = {
    ...repo.info,
    files,
    contract: repo.files['README.md'],
    patches: repo.patches,
    cases: repo.cases.filter((_, i) => [0, 1, 2, 3, 4, 6, 7, 8, 11, 12].includes(i)),
  };
  const generated = await verifyGenerated(data);
  assert.equal(generated.info.hidden, 5);
  assert.ok((await run(repaired(generated), generated.cases)).every((t) => t.pass));
  data.cases[0].expected = {};
  await assert.rejects(verifyGenerated(data), /reference/);
});

test('logs remain separate from JSON and manual invocation preserves state isolation', async () => {
  const files = { 'src/index.js': "module.exports = x => { console.log('request', x); return x.id; }" };
  const [row] = await run(files, [{ input: { id: 5 }, expected: 5 }]);
  assert.equal(row.pass, true);
  assert.deepEqual(row.logs, ['request {"id":5}']);
});
