#!/usr/bin/env node
/**
 * Headless UI smoke test.
 *
 * Boots the real `public/app.js` against the live HTTP API using a minimal DOM
 * shim, then inspects the tree it renders. This catches runtime errors that a
 * syntax check cannot: missing functions, null dereferences, bad API shapes.
 *
 *   node src/server.js &            # or: node src/cli.js serve
 *   node scripts/uismoke.js
 */
const BASE = process.env.LAB_URL || 'http://127.0.0.1:7373';

class Node {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.nodeType = 1;
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.className = '';
    this._text = '';
    this._html = '';
    this.style = { setProperty() {}, removeProperty() {} };
    this.dataset = {};
    this.classList = {
      add: (...names) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        names.forEach((n) => set.add(n));
        this.className = [...set].join(' ');
      },
      remove: (...names) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        names.forEach((n) => set.delete(n));
        this.className = [...set].join(' ');
      },
      contains: (name) => this.className.split(/\s+/).includes(name),
      toggle: (name) => this.classList.contains(name) ? this.classList.remove(name) : this.classList.add(name),
    };
  }
  setAttribute(key, value) {
    this.attrs[key] = String(value);
    if (key === 'id') registry.set(String(value), this);
  }
  getAttribute(key) { return this.attrs[key] ?? null; }
  appendChild(child) {
    if (child && child.nodeType) this.children.push(child);
    return child;
  }
  append(...nodes) { nodes.forEach((n) => this.appendChild(n)); }
  replaceChildren(...nodes) {
    this.children = [];
    nodes.forEach((n) => this.appendChild(n));
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener() {}
  dispatch(type, event = {}) { (this.listeners[type] || []).forEach((fn) => fn({ target: this, preventDefault() {}, stopPropagation() {}, ...event })); }
  querySelector(selector) { return find(this, selector); }
  querySelectorAll(selector) { return findAll(this, selector); }
  closest() { return null; }
  focus() {}
  blur() {}
  remove() {}
  get textContent() {
    if (this.children.length) return this.children.map((c) => c.textContent ?? '').join('');
    return this._text;
  }
  set textContent(value) { this._text = String(value ?? ''); this.children = []; }
  get innerHTML() { return this._html; }
  set innerHTML(value) { this._html = String(value ?? ''); }
  get value() { return this._value ?? ''; }
  set value(v) { this._value = v; }
  get hidden() { return this.attrs.hidden === ''; }
  set hidden(v) { if (v) this.setAttribute('hidden', ''); else delete this.attrs.hidden; }
}

const registry = new Map();
const document = {
  createElement: (tag) => new Node(tag),
  createTextNode: (text) => {
    const node = new Node('#text');
    node.nodeType = 3;
    node._text = String(text);
    return node;
  },
  querySelector: (selector) => find(null, selector),
  querySelectorAll: (selector) => findAll(null, selector),
  addEventListener() {},
  body: new Node('body'),
  activeElement: null,
};

function matches(node, selector) {
  if (!node || node.nodeType !== 1) return false;
  if (selector.startsWith('#')) return node.attrs.id === selector.slice(1);
  const own = node.className.split(/\s+/).filter(Boolean);
  if (!selector.includes('.')) {
    // bare selector: a class name, or an element name (tr, textarea, table, ...)
    return own.includes(selector) || node.tagName === selector.toUpperCase();
  }
  const [tag, ...classes] = selector.split('.');
  if (tag && node.tagName !== tag.toUpperCase()) return false;
  return classes.every((c) => own.includes(c));
}

function isAttached(target) {
  const walk = (node) => {
    for (const child of node.children || []) {
      if (child === target) return true;
      if (walk(child)) return true;
    }
    return false;
  };
  return walk(document.body);
}

function findByAttr(root, key, value) {
  const out = [];
  const walk = (node) => {
    for (const child of node.children || []) {
      if (child.nodeType === 1 && child.attrs?.[key] === value) out.push(child);
      walk(child);
    }
  };
  walk(root || document.body);
  return out[0] || null;
}

function find(root, selector) {
  if (selector.startsWith('#')) {
    const node = registry.get(selector.slice(1));
    if (node && isAttached(node)) return node;
    return findByAttr(root || document.body, 'id', selector.slice(1));
  }
  const walk = (node) => {
    for (const child of node.children || []) {
      if (matches(child, selector)) return child;
      const found = walk(child);
      if (found) return found;
    }
    return null;
  };
  return walk(root || document.body);
}

function findAll(root, selector) {
  const out = [];
  const walk = (node) => {
    for (const child of node.children || []) {
      if (matches(child, selector)) out.push(child);
      walk(child);
    }
  };
  walk(root || document.body);
  return out;
}

function textOf(node) {
  if (!node) return '';
  if (node.nodeType === 3) return node._text;
  const own = node._text || '';
  const kids = (node.children || []).map(textOf).join(' ');
  return `${own} ${kids}`.trim();
}

// ------------------------------------------------------------------- globals
const store = new Map();
const listeners = {};
globalThis.document = document;
globalThis.window = {
  addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  location: { hash: '#/' },
};
globalThis.location = globalThis.window.location;
globalThis.history = { replaceState: (_s, _t, hash) => { globalThis.location.hash = hash; } };
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};
globalThis.requestAnimationFrame = (fn) => fn();
const realFetch = globalThis.fetch;
const trace = Boolean(process.env.LAB_TRACE);
globalThis.fetch = async (path, options = {}) => {
  if (trace) console.log(`  → ${options.method || 'GET'} ${path}`);
  const response = await realFetch(`${BASE}${path}`, options);
  if (trace && String(path).includes('/test')) {
    const clone = response.clone();
    const data = await clone.json().catch(() => ({}));
    console.log(`    ← ${response.status} verdict=${data.verdict} build=${data.build ? data.build.stage : 'none'} cases=${(data.results || []).length}`);
  }
  return response;
};

// --------------------------------------------------------------------- boot
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const click = (node) => {
  if (!node) throw new Error('cannot click a missing node');
  node.dispatch('click', {});
};
const view = () => document.querySelector('#view');

async function waitFor(predicate, { timeout = 15000, step = 250 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, step));
  }
  return predicate();
}
const bodyText = () => textOf(view());
const paneTabs = (label) => findAll(view(), 'pane-tab').filter((node) => textOf(node).includes(label));
const toolbar = () => find(view(), 'editor-top');
const toolbarBtn = (cls) => (toolbar() ? find(toolbar(), cls) : null);

async function main() {
  const root = new Node('div');
  root.setAttribute('id', 'app');
  document.body.appendChild(root);
  for (const id of ['view', 'crumbs', 'toasts', 'modal', 'modalTitle', 'modalBody', 'modalFoot', 'modalClose', 'scoreBtn', 'homeBtn', 'providerPill', 'providerLabel', 'providerDot', 'timerPill']) {
    const node = new Node(id === 'view' ? 'main' : 'div');
    node.setAttribute('id', id);
    root.appendChild(node);
  }
  document.querySelector('#modal').hidden = true;

  const failures = [];
  const expect = (condition, message) => { if (!condition) failures.push(message); };
  const note = (label, value) => console.log(`  ${label.padEnd(16)} ${value}`);

  async function goto(hash) {
    globalThis.location.hash = hash;
    await (listeners.hashchange || []).reduce(async (acc, fn) => { await acc; await fn(); }, Promise.resolve());
  }

  const fsMod = await import('node:fs');
  const pathMod = await import('node:path');
  const sessionsDir = pathMod.resolve('sessions');
  const existing = new Set(
    (await realFetch(`${BASE}/api/sessions`).then((r) => r.json())).sessions.map((session) => session.id),
  );

  // ------------------------------------------------------------ problem list
  await import('../public/app.js');
  await wait(1500);

  expect(textOf(document.querySelector('#providerLabel')).length > 0, 'provider pill never received a label');
  expect(view().children.length > 0, 'problem list rendered nothing');

  const table = find(view(), 'lc-table');
  expect(Boolean(table), 'problem list table (.lc-table) missing');
  const rows = table ? findAll(table, 'tr').filter((row) => find(row, 'col-title')) : [];
  expect(rows.length >= 10, `problem list rendered ${rows.length} problem rows, expected at least 10`);
  expect(/Deterministic Feature Flag Service/.test(bodyText()), 'a known problem title is missing from the table');
  expect(Boolean(find(view(), "feature")) && Boolean(find(view(), "duration")), "practice suggestion or time filter missing");
  expect(findAll(view(), 'chip').length >= 5, 'round/level filter chips missing');
  expect(findAll(view(), 'progress-line').length === 1, 'progress line missing');
  const statusDots = findAll(view(), 'status-dot');
  expect(statusDots.length === rows.length, 'status dots do not match row count');

  // company chips + sortable headers
  const companyBars = findAll(view(), 'filter-row').filter((bar) => find(bar, 'filter-label'));
  const companyChips = companyBars.length ? findAll(companyBars[0], 'chip') : [];
  expect(companyBars.length >= 1, 'company filter row missing');
  expect(companyChips.length >= 2, `company filter rendered ${companyChips.length} chips`);
  if (companyChips.length > 1) {
    click(companyChips[1]);
    await wait(400);
    const filteredRows = findAll(find(view(), 'lc-table'), 'tr').filter((row) => find(row, 'col-title'));
    expect(filteredRows.length < rows.length, 'company chip did not narrow the table');
    note('company filter', `${filteredRows.length} of ${rows.length} rows`);
    // back to every company
    const resetBar = findAll(view(), 'filter-row').filter((bar) => find(bar, 'filter-label'))[0];
    const resetChips = resetBar ? findAll(resetBar, 'chip') : [];
    expect(resetChips.length >= 1, `company row vanished after filtering (bar=${Boolean(resetBar)}, chips=${resetChips.length}, rows=${findAll(view(), 'lc-table').length})`);
    if (resetChips.length) click(resetChips[0]);
    await wait(300);
  }

  const headers = findAll(view(), 'th-sort');
  expect(headers.length >= 3, `sortable headers rendered ${headers.length}`);
  const titleBefore = textOf(findAll(find(view(), 'lc-table'), 'col-title')[0]);
  click(headers.find((header) => /Cases/.test(textOf(header))) || headers[0]);
  await wait(400);
  const sortedRows = findAll(find(view(), 'lc-table'), 'tr').filter((row) => find(row, 'col-title'));
  expect(sortedRows.length === rows.length, 'sorting changed the row count');
  const activeHeader = findAll(view(), 'th-sort').find((header) => header.classList.contains('active'));
  expect(Boolean(activeHeader), 'sorted column is not marked active');
  note('sort active', activeHeader ? textOf(activeHeader).trim() : '(none)');
  click(findAll(view(), 'th-sort').find((header) => /Cases/.test(textOf(header))) || findAll(view(), 'th-sort')[0]);
  await wait(300);

  note('problem rows', rows.length);
  note('filter chips', findAll(view(), 'chip').length + '');
  note('solved dots', statusDots.filter((d) => d.classList.contains('solved')).length + '');

  // --------------------------------------------------- github import (if configured)
  const ghStatus = await realFetch(`${BASE}/api/github/status`).then((r) => r.json()).catch(() => ({ configured: false }));
  if (ghStatus.configured) {
    click(find(view(), 'gh-import-btn'));
    await waitFor(() => !document.querySelector('#modal').hidden, { timeout: 8000 });
    await waitFor(() => findAll(document.querySelector('#modalBody'), 'gh-repo').length > 0, { timeout: 20000 });
    const ghRows = findAll(document.querySelector('#modalBody'), 'gh-repo');
    expect(ghRows.length >= 1, 'the import panel listed no repositories');
    expect(Boolean(find(document.querySelector('#modalBody'), 'gh-privacy')), 'the import panel does not disclose what is sent to the model');
    note('gh repos', `${ghRows.length} listed`);

    // pick the first repo that is not imported yet
    const pickable = ghRows.find((row) => !row.classList.contains('imported')) || ghRows[0];
    const box = find(pickable, 'input');
    box.dispatch('change', { target: { checked: true } });
    await wait(200);
    const importBtn = findAll(document.querySelector('#modalFoot'), 'btn').find((node) => /Import/.test(textOf(node)));
    expect(Boolean(importBtn), 'no Import button in the panel');
    click(importBtn);
    await waitFor(() => /imported/.test(textOf(document.querySelector('#modalBody'))), { timeout: 60000 });
    await wait(600);
    const results = findAll(document.querySelector('#modalBody'), 'gh-result');
    expect(results.length >= 1, 'the import produced no result row');
    expect(results.every((row) => row.classList.contains('ok')), `import reported an error: ${textOf(results[0] || new Node('div')).slice(0, 120)}`);
    note('gh import', textOf(results[0] || new Node('div')).slice(0, 60));
    click(document.querySelector('#modalClose'));
    await wait(1200);

    const roundChips = findAll(view(), 'chip').map((chip) => textOf(chip));
    expect(roundChips.some((text) => /Your projects/i.test(text)), `no "Your projects" round after importing (${roundChips.slice(0, 6).join(' | ')})`);
    note('gh round chip', roundChips.find((text) => /Your projects/i.test(text)) || '(missing)');
  } else {
    // not connected yet: the panel must tell the user exactly how to connect
    click(find(view(), 'gh-import-btn'));
    await waitFor(() => !document.querySelector('#modal').hidden, { timeout: 8000 });
    await wait(300);
    const setup = find(document.querySelector('#modalBody'), 'gh-setup');
    expect(Boolean(setup), 'the import panel has no setup state when GitHub is unconfigured');
    expect(/GITHUB_TOKEN/.test(textOf(setup || new Node('div'))), 'the setup state does not name GITHUB_TOKEN');
    expect(Boolean(find(document.querySelector('#modalBody'), 'gh-code')), 'the setup state shows no env example');
    note('gh import', 'setup panel shown (not connected)');
    click(document.querySelector('#modalClose'));
    await wait(300);
  }

  // ------------------------------------------------------------- solve page
  await goto('#/p/lru-cache');
  await wait(1800);

  expect(Boolean(find(view(), 'solve')), 'solve layout missing');
  expect(Boolean(find(view(), 'solve-left')) && Boolean(find(view(), 'solve-right')), 'split panes missing');
  expect(Boolean(find(view(), 'code-input')), 'code editor textarea (#codeInput) missing');
  expect(Boolean(find(view(), 'code-hl')), 'syntax highlight layer (.code-hl) missing');
  expect(Boolean(find(view(), 'code-gutter')), 'line number gutter missing');
  expect(findAll(view(), 'filetab').length >= 2, 'fewer than 2 file tabs');
  expect(Boolean(find(view(), 'verdict-bar')), 'verdict bar missing');
  expect(paneTabs('Description').length === 1, 'Description tab missing');
  expect(paneTabs('Test cases').length === 1, 'Test cases tab missing');
  expect(paneTabs('Submissions').length === 1, 'Submissions tab missing');
  expect(Boolean(find(view(), 'lang-select')), 'language selector missing');
  expect(paneTabs('Review').length === 1, 'Review tab missing');
  expect(/lru-cache/.test(textOf(document.querySelector('#crumbs'))), 'breadcrumbs do not show the problem id');
  expect(!/\[object Object\]/.test(bodyText()), 'rendered "[object Object]" somewhere');

  // the highlighter must emit token spans for keywords
  const highlighted = find(view(), 'code-hl').innerHTML || '';
  expect(/tok-kw/.test(highlighted) || highlighted.length > 20, 'syntax highlighter produced no tokens');

  note('file tabs', findAll(view(), 'filetab').length + '');
  note('hl tokens', (highlighted.match(/tok-/g) || []).length + '');

  // ------------------------------------------------- custom input (own case)
  click(paneTabs('Test cases')[0]);
  await wait(400);
  expect(Boolean(find(view(), 'custom-input')), 'custom input box missing from the Test cases tab');
  expect(Boolean(find(view(), 'custom-case')), 'custom case block missing');
  const customBox = find(view(), 'custom-input');
  customBox.value = JSON.stringify({ op: 'configure', args: { capacity: 2 } });
  customBox.dispatch('input', { target: customBox });
  click(find(view(), 'btn-custom-run'));
  await waitFor(() => findAll(view(), 'case-line').length === 1 && /custom/i.test(textOf(find(view(), 'case-line'))), { timeout: 30000 });
  const customVerdict = textOf(find(view(), 'verdict-text') || new Node('div'));
  expect(/Output|Runtime Error|Compile Error|Time Limit Exceeded|check failed/.test(customVerdict), `custom run rendered verdict "${customVerdict}"`);
  expect(/custom case/.test(bodyText()), 'custom run is not labelled "custom case"');
  expect(findAll(view(), 'case-line').length === 1, `custom run rendered ${findAll(view(), 'case-line').length} cases, expected 1`);
  note('custom verdict', customVerdict);

  // a broken custom case must explain itself instead of throwing
  customBox.value = '{ not json';
  customBox.dispatch('input', { target: customBox });
  click(find(view(), 'btn-custom-run'));
  await wait(500);
  expect(Boolean(find(view(), 'custom-error')), 'invalid custom JSON did not surface an error');
  note('custom error', textOf(find(view(), 'custom-error') || new Node('div')).slice(0, 40));

  // ------------------------------------------------- language switch
  const langSelect = find(view(), 'lang-select');
  expect(Boolean(langSelect), 'language selector missing before the switch');
  if (langSelect) {
    langSelect.dispatch('change', { target: { value: 'java' } });
    // creating a java session also fetches the interviewer's opening, so poll
    await waitFor(() => findAll(view(), 'filetab').some((node) => /\.java$/.test(textOf(node))), { timeout: 25000 });
    const javaTabs = findAll(view(), 'filetab').map((node) => textOf(node));
    expect(javaTabs.length >= 2, `java switch rendered ${javaTabs.length} file tabs`);
    expect(javaTabs.some((tab) => /\.java$/.test(tab)), `java switch did not load .java files (${javaTabs.join(', ')})`);
    note('java tabs', javaTabs.join(' '));

    const back = find(view(), 'lang-select');
    back.dispatch('change', { target: { value: 'python' } });
    await waitFor(() => findAll(view(), 'filetab').some((node) => /\.py$/.test(textOf(node))), { timeout: 25000 });
    expect(findAll(view(), 'filetab').some((node) => /\.py$/.test(textOf(node))), 'switching back to python did not load .py files');
  }

  // ------------------------------------------------------------- run samples
  click(toolbarBtn('btn-run'));
  await waitFor(() => /sample cases/.test(bodyText()) && findAll(view(), 'case-line').length > 1, { timeout: 30000 });
  await wait(300);

  const caseLines = findAll(view(), 'case-line');
  expect(caseLines.length >= 1, `run rendered ${caseLines.length} case lines (expected the visible cases)`);
  const verdict = find(view(), 'verdict-text');
  expect(Boolean(verdict) && textOf(verdict).length > 2, 'verdict text missing after a run');
  expect(textOf(find(view(), 'verdict-meta') || new Node('div')).length > 0, 'verdict meta (cases/time) missing after a run');
  note('run verdict', verdict ? textOf(verdict) : '(none)');
  note('run cases', caseLines.length + '');

  // expanding a case reveals input/expected detail
  if (caseLines.length) click(caseLines[0]);
  await wait(300);
  const detail = find(view(), 'case-detail');
  expect(Boolean(detail), 'clicking a case did not expand its detail');
  expect(Boolean(find(detail || new Node('div'), 'detail-block')), 'expanded case has no detail blocks');
  note('case detail', detail ? 'blocks rendered' : 'missing');

  // --------------------------------------------------------- left pane tabs
  click(paneTabs('Test cases')[0]);
  await wait(400);
  expect(findAll(view(), 'testcase').length >= 1, 'test case tab rendered no cases');
  note('test case cards', findAll(view(), 'testcase').length + '');

  click(paneTabs('Description')[0]);
  await wait(400);
  expect(Boolean(find(view(), 'problem-doc')), 'description pane missing');
  expect(findAll(view(), 'testcase').length === 0, 'description pane still shows test cases');

  // --------------------------------------------------------------- submit
  const repo = await realFetch(`${BASE}/api/repos/lru-cache`).then((r) => r.json());
  click(toolbarBtn('btn-submit'));
  await waitFor(() => /full suite/.test(bodyText()) && findAll(view(), 'case-line').length >= repo.caseCount, { timeout: 60000 });
  await wait(300);

  const submitted = findAll(view(), 'case-line');
  expect(submitted.length === repo.caseCount, `submit rendered ${submitted.length} case lines, expected ${repo.caseCount}`);
  const submitVerdict = textOf(find(view(), 'verdict-text') || new Node('div'));
  expect(submitVerdict.length > 2, 'no verdict after submit');
  expect(/full suite/.test(bodyText()), 'submit run is not labelled "full suite"');
  note('submit verdict', submitVerdict);
  note('submit cases', submitted.length + '');

  // submissions tab now has an entry
  click(paneTabs('Submissions')[0]);
  await wait(400);
  const submissionRows = findAll(view(), 'attempt-row');
  expect(submissionRows.length >= 1, 'submissions tab shows no submissions after a submit');
  note('submissions', submissionRows.length + '');
  const clickable = findAll(view(), 'attempt-row').filter((row) => row.classList.contains('clickable'));
  expect(clickable.length >= 1, 'submission rows are not clickable');
  if (clickable.length) {
    click(clickable[0]);
    await waitFor(() => !document.querySelector('#modal').hidden, { timeout: 8000 });
    await wait(400);
    expect(!document.querySelector('#modal').hidden, 'clicking a submission did not open the inspector');
    const modalBody = document.querySelector('#modalBody');
    const block = find(modalBody, 'sub-file');
    expect(Boolean(block), `submission inspector has no code or diff block (body: ${textOf(modalBody).slice(0, 120)})`);
    note('submission view', find(modalBody, 'diff') ? 'diff vs previous' : block ? 'code' : 'EMPTY');
    click(document.querySelector('#modalClose'));
    await wait(200);
  }

  // console tab
  click(paneTabs('Console')[0]);
  await wait(400);
  expect(Boolean(find(view(), 'console-out')) || Boolean(find(view(), 'console-empty')), 'console tab rendered nothing');
  note('console tab', find(view(), 'console-out') ? 'output' : 'empty state');

  // ------------------------------------------------------------- review tab
  click(paneTabs('Review')[0]);
  await wait(600);
  expect(Boolean(find(find(view(), 'composer') || view(), 'textarea')), 'review tab has no composer');
  expect(Boolean(find(view(), 'messages')), 'review tab has no message list');
  expect(/Hint \d\/3/.test(bodyText()), 'hint control missing in review tab');
  expect(!find(view(), 'code-input'), 'review tab should replace the editor');
  note('review tab', 'composer + messages');

  // ----------------------------------------------------------- design round
  await goto('#/p/url-shortener');
  await wait(1800);
  expect(Boolean(find(view(), 'solve')), 'design round did not render the solve layout');
  expect(!find(view(), 'code-input'), 'design round should not render a code editor');
  expect(paneTabs('Test cases').length === 0, 'design round should not offer a test-case tab');
  expect(Boolean(find(find(view(), 'composer') || view(), 'textarea')), 'design round should open on the interviewer chat');
  expect(paneTabs('Review').length === 1, 'design round is missing the Review tab');
  note('design round', 'chat only');

  // ------------------------------------- accepted flow (reference solution)
  const fs = await import('node:fs');
  const path = await import('node:path');
  const tasksRoot = path.resolve('tasks');
  const taskDir = fs
    .readdirSync(tasksRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(tasksRoot, entry.name, 'dedup-pipeline'))
    .find((candidate) => fs.existsSync(candidate));
  expect(Boolean(taskDir), 'could not locate the dedup-pipeline task directory');
  const solutionDir = path.join(taskDir || tasksRoot, 'solution', 'python');
  const walk = (dir, base = '') =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? walk(path.join(dir, entry.name), path.join(base, entry.name))
        : [[path.join(base, entry.name), fs.readFileSync(path.join(dir, entry.name), 'utf8')]],
    );

  const fresh = await realFetch(`${BASE}/api/sessions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ taskId: 'dedup-pipeline', language: 'python' }),
  }).then((r) => r.json());
  const acceptId = fresh.session?.id;
  expect(Boolean(acceptId), 'could not create the accept-flow session');
  for (const [rel, content] of walk(solutionDir)) {
    await realFetch(`${BASE}/api/sessions/${acceptId}/file?path=${encodeURIComponent(rel)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: rel, content }),
    });
  }

  await goto(`#/session/${acceptId}`);
  await wait(2000);
  expect(Boolean(find(view(), 'solve')), '#/session/<id> did not open the solve page');
  expect(textOf(find(view(), 'code-input') || new Node('div')).length === 0, 'editor value should live on the textarea, not the wrapper');

  click(toolbarBtn('btn-submit'));
  await waitFor(() => findAll(view(), 'case-line').length > 0, { timeout: 60000 });
  await wait(300);
  const acceptVerdict = find(view(), 'verdict-text');
  expect(Boolean(acceptVerdict) && /Accepted/.test(textOf(acceptVerdict)), `expected Accepted, rendered "${acceptVerdict ? textOf(acceptVerdict) : 'nothing'}"`);
  expect(acceptVerdict?.classList.contains('accepted'), 'accepted verdict is not styled as accepted');
  const failing = findAll(view(), 'case-status').filter((node) => node.classList.contains('fail'));
  expect(failing.length === 0, `${failing.length} case(s) failed in the accepted run`);
  note('accept verdict', acceptVerdict ? textOf(acceptVerdict) : '(none)');
  note('accept cases', findAll(view(), 'case-line').length + '');

  // --------------------------------------- submission diff against a prior submit
  const acceptedFiles = (await realFetch(`${BASE}/api/sessions/${acceptId}`).then((r) => r.json())).files;
  const target = acceptedFiles.find((file) => /adapter/.test(file)) || acceptedFiles[0];
  const current = await realFetch(`${BASE}/api/sessions/${acceptId}/file?path=${encodeURIComponent(target)}`).then((r) => r.json());
  await realFetch(`${BASE}/api/sessions/${acceptId}/file?path=${encodeURIComponent(target)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: target, content: `${current.content}\n# a tweak made between submissions\n` }),
  });

  await goto(`#/session/${acceptId}`);
  await wait(2000);
  click(paneTabs('Submissions')[0]);
  await wait(300);
  await waitFor(() => paneTabs('Code').length === 1, { timeout: 5000 }).catch(() => {});
  // reload the editor so it picks up the edited file, then submit again
  await goto('#/');
  await wait(600);
  await goto(`#/session/${acceptId}`);
  await waitFor(() => Boolean(find(view(), 'code-input')), { timeout: 15000 });
  click(toolbarBtn('btn-submit'));
  await waitFor(() => /full suite/.test(bodyText()) && findAll(view(), 'case-line').length > 0, { timeout: 60000 });
  await wait(400);
  click(paneTabs('Submissions')[0]);
  await wait(400);
  const diffRows = findAll(view(), 'attempt-row').filter((row) => row.classList.contains('clickable'));
  expect(diffRows.length >= 2, `expected two submissions to diff, found ${diffRows.length}`);
  if (diffRows.length >= 2) {
    click(diffRows[0]);
    await waitFor(() => !document.querySelector('#modal').hidden, { timeout: 8000 });
    await wait(400);
    const modal = document.querySelector('#modalBody');
    const lines = findAll(modal, 'diff-line');
    expect(lines.length >= 2, `submission diff rendered ${lines.length} lines`);
    expect(findAll(modal, 'diff-line').some((line) => line.classList.contains('add')), 'diff has no added lines');
    note('diff lines', `${lines.length} (${lines.filter((line) => line.classList.contains('add')).length} added)`);
    click(document.querySelector('#modalClose'));
    await wait(200);
  }

  await goto('#/');
  await wait(1500);
  const solvedNow = findAll(view(), 'status-dot').filter((dot) => dot.classList.contains('solved')).length;
  expect(solvedNow >= 1, `problem list shows ${solvedNow} solved problems after an accept (expected at least 1)`);
  note('solved after', solvedNow + '');

  // ------------------------------------------------------- back to list
  await goto('#/');
  await wait(1200);
  expect(Boolean(find(view(), 'lc-table')), 'navigating home did not restore the problem table');
  expect(findAll(view(), 'case-line').length === 0, 'problem list still shows stale case lines');

  if (!process.env.LAB_KEEP_SESSIONS) {
    const after = (await realFetch(`${BASE}/api/sessions`).then((r) => r.json())).sessions;
    let removed = 0;
    for (const session of after) {
      if (existing.has(session.id)) continue;
      fsMod.rmSync(pathMod.join(sessionsDir, session.id), { recursive: true, force: true });
      removed += 1;
    }
    note('cleaned up', `${removed} test session(s)`);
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
  console.error('\n  UI smoke test crashed:', err.message);
  console.error(err.stack?.split('\n').slice(0, 8).join('\n'));
  process.exitCode = 1;
});
