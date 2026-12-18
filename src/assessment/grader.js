import { createTwoFilesPatch } from 'diff';
import { isDeepStrictEqual } from 'node:util';
import { extraTests, repaired } from './catalog.js';
import { springRun } from './spring.js';
import { run } from './runner.js';

export function changes(repo, files) {
  return Object.keys(repo.files)
    .filter((f) => files[f] !== repo.files[f])
    .map((f) => createTwoFilesPatch('a/' + f, 'b/' + f, repo.files[f], files[f], '', '', { context: 3 }))
    .join('\n');
}

export async function grade(repo, session, end) {
  const check = ['spring', 'postgres'].includes(repo.stack) ? springRun : run;
  let extra = [],
    testError;
  try {
    extra = extraTests(session.files);
  } catch (err) {
    testError = err.message;
  }
  const results = await check(session.files, [...repo.cases, ...extra]);
  const tests = results.slice(0, repo.cases.length);
  const after = results.slice(repo.cases.length);
  const dimensions = [];
  function add(label, max, passed, count, feedback) {
    dimensions.push({ label, max, points: Math.round((max * passed) / count), feedback });
  }
  for (const preserve of [false, true]) {
    const group = tests.filter((t) => t.preserve === preserve);
    const passed = group.filter((t) => t.pass).length;
    add(
      preserve ? 'Preserved behavior' : 'Bug fixes',
      preserve ? 20 : 35,
      passed,
      group.length,
      passed +
        ' of ' +
        group.length +
        (preserve ? ' previously passing checks still pass.' : ' failing checks repaired.'),
    );
  }
  const before = await check(repo.files, extra);
  const reference = await check(repaired(repo), extra);
  const verified = after.filter(
    (r, i) =>
      !before[i].pass &&
      r.pass &&
      reference[i].pass &&
      !repo.cases.some((t) => !t.hidden && isDeepStrictEqual(t.input, r.input)),
  );
  add(
    'Regression evidence',
    10,
    verified.length ? 1 : 0,
    1,
    testError ||
      (verified.length
        ? 'New failing-to-passing check verified against the reference: ' + verified[0].name
        : 'Add an original case that fails on the starter and passes on your patch and the reference.'),
  );
  const elapsed = Math.max(
    0,
    Math.round(((session.timed ? Math.min(end, session.deadline) : end) - session.started) / 1000),
  );
  const onTime = end <= session.deadline;
  add(
    'Time management',
    5,
    onTime && tests.some((t) => t.pass && !t.preserve) ? 1 : 0,
    1,
    onTime
      ? 'Time credit requires at least one working repair submitted before the deadline.'
      : 'The time budget elapsed before submission.',
  );
  const replay = session.events.filter((e) => e.type === 'run');
  return {
    tests: [...tests, ...after],
    dimensions,
    elapsed,
    diff: changes(repo, session.files),
    fixes: repo.patches,
    testError,
    runs: replay.length,
    firstRun: replay.length ? Math.round((replay[0].at - session.started) / 1000) : null,
  };
}
