/**
 * MAANG Interview Lab - generic JavaScript/Node driver.
 * Usage: node driver.mjs <cases.json> <solution_dir>
 *
 * Loads `<solution_dir>/adapter.mjs` (must export `dispatch(op, args)`; may be
 * async). Streams one JSON object per case on stdout.
 *
 * Concurrency mode: JavaScript is single threaded, so `threads` x `iterations`
 * calls are launched as concurrent promises (interleaving at every await). If
 * your `dispatch` is synchronous, concurrency cases degenerate to sequential
 * runs - that is expected and the task brief says so.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const EPS = 1e-9;

function emit(payload) {
  process.stdout.write(JSON.stringify(payload, (k, v) => (typeof v === 'bigint' ? Number(v) : v)) + '\n');
}

function normalize(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return value.map(normalize);
  if (value instanceof Map) return Object.fromEntries([...value].map(([k, v]) => [String(k), normalize(v)]));
  if (value instanceof Set) return [...value].map(normalize);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[String(k)] = normalize(v);
    return out;
  }
  return value;
}

function deepEqual(expected, actual) {
  const a = normalize(expected);
  const b = normalize(actual);
  if (a === null || b === null) return a === b;
  if (typeof a === 'boolean' || typeof b === 'boolean') return a === b;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= Math.max(EPS, Math.abs(a) * 1e-9);
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
    return ka.every((k) => deepEqual(a[k], b[k]));
  }
  return a === b;
}

function short(value, limit = 280) {
  let text;
  try {
    text = JSON.stringify(normalize(value));
  } catch {
    text = String(value);
  }
  if (text === undefined) text = String(value);
  return text.length <= limit ? text : `${text.slice(0, limit)}...`;
}

function getPath(value, dotted) {
  if (!dotted) return value;
  let current = value;
  for (const part of String(dotted).split('.')) {
    if (current === null || current === undefined) return null;
    if (typeof current === 'object') current = current[part];
    else return null;
  }
  return current;
}

function typeMatches(expected, value) {
  if (expected === 'int') return Number.isInteger(value);
  if (expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expected === 'bool') return typeof value === 'boolean';
  if (expected === 'string') return typeof value === 'string';
  if (expected === 'array') return Array.isArray(value);
  if (expected === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  return true;
}

function shapeError(spec, actual) {
  if (actual === null || typeof actual !== 'object' || Array.isArray(actual)) {
    return `expected an object with fields ${Object.keys(spec).join(', ')} but got ${short(actual)}`;
  }
  for (const [key, rule] of Object.entries(spec)) {
    if (!(key in actual)) return `missing field "${key}" (expected shape: ${Object.keys(spec).join(', ')})`;
    const value = actual[key];
    if (rule.type && !typeMatches(rule.type, value)) return `field "${key}" should be ${rule.type} but is ${short(value)}`;
    if (typeof value === 'number') {
      if ('min' in rule && value < rule.min) return `field "${key}" = ${value} is below min ${rule.min}`;
      if ('max' in rule && value > rule.max) return `field "${key}" = ${value} is above max ${rule.max}`;
    }
    if (rule.oneOf && !rule.oneOf.some((option) => deepEqual(option, value))) {
      return `field "${key}" = ${short(value)} is not one of ${short(rule.oneOf)}`;
    }
    if ('equals' in rule && !deepEqual(rule.equals, value)) {
      return `field "${key}" = ${short(value)} is not ${short(rule.equals)}`;
    }
    if ('minLen' in rule && value && typeof value.length === 'number' && value.length < rule.minLen) {
      return `field "${key}" is shorter than ${rule.minLen}`;
    }
    if ('maxLen' in rule && value && typeof value.length === 'number' && value.length > rule.maxLen) {
      return `field "${key}" is longer than ${rule.maxLen}`;
    }
  }
  return '';
}

function captureRef(raw) {
  if (raw && typeof raw === 'object') return { name: raw.name || raw.as, path: raw.path };
  return { name: raw, path: undefined };
}

function check(testCase, actual, captures) {
  // Every assertion present on a case/step must hold; the first failure wins.
  if ('expectError' in testCase) {
    return [false, `expected an error containing ${JSON.stringify(testCase.expectError)} but the call succeeded with ${short(actual)}`];
  }
  if ('expect' in testCase && !deepEqual(testCase.expect, actual)) {
    return [false, `expected ${short(testCase.expect)} but got ${short(actual)}`];
  }
  if ('expectShape' in testCase) {
    const message = shapeError(testCase.expectShape, actual);
    if (message) return [false, message];
  }
  if ('expectApprox' in testCase) {
    const { value, tolerance = 0.01 } = testCase.expectApprox;
    if (typeof actual !== 'number') return [false, `expected a number near ${value} but got ${short(actual)}`];
    if (Math.abs(actual - value) > tolerance) return [false, `expected ${value} +/- ${tolerance} but got ${actual}`];
  }
  if ('expectSameAs' in testCase) {
    const { name, path: dotted } = captureRef(testCase.expectSameAs);
    if (!(name in captures)) return [false, `internal: no capture named "${name}"`];
    const observed = getPath(actual, dotted);
    if (!deepEqual(captures[name], observed)) {
      return [false, `expected the same value as "${name}" (${short(captures[name])}) but got ${short(observed)}`];
    }
  }
  if ('expectDifferentFrom' in testCase) {
    const { name, path: dotted } = captureRef(testCase.expectDifferentFrom);
    if (!(name in captures)) return [false, `internal: no capture named "${name}"`];
    const observed = getPath(actual, dotted);
    if (deepEqual(captures[name], observed)) {
      return [false, `expected a different value from "${name}" but got the same ${short(observed)}`];
    }
  }
  if ('expectContains' in testCase && !short(actual, 100000).includes(testCase.expectContains)) {
    return [false, `expected result to contain ${JSON.stringify(testCase.expectContains)} but got ${short(actual)}`];
  }
  if ('expectAny' in testCase) {
    if (!testCase.expectAny.some((option) => deepEqual(option, actual))) {
      return [false, `expected one of ${short(testCase.expectAny)} but got ${short(actual)}`];
    }
  }
  if ('expectTrue' in testCase && !actual) {
    return [false, `expected a truthy value but got ${short(actual)}`];
  }
  return [true, ''];
}

async function runStep(dispatch, step, captures) {
  if (!step || step.op === undefined) return { ok: true, message: '', actual: null };
  let actual;
  try {
    actual = await dispatch(step.op, step.args || {});
  } catch (err) {
    const text = `${err?.name || 'Error'}: ${err?.message || err}`;
    if (step.expectError && (step.expectError === '*' || text.includes(step.expectError))) return { ok: true, message: '', actual: text };
    return { ok: false, message: `unexpected exception -> ${text.slice(0, 400)}`, actual: null };
  }
  const [ok, message] = check(step, actual, captures);
  if (ok && step.capture) {
    const name = typeof step.capture === 'string' ? step.capture : step.capture.as;
    const dotted = typeof step.capture === 'object' ? step.capture.path : undefined;
    captures[name] = getPath(actual, dotted);
  }
  return { ok, message, actual };
}

function substitute(template, index) {
  if (typeof template === 'string') return template.replaceAll('{i}', String(index));
  if (Array.isArray(template)) return template.map((v) => substitute(v, index));
  if (template && typeof template === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(template)) out[k] = substitute(v, index);
    return out;
  }
  return template;
}

async function runAggregate(dispatch, testCase) {
  const count = Number(testCase.count || 1000);
  const samples = [];
  for (let i = 0; i < count; i += 1) {
    try {
      samples.push(await dispatch(testCase.op, substitute(testCase.args || {}, i)));
    } catch (err) {
      return { status: 'error', message: `call ${i} raised ${err?.name || 'Error'}: ${err?.message || err}` };
    }
  }
  for (const assertion of testCase.assert || []) {
    const values = samples.map((sample) => getPath(sample, assertion.path || ''));
    if ('rate' in assertion) {
      const target = Number(assertion.rate);
      const tolerance = Number(assertion.tolerance ?? 0.02);
      const observed = values.filter(Boolean).length / values.length;
      if (Math.abs(observed - target) > tolerance) {
        return { status: 'fail', message: `${assertion.path} rate over ${count} calls was ${observed.toFixed(4)}, expected ${target} +/- ${tolerance}` };
      }
    } else if ('distribution' in assertion) {
      const bins = Number(assertion.bins || 10);
      const tolerance = Number(assertion.tolerance ?? 0.05);
      const low = assertion.min ?? 0;
      const high = assertion.max ?? 100;
      if (bins < 1 || high <= low) {
        return { status: 'fail', message: 'distribution assertion needs bins >= 1 and max > min; use a rate assertion for constant values' };
      }
      const width = (high - low) / bins;
      const counts = new Array(bins).fill(0);
      for (const value of values) {
        if (typeof value !== 'number') return { status: 'fail', message: `${assertion.path} is not numeric: ${short(value)}` };
        if (value < low || value > high) return { status: 'fail', message: `${assertion.path} = ${value} outside declared range [${low}, ${high}]` };
        counts[Math.min(bins - 1, Math.floor((value - low) / width))] += 1;
      }
      const expected = values.length / bins;
      for (let i = 0; i < counts.length; i += 1) {
        if (Math.abs(counts[i] - expected) > expected * tolerance + Math.max(2, expected * 0.02)) {
          return {
            status: 'fail',
            message: `${assertion.path} distribution is skewed: bin ${i} of ${bins} [${(low + i * width).toFixed(0)}-${(low + (i + 1) * width).toFixed(0)}) held ${counts[i]} of ${values.length} samples, expected about ${expected.toFixed(0)}`,
          };
        }
      }
    } else if ('distinct' in assertion) {
      const unique = new Set(values.map((value) => short(value, 200))).size;
      if (unique < assertion.distinct) {
        return { status: 'fail', message: `${assertion.path} produced only ${unique} distinct values, expected at least ${assertion.distinct}` };
      }
    }
  }
  return { status: 'pass' };
}

async function reset(dispatch) {
  try {
    await dispatch('_reset', {});
  } catch {
    /* adapters may omit _reset */
  }
}

async function runCase(dispatch, testCase) {
  const startedAt = Date.now();
  await reset(dispatch);
  const captures = {};
  const mode = testCase.mode || 'call';
  const result = { id: testCase.id, status: 'pass', durationMs: 0 };

  if (mode === 'steps') {
    const steps = testCase.steps || [];
    for (let i = 0; i < steps.length; i += 1) {
      const outcome = await runStep(dispatch, steps[i], captures);
      if (!outcome.ok) {
        result.status = 'fail';
        result.message = `step ${i} (${steps[i].op}): ${outcome.message}`;
        result.actual = outcome.actual;
        break;
      }
    }
  } else if (mode === 'aggregate') {
    let setupOk = true;
    for (const step of testCase.setup || []) {
      const outcome = await runStep(dispatch, step, captures);
      if (!outcome.ok) {
        result.status = 'fail';
        result.message = `setup (${step.op}): ${outcome.message}`;
        setupOk = false;
        break;
      }
    }
    if (setupOk) {
      const outcome = await runAggregate(dispatch, testCase);
      if (outcome.status !== 'pass') Object.assign(result, outcome);
    }
  } else if (mode === 'concurrency') {
    for (const step of testCase.setup || []) {
      const outcome = await runStep(dispatch, step, captures);
      if (!outcome.ok) {
        result.status = 'fail';
        result.message = `setup (${step.op}): ${outcome.message}`;
        result.durationMs = Date.now() - startedAt;
        return result;
      }
    }
    const threads = Number(testCase.threads || 4);
    const iterations = Number(testCase.iterations || 10);
    const args = testCase.args || {};
    const perThread = Boolean(testCase.argsPerThread);
    const errors = [];
    const jobs = [];
    for (let t = 0; t < threads; t += 1) {
      for (let i = 0; i < iterations; i += 1) {
        jobs.push(
          (async () => {
            const jobArgs = perThread ? { ...args, thread: t } : { ...args };
            try {
              await dispatch(testCase.op, jobArgs);
            } catch (err) {
              if (errors.length < 5) errors.push(`${err?.name || 'Error'}: ${err?.message || err}`);
            }
          })(),
        );
      }
    }
    await Promise.all(jobs);
    if (errors.length) {
      result.status = 'fail';
      result.message = `exceptions under concurrency: ${errors.slice(0, 3).join(' | ')}`;
    } else {
      const then = testCase.then || [];
      for (let i = 0; i < then.length; i += 1) {
        const outcome = await runStep(dispatch, then[i], captures);
        if (!outcome.ok) {
          result.status = 'fail';
          result.message = `post-condition step ${i}: ${outcome.message}`;
          result.actual = outcome.actual;
          break;
        }
      }
    }
  } else {
    const outcome = await runStep(dispatch, testCase, captures);
    if (!outcome.ok) {
      result.status = 'fail';
      result.message = outcome.message;
      result.actual = outcome.actual;
    }
  }

  result.durationMs = Date.now() - startedAt;
  return result;
}

async function main() {
  const [casesPath, solutionDir] = process.argv.slice(2);
  if (!casesPath || !solutionDir) {
    console.error('usage: driver.mjs <cases.json> <solution_dir>');
    process.exit(2);
  }
  const spec = JSON.parse(fs.readFileSync(casesPath, 'utf8'));
  const adapterPath = path.join(path.resolve(solutionDir), 'adapter.mjs');
  if (!fs.existsSync(adapterPath)) {
    emit({ id: '_load', status: 'compile_error', message: `missing adapter.mjs in ${solutionDir}` });
    return;
  }

  let dispatch;
  try {
    const mod = await import(pathToFileURL(adapterPath).href);
    dispatch = mod.dispatch;
    if (typeof dispatch !== 'function') throw new Error('adapter.mjs must export a dispatch(op, args) function');
  } catch (err) {
    emit({ id: '_load', status: 'compile_error', message: `${err?.name || 'Error'}: ${err?.message || err}` });
    return;
  }

  for (const testCase of spec.cases || []) {
    emit({ id: testCase.id, status: 'running' });
    try {
      emit(await runCase(dispatch, testCase));
    } catch (err) {
      emit({ id: testCase.id, status: 'error', message: `driver failure: ${err?.name || 'Error'}: ${err?.message || err}` });
    }
  }
  emit({ done: true });
}

main().catch((err) => {
  emit({ id: '_load', status: 'compile_error', message: String(err?.stack || err) });
});
