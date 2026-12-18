import fs from 'node:fs';
import path from 'node:path';
import { paths, readJson, walkFiles } from '../core/paths.js';

export const ids = [
  'checkout',
  'inventory',
  'orders',
  'tracking',
  'catalog',
  'cart',
  'notifications',
  'warehouse',
  'subscriptions',
  'marketplace',
];
export const postgresIds = ['pg-payouts', 'pg-dispatch', 'pg-capacity'];
export const springIds = ['spring-returns', 'spring-picking', 'spring-rooms'];
export const custom = 'tests/regression.json';
export const editable = (name) =>
  (name.startsWith('src/') && !name.startsWith('src/test/') && !name.endsWith('application.properties')) ||
  name === custom;

const generated = /^custom-[a-f0-9-]{36}$/;
const generatedDir = () => path.join(paths.sessions, '_challenges');
export function allIds() {
  if (!fs.existsSync(generatedDir())) return [...postgresIds, ...springIds, ...ids];
  return [
    ...postgresIds,
    ...springIds,
    ...ids,
    ...fs
      .readdirSync(generatedDir())
      .filter((n) => n.endsWith('.json'))
      .map((n) => n.slice(0, -5))
      .filter((n) => generated.test(n)),
  ];
}

export function challenge(id) {
  if (typeof id === 'string' && generated.test(id)) return readJson(path.join(generatedDir(), id + '.json'));
  if (!ids.includes(id) && !springIds.includes(id) && !postgresIds.includes(id)) throw Error('Unknown repository');
  const root = path.join(paths.root, 'assessments', id);
  const dir = path.join(root, 'starter');
  const files = Object.fromEntries(
    walkFiles(dir)
      .filter(
        (file) =>
          file !== 'src/main/resources/static/bundle.js' &&
          !file.startsWith('target/') &&
          !file.startsWith('data/'),
      )
      .map((file) => [file, fs.readFileSync(path.join(dir, file), 'utf8')]),
  );
  const config = readJson(path.join(root, 'challenge.json'));
  const { title, minutes, brief, patches, cases } = config;
  const info = {
    id,
    title,
    publicCount: cases.filter((t) => !t.hidden).length,
    stack: config.stack || 'js',
    minutes,
    brief,
    issues: patches.map((p) => p.issue),
    count: Object.keys(files).length,
    hidden: cases.filter((t) => t.hidden).length,
  };
  return { ...config, info, files };
}

export function repaired(repo, patches = repo.patches) {
  const files = { ...repo.files };
  for (const patch of patches) files[patch.file] = files[patch.file].replace(patch.before, () => patch.after);
  return files;
}

export function extraTests(files) {
  let tests;
  try {
    tests = JSON.parse(files[custom]);
  } catch {
    throw Error('Fix the JSON in ' + custom);
  }
  if (
    !Array.isArray(tests) ||
    tests.length > 12 ||
    tests.some(
      (t) =>
        !t ||
        typeof t.name !== 'string' ||
        !t.name.trim() ||
        t.name.length > 100 ||
        !Object.hasOwn(t, 'input') ||
        !Object.hasOwn(t, 'expected'),
    )
  ) {
    throw Error('Use an array of up to 12 tests with name, input and expected fields.');
  }
  return tests.map(({ name, input, expected }) => ({ name, input, expected, custom: true }));
}
