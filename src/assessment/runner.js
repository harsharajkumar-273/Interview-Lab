import { getQuickJS, shouldInterruptAfterDeadline } from 'quickjs-emscripten';
import { isDeepStrictEqual } from 'node:util';

// CommonJS lives entirely inside the guest. It receives only source and one input,
// never the expected output, host functions, filesystem, secrets or other cases.
function invoke(files, input) {
  const cache = new Map();
  const logs = [];
  function log(...args) {
    if (logs.length >= 30) return;
    logs.push(
      args
        .map((v) => (typeof v === 'string' ? v : JSON.stringify(v)))
        .join(' ')
        .slice(0, 500),
    );
  }
  globalThis.console = { log, warn: log, error: log, info: log, debug: log };
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    if (!Object.hasOwn(files, file)) throw Error('Missing module ' + file);
    const mod = { exports: {} };
    cache.set(file, mod);
    function local(name) {
      if (!name.startsWith('.')) throw Error('Only relative imports are supported');
      const path = file.split('/').slice(0, -1);
      for (const part of name.split('/')) {
        if (part === '..') path.pop();
        else if (part !== '.') path.push(part);
      }
      return load(path.join('/') + (name.endsWith('.js') ? '' : '.js'));
    }
    const run = new Function('module', 'exports', 'require', files[file] + '\n//# sourceURL=' + file);
    run(mod, mod.exports, local);
    return mod.exports;
  }
  return JSON.stringify({ value: load('src/index.js')(input), logs });
}

export async function execute(files, input, timeout = 250, logs = []) {
  const vm = (await getQuickJS()).newContext();
  vm.runtime.setMemoryLimit(16 * 1024 * 1024);
  vm.runtime.setMaxStackSize(384 * 1024);
  vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + timeout));
  try {
    const code = Object.fromEntries(Object.entries(files).filter(([file]) => file.endsWith('.js')));
    const result = vm.evalCode('(' + invoke + ')(' + JSON.stringify(code) + ',' + JSON.stringify(input) + ')');
    const handle = result.error || result.value;
    try {
      if (result.error)
        throw Error(
          vm.typeof(handle) === 'object'
            ? vm
                .getProp(handle, 'message')
                .consume((v) => vm.getString(v))
                .slice(0, 500)
            : 'Execution failed',
        );
      if (vm.typeof(handle) !== 'string') throw Error('Expected a JSON return value');
      const raw = vm.getString(handle);
      if (raw.length > 40000) throw Error('Result exceeds 40 KB');
      const output = JSON.parse(raw);
      if (!Object.hasOwn(output, 'value')) throw Error('Expected a JSON return value');
      logs.push(...output.logs);
      return output.value;
    } finally {
      handle.dispose();
    }
  } finally {
    vm.dispose();
  }
}

export async function run(files, cases) {
  const rows = [];
  for (const test of cases) {
    try {
      const logs = [];
      const actual = await execute(files, test.input, 250, logs);
      rows.push({ ...test, actual, logs, pass: isDeepStrictEqual(actual, test.expected) });
    } catch (err) {
      rows.push({ ...test, error: err.message, pass: false });
      if (/interrupted|out of memory/i.test(err.message)) {
        for (const rest of cases.slice(rows.length))
          rows.push({ ...rest, error: 'Stopped after resource limit', pass: false });
        break;
      }
    }
  }
  return rows;
}
