const isSpring = (info) => ['spring', 'postgres'].includes(info.stack);
const databaseLabel = () => (session.info.stack === 'postgres' ? 'PostgreSQL' : 'H2');
const $ = (selector) => document.querySelector(selector);
const root = $('#root');
const modal = $('#modal');
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const json = (value) => JSON.stringify(value, null, 2);
const duration = (seconds) =>
  [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
const icons = {
  code: 'M8 6 2 12l6 6m8-12 6 6-6 6M14 3l-4 18',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  folder: 'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  play: 'M6 4v16l14-8Z',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  agent: 'M11 3q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9ZM19 2v5m-2.5-2.5h5',
  theme: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 1 12 2Z',
  check: 'M4 12l5 5L20 6',
  split: 'M3 4h18v16H3ZM9 4v16',
  close: 'M6 6l12 12M18 6 6 18',
  git: 'M9 5a3 3 0 1 0-6 0 3 3 0 1 0 6 0M6 8v8m3 3a3 3 0 1 0-6 0 3 3 0 1 0 6 0M18 16V9q0-4-5-4m8 14a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
  send: 'M12 20V4M5 11l7-7 7 7',
};
const icon = (key) => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[key] + '"/></svg>';
const btn = (id, label, title = '') =>
  `<button id="${id}" title="${esc(title)}" aria-label="${esc(title || id)}">${label}</button>`;
const brand = `<a class="brand" href="/"><i>${icon('code')}</i>Interview Lab</a>`;
const themeButton = btn('theme', icon('theme'), 'Toggle theme');
let theme = localStorage.getItem('oa.theme') || 'dark';
document.documentElement.dataset.theme = theme;
let editor, toastTimer;
function themeSetup() {
  $('#theme').onclick = () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('oa.theme', theme);
    window.monaco?.editor.setTheme('lab-' + theme);
  };
}
function notify(message) {
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 5000);
}
async function api(data) {
  const res = await fetch(
    '/api/assessment',
    data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {},
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
function dialog(title, content) {
  modal.innerHTML = `<header><h2>${esc(title)}</h2>${btn('dismiss', icon('close'), 'Close')}</header><section>${content}</section>`;
  $('#dismiss').onclick = () => modal.close();
  modal.showModal();
}
function open(id) {
  location.href = '/repos.html?id=' + id;
}
function guard(fn) {
  return async function (...args) {
    try {
      await fn.apply(this, args);
    } catch (err) {
      notify(err.message);
    }
  };
}
const number = (i) => String(i + 1).padStart(2, '0');
function preview(repo) {
  dialog(
    repo.title,
    `<p>${esc(repo.brief)}</p>
    <ul>${repo.issues.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul>
    <p>${repo.stack === 'postgres' ? 'React · Spring Boot · PostgreSQL' : repo.stack === 'spring' ? 'Java 17 · Spring Boot · H2 · Browser UI' : 'JavaScript'} · ${repo.count} files · ${repo.publicCount || 5} public tests · ${repo.hidden} hidden tests</p>
    ${isSpring(repo) ? '<p class="muted">Use Launch app to reproduce the incident and inspect persisted rows. Run tests uses a separate database. Builds execute Java locally. Review AI changes before applying them.</p>' : ''}
    <details class="section"><summary>How scoring works</summary><p>35 points for repairs, 20 for preserving working behavior, 10 for a new regression test and 5 for an on-time repair. Use Notes to document your reasoning. Optional AI review covers root cause (15), verification of AI suggestions (10) and patch quality (5).</p></details>
    <label class="choice"><input type="checkbox" id="timed" checked> Timed mock · ${repo.minutes} minutes</label>
    <p class="muted">The clock continues when you leave. At zero, the last saved version is final. Uncheck for practice with overtime.</p>
    <button class="primary" id="begin">Start assessment ${icon('next')}</button>`,
  );
  $('#begin').onclick = guard(async function () {
    this.disabled = true;
    try {
      open((await api({ action: 'start', repo: repo.id, timed: $('#timed').checked })).id);
    } finally {
      this.disabled = false;
    }
  });
}
async function library() {
  const { repos, history, provider, projects } = await api();
  const completed = new Set(history.filter((a) => a.complete).map((a) => a.repo));
  const initialStack = new URLSearchParams(location.search).get('stack');

  root.innerHTML = `<header class="bar">${brand}<span class="sep">/</span> Repo mocks <div class="grow"></div>
    <a href="/" class="quiet">Practice library</a>${themeButton}</header>
    <div class="library"><section class="hero"><div class="eyebrow">AMAZON-STYLE PRACTICE &nbsp; / &nbsp; AI-ASSISTED</div>
    <h1>Repository assessments</h1>
    <p>Investigate incidents in an unfamiliar codebase. Work with an AI assistant, write regression tests and submit a verified patch.</p>
    <button class="primary" id="start"></button>
    <small id="estimate"></small></section>
    <div class="library-head"><h2>Practice repositories</h2><span class="muted">${completed.size} / ${repos.length} completed</span>
    <div class="grow"></div><button id="generate">+ From GitHub</button><button id="history">History (${history.length})</button>
    <select aria-label="Stack" id="stack"><option value="">All stacks</option><option value="postgres">React + Spring Boot + PostgreSQL</option><option value="spring">Spring Boot + H2</option><option value="js">JavaScript</option></select>
    <select aria-label="Duration"  id="filter"><option value="">All durations</option>${[45, 60, 75, 90].map((n) => `<option value="${n}">${n} min</option>`).join('')}</select></div>
    <div class="catalog"></div>
    <footer>Original practice scenarios · Independent of Amazon · React, Spring Boot, PostgreSQL, H2 and JavaScript · ${provider === 'mock' ? 'Offline guide' : esc(provider) + ' assistant'}</footer></div>`;
  themeSetup();
  if (['postgres', 'spring', 'js'].includes(initialStack)) $('#stack').value = initialStack;
  function render() {
    const eligible = repos.filter(
      (r) =>
        (!$('#stack').value || (r.stack || 'js') === $('#stack').value) &&
        (!$('#filter').value || r.minutes === Number($('#filter').value)),
    );
    const resume = history.find(
      (a) => !a.complete && (!a.timed || a.deadline > Date.now()) && eligible.some((r) => r.id === a.repo),
    );
    const focus =
      eligible.find((r) => r.id === resume?.repo) || eligible.find((r) => !completed.has(r.id)) || eligible[0];
    $('#start').hidden = $('#estimate').hidden = !focus;
    if (focus) {
      $('#start').innerHTML = (resume ? 'Resume ' : 'Start ') + esc(focus.title) + ' ' + icon('next');
      $('#estimate').innerHTML = icon('clock') + ' ' + focus.minutes + ' min';
      $('#start').onclick = () => (resume ? open(resume.id) : preview(focus));
    }
    $('.catalog').innerHTML = repos
      .map((r, i) => {
        if (!eligible.includes(r)) return '';
        const attempt = history.find((a) => a.repo === r.id);
        const status = attempt?.complete
          ? attempt.passed + '/' + attempt.total + ' passed'
          : attempt
            ? attempt.timed && attempt.deadline <= Date.now()
              ? 'Time up'
              : 'In progress'
            : 'Not started';
        return `<article><span class="num">${number(i)}</span><div class="desc"><h3>${esc(r.title)} ${r.stack === 'postgres' ? '<span class="stack-label">React · Spring Boot · PostgreSQL</span>' : r.stack === 'spring' ? '<span class="stack-label">Spring Boot · H2 · Web UI</span>' : ''}</h3><p>${esc(r.brief)}</p></div>
      <span class="meta">${icon('folder')} ${r.count} files</span><span class="meta">${icon('clock')} ${r.minutes} min</span>
      <span class="state ${attempt ? 'accent' : ''}">${status}</span><div class="actions">
      ${attempt ? `<button data-open="${attempt.id}">${attempt.complete ? 'Review' : 'Resume'}</button>` : ''}
      <button data-start="${i}">${attempt ? 'Retry' : 'Start'} ${icon('next')}</button></div></article>`;
      })
      .join('');
    if (!focus)
      $('.catalog').innerHTML = '<p style="padding:20px">No mocks match both filters. Try another duration.</p>';
    document.querySelectorAll('[data-start]').forEach((b) => (b.onclick = () => preview(repos[b.dataset.start])));
    document.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => open(b.dataset.open)));
  }
  $('#stack').onchange = render;
  $('#filter').onchange = render;
  $('#generate').onclick = () => {
    dialog(
      'Create a repository mock',
      `<p>Build a separate JavaScript exercise inspired by a GitHub project you already imported. This sends its saved code excerpts and repository summary to your model provider. The original project stays untouched.</p>
      <p>The lab verifies all ten fixtures against a reference repair and checks that each defect is independently detectable. Generation may take two model calls.</p>
      ${provider === 'mock' ? '<p>Connect a live model to generate an exercise.</p>' : ''}
      ${
        projects.length && provider !== 'mock'
          ? `<div class="row"><select id="project" aria-label="Imported project">${projects.map((p) => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select>
      <button class="primary" id="create">Generate and verify</button></div>`
          : ''
      }
      <p><a href="/">Import a project from the practice library →</a></p><p id="validation"></p>`,
    );
    if ($('#create'))
      $('#create').onclick = async function () {
        this.disabled = true;
        const status = $('#validation');
        status.textContent = 'Generating and running the reference checks…';
        try {
          await api({ action: 'generate', project: $('#project').value });
          location.reload();
        } catch (err) {
          status.textContent = err.message;
          this.disabled = false;
        }
      };
  };
  $('#history').onclick = () =>
    dialog(
      'Attempt history',
      history
        .map(
          (a) => `<a class="history" href="?id=${a.id}">
    <b>${esc(repos.find((r) => r.id === a.repo)?.title)}</b> · ${new Date(a.started).toLocaleString()}
    <div>${a.complete ? a.passed + '/' + a.total + ' passed' : 'Open attempt'} →</div></a>`,
        )
        .join('') || 'Start a mock to see your attempts here.',
    );
  render();
}
function loadEditor() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vs/loader.js';
    script.onerror = () => reject(Error('Run npm install to load Monaco.'));
    script.onload = () => {
      window.require.config({ paths: { vs: location.origin + '/vs' } });
      window.require(
        ['vs/editor/editor.main'],
        () => {
          for (const mode of ['light', 'dark'])
            monaco.editor.defineTheme('lab-' + mode, {
              base: mode === 'dark' ? 'vs-dark' : 'vs',
              inherit: true,
              rules: [],
              colors:
                mode === 'dark'
                  ? {
                      'editor.background': '#101720',
                      'editor.lineHighlightBackground': '#172433',
                      'editorLineNumber.foreground': '#637389',
                    }
                  : {},
            });
          monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({ noSemanticValidation: true });
          resolve();
        },
        reject,
      );
    };
    document.head.append(script);
  });
}
function diffHTML(text) {
  return text
    .split('\n')
    .map(
      (l) =>
        `<div class="${l.startsWith('+') ? 'added' : l.startsWith('-') ? 'removed' : l.startsWith('@@') ? 'accent' : ''}">${esc(l) || ' '}</div>`,
    )
    .join('');
}
function fileIcon(name) {
  if (name.endsWith('.java')) return '<b class="java">J</b>';
  if (name.endsWith('.sql')) return '<b class="obj">SQL</b>';
  if (name.endsWith('.html') || name.endsWith('.xml')) return '<b class="java">&lt;&gt;</b>';
  if (name.endsWith('.css')) return '<b class="md">#</b>';
  return name.endsWith('.jsx') || name.endsWith('.js')
    ? '<b class="js">JS</b>'
    : name.endsWith('.json')
      ? '<b class="obj">{ }</b>'
      : '<b class="md">M↓</b>';
}
const id = new URLSearchParams(location.search).get('id');
let session,
  active,
  panel = 'tests',
  saved,
  revision,
  timer,
  offset,
  submitting = false;
const models = new Map(),
  tabs = new Set(),
  positions = new Map();
const changed = () => Object.keys(session.files).filter((k) => session.files[k] !== session.base[k]);
const writable = (name) =>
  (name.startsWith('src/') && !name.startsWith('src/test/') && !name.endsWith('application.properties')) ||
  name === 'tests/regression.json';
const key = 'lab.oa.' + id;
const request = async (action, body = {}) => {
  for (let retry = 0; ; retry++) {
    try {
      return await api({ action, id, revision, ...body });
    } catch (err) {
      if (retry >= 90 || !/Attempt is busy|Operation in progress/.test(err.message)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
};
function elapsed() {
  return Math.ceil((session.deadline - Date.now() - offset) / 1000);
}
function snapshot() {
  return JSON.stringify({ files: session.files, notes: session.notes });
}
let queue = Promise.resolve(),
  autosave;
function save(decision) {
  clearTimeout(autosave);
  const job = queue.then(async () => {
    const raw = snapshot();
    if (saved === raw && !decision) return;
    $('#save').textContent = 'Saving…';
    const { files, notes } = JSON.parse(raw);
    const response = await request('save', {
      files: Object.fromEntries(Object.entries(files).filter(([k]) => writable(k))),
      notes,
      decision,
    });
    if (response.complete) return location.reload();
    revision = response.revision;
    saved = raw;
    if (raw === snapshot()) {
      localStorage.removeItem(key);
      $('#save').textContent = 'Saved';
    } else localStorage.setItem(key, JSON.stringify({ revision, raw: snapshot() }));
  });
  queue = job.catch((err) => {
    $('#save').textContent = 'Save failed';
    notify(err.message);
  });
  return job;
}
function dirty() {
  if (session.report) return;
  $('#save').textContent = 'Editing';
  localStorage.setItem(key, JSON.stringify({ revision, raw: snapshot() }));
  clearTimeout(autosave);
  autosave = setTimeout(() => save().catch(() => {}), 450);
  document
    .querySelectorAll('[data-file]')
    .forEach((el) => el.classList.toggle('modified', changed().includes(el.dataset.file)));
  $('#diff-count').textContent = changed().length;
  if (session.results.length) $('#stale').hidden = false;
}
function refreshTabs() {
  $('#tabs').innerHTML = [...tabs]
    .map(
      (
        f,
      ) => `<div class="tab ${active === f ? 'selected' : ''}"><button data-file="${f}" title="${f}">${fileIcon(f)}${f.split('/').pop()}</button>
    <button data-remove="${f}" aria-label="Close ${f}">${icon('close')}</button></div>`,
    )
    .join('');
  $('#tabs .selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('#path').textContent = active + (writable(active) && !session.report ? '' : '   ·   Read only');
  document.querySelectorAll('[data-file]').forEach((el) => {
    el.classList.toggle('current', el.dataset.file === active);
    el.classList.toggle('modified', changed().includes(el.dataset.file));
  });
}
function select(name, line) {
  if (!models.has(name)) return;
  if (active) positions.set(active, editor.saveViewState());
  active = name;
  tabs.add(name);
  editor.setModel(models.get(name));
  editor.updateOptions({ readOnly: !writable(name) || !!session.report });
  if (positions.has(name)) editor.restoreViewState(positions.get(name));
  if (line) {
    editor.revealLineInCenter(line);
    editor.setPosition({ lineNumber: line, column: 1 });
  }
  refreshTabs();
  $('#layout').classList.remove('show-left', 'show-right');
  editor.focus();
}
function tree(files, prefix = '') {
  for (const folder of ['src/main/java/lab/', 'src/test/java/lab/']) {
    if (
      prefix &&
      folder.startsWith(prefix) &&
      folder !== prefix &&
      files.every((f) => f.startsWith(folder.slice(prefix.length)))
    ) {
      const cut = folder.length - prefix.length;
      return tree(
        files.map((f) => f.slice(cut)),
        folder,
      );
    }
  }
  const dirs = [...new Set(files.filter((f) => f.includes('/')).map((f) => f.split('/')[0]))];
  return (
    dirs
      .map(
        (d) =>
          `<details open><summary>${icon('folder')}${d === 'java' ? 'java/lab' : d}</summary>${tree(
            files.filter((f) => f.startsWith(d + '/')).map((f) => f.slice(d.length + 1)),
            prefix + d + '/',
          )}</details>`,
      )
      .join('') +
    files
      .filter((f) => !f.includes('/'))
      .map((f) => `<button data-file="${prefix + f}">${fileIcon(f)}${f}</button>`)
      .join('')
  );
}
function search() {
  const term = $('#search').value.toLowerCase().trim();
  if (!term) {
    $('#files').innerHTML = tree(Object.keys(session.files));
    refreshTabs();
    return;
  }
  const hits = [];
  for (const [name, source] of Object.entries(session.files)) {
    if (name.toLowerCase().includes(term)) hits.push([name, 1, 'File']);
    source.split('\n').forEach((l, i) => {
      if (l.toLowerCase().includes(term)) hits.push([name, i + 1, l.trim()]);
    });
  }
  $('#files').innerHTML =
    hits
      .slice(0, 100)
      .map(
        ([f, n, l]) =>
          `<button class="hit" data-file="${f}" data-line="${n}">${f}:${n}<span>${esc(l)}</span></button>`,
      )
      .join('') || '<p>No matches</p>';
}
function testHTML(t, i, final = false) {
  const result = t.pass == null ? 'idle' : t.pass ? 'passed' : 'failed';
  return `<details class="test ${result}"><summary><b>${t.pass == null ? '○' : t.pass ? '✓' : '×'}</b>
    ${esc(t.name)} ${t.hidden ? '<small>Hidden</small>' : t.custom ? '<small>Yours</small>' : ''}
    ${final ? '' : '<button data-test="' + i + '" title="Run this test">' + icon('play') + '</button>'}</summary>
    <div class="values"><div>Input<pre>${esc(json(t.input))}</pre></div><div>Expected<pre>${esc(json(t.expected))}</pre></div>
    ${t.pass != null ? `<div>${t.error ? 'Error' : 'Actual'}<pre>${esc(t.error || json(t.actual))}</pre></div>` : ''}</div>${t.logs?.length ? '<pre>' + esc(t.logs.join('\n')) + '</pre>' : ''}</details>`;
}
let terminal = ['Restricted workspace · type help for commands'];
function showResults() {
  const all = JSON.parse(session.files['tests/public.json']);
  try {
    const extra = JSON.parse(session.files['tests/regression.json']);
    if (Array.isArray(extra))
      all.push(
        ...extra
          .filter((t) => t?.name)
          .map((t) => ({ name: t.name, input: t.input, expected: t.expected, custom: true })),
      );
  } catch {
    /* The runner reports malformed fixtures. */
  }
  const last = session.results;
  $('#tests').innerHTML = all
    .map((t, i) =>
      testHTML(
        last.find(
          (r) =>
            r.name === t.name &&
            !!r.custom === !!t.custom &&
            json(r.input) === json(t.input) &&
            json(r.expected) === json(t.expected),
        ) || t,
        i,
      ),
    )
    .join('');
  $('#counts').textContent = last.length ? last.filter((t) => t.pass).length + '/' + last.length : '';
}
async function showPanel(name) {
  panel = name;
  document
    .querySelectorAll('[data-panel]')
    .forEach((b) => b.classList.toggle('selected', b.dataset.panel === name));
  document.querySelectorAll('.output').forEach((el) => (el.hidden = el.id !== name));
  if (name === 'diff') {
    await save();
    const { diff } = await request('diff');
    $('#diff').innerHTML = diff ? diffHTML(diff) : 'No edits yet.';
  }
  if (name === 'tests') showResults();
  if (name === 'terminal') $('#cmd').focus();
}
function writeLine(line) {
  terminal.push(line);
  $('#log').textContent = terminal.slice(-80).join('\n');
  $('#log').scrollTop = $('#log').scrollHeight;
}
let running = false;
async function run(index, fromShell = false) {
  if (running || submitting || session.report) return;
  running = true;
  $('#run').disabled = true;
  $('#run').textContent = 'Running…';
  try {
    await save();
    const version = snapshot();
    if (isSpring(session.info))
      writeLine('Compiling Java and starting an isolated ' + databaseLabel() + ' test database…');
    const result = await request('run', { index });
    if (result.complete) return location.reload();
    session.results = result.results;
    if (result.results[0]?.error?.match(/Java compilation|Spring startup|React build/)) {
      writeLine(result.results[0].error);
      await showPanel('terminal');
      showResults();
      return;
    }
    $('#stale').hidden = version === snapshot();
    writeLine(
      result.results
        .map(
          (r) =>
            (r.pass ? 'PASS ' : 'FAIL ') +
            r.name +
            (r.error ? ' · ' + r.error : '') +
            (r.logs?.length ? '\n' + r.logs.join('\n') : ''),
        )
        .join('\n'),
    );
    showResults();
    if (!fromShell) await showPanel('tests');
  } finally {
    running = false;
    $('#run').disabled = false;
    $('#run').innerHTML = icon('play') + ' Run tests';
  }
}
async function command(text) {
  writeLine('$ ' + text);
  const [cmd, ...args] = text.trim().split(/\s+/);
  const arg = args.join(' ');
  if (cmd === 'help')
    writeLine(
      'ls · cat <path> · open <path> · grep <text> · test [number] · app (Spring only) · invoke <json> · git status · git diff · clear',
    );
  else if (cmd === 'app' && isSpring(session.info) && !session.report) await springPanel('preview');
  else if (cmd === 'clear') {
    terminal = [];
    writeLine('');
  } else if (cmd === 'invoke') {
    const input = JSON.parse(text.trim().slice(6).trim());
    await save();
    const result = await request('invoke', { input });
    if (result.complete) return location.reload();
    if (result.logs?.length) writeLine(result.logs.join('\n'));
    writeLine(json(result.actual));
  } else if (cmd === 'ls') writeLine(Object.keys(session.files).join('\n'));
  else if (cmd === 'cat' && models.has(arg)) writeLine(session.files[arg]);
  else if (cmd === 'open' && models.has(arg)) select(arg);
  else if (cmd === 'grep' && arg)
    writeLine(
      Object.entries(session.files)
        .flatMap(([f, src]) =>
          src
            .split('\n')
            .map((l, i) => (l.includes(arg) ? f + ':' + (i + 1) + ' ' + l : null))
            .filter(Boolean),
        )
        .join('\n') || 'No matches',
    );
  else if (cmd === 'git' && arg === 'status')
    writeLine(
      changed()
        .map((f) => 'M ' + f)
        .join('\n') || 'Working tree clean',
    );
  else if (cmd === 'git' && arg === 'diff') {
    await save();
    writeLine((await request('diff')).diff || 'No edits');
  } else if (cmd === 'test' && (!arg || /^\d+$/.test(arg))) await run(arg ? Number(arg) - 1 : undefined, true);
  else writeLine('Unknown command or file. Type help.');
}
function renderMessages() {
  $('#messages').innerHTML =
    session.messages
      .map(
        (m, i) => `<article class="question">${esc(m.question)}</article>
    <article class="answer"><small>${icon('agent')} ${m.offline ? 'Offline guide' : 'Assistant'}</small>${esc(m.message)}
    ${m.edits.length ? `<button data-proposal="${i}">Review patch · ${m.edits.length} edits</button>` : ''}</article>`,
      )
      .join('') ||
    `<div class="welcome"><i>${icon('agent')}</i><h3>Where should we start?</h3><p>${session.provider === 'mock' ? 'Offline guide only. Connect a model in the lab configuration for code suggestions.' : 'I can trace a request, explain a failure or suggest a patch for you to review.'}</p></div>
    ${['Map the request flow', 'Explain the failing tests', 'Suggest a regression test'].map((q) => `<button data-question="${q}">${q} ${icon('next')}</button>`).join('')}`;
  $('#messages').scrollTop = $('#messages').scrollHeight;
}
function proposal(index) {
  const edits = session.messages[index].edits;
  const files = { ...session.files };
  for (const { file, before, after } of edits) {
    if (files[file].split(before).length !== 2)
      return notify('The patch no longer matches. Ask for a fresh suggestion.');
    files[file] = files[file].replace(before, () => after);
  }
  dialog(
    'Review suggested changes',
    edits
      .map(
        (e) =>
          `<h3>${esc(e.file)}</h3><pre class="removed">${esc(e.before)}</pre><pre class="added">${esc(e.after)}</pre>`,
      )
      .join('') +
      '<div class="row"><button id="reject">Reject</button><button class="primary" id="apply">Apply patch</button></div>',
  );
  $('#reject').onclick = guard(async () => {
    modal.close();
    await save('Rejected suggestion ' + (index + 1));
  });
  $('#apply').onclick = guard(async () => {
    for (const file of new Set(edits.map((e) => e.file))) {
      const m = models.get(file);
      m.pushStackElement();
      m.pushEditOperations([], [{ range: m.getFullModelRange(), text: files[file] }], () => null);
      m.pushStackElement();
    }
    modal.close();
    select(edits[0].file);
    await save('Applied suggestion ' + (index + 1));
    await showPanel('diff');
    notify('Patch applied. Run tests to verify.');
  });
}
async function ask() {
  const question = $('#prompt').value.trim();
  if (!question || $('#ask').disabled) return;
  $('#ask').disabled = true;
  $('#thinking').hidden = false;
  try {
    await save();
    const result = await request('ask', { file: active, question });
    if (result.complete) return location.reload();
    session.messages.push(result);
    if ($('#prompt').value.trim() === question) $('#prompt').value = '';
    renderMessages();
  } finally {
    $('#ask').disabled = false;
    $('#thinking').hidden = true;
  }
}
function report() {
  const r = session.report;
  const suite = r.tests.filter((t) => !t.custom);
  const passed = suite.filter((t) => t.pass).length;
  const dims = [...r.dimensions, ...(r.review || [])];
  const sum = (k) => dims.reduce((n, d) => n + d[k], 0);
  const problems = suite.filter((t) => !t.pass);
  const timeline = session.events
    .map(
      (e) => `<details class="event"><summary><code>${duration(Math.floor((e.at - session.started) / 1000))}</code>
    <small>${esc(e.type)}</small> ${esc(e.label)}</summary>${e.detail ? `<pre>${esc(e.detail)}</pre>` : ''}</details>`,
    )
    .join('');
  dialog(
    'Assessment report',
    `<h2>${esc(session.info.title)}</h2>
    <div class="metrics"><b>${passed}/${suite.length} <small>tests passed</small></b><b>${sum('points')}/${sum('max')} <small>practice points</small></b>
    <b>${duration(r.elapsed)} <small>elapsed</small></b></div>
    <p>${r.runs} test runs · ${r.firstRun == null ? 'No baseline recorded' : 'First run at ' + duration(r.firstRun)} · ${session.messages.length} assistant turns</p>
    ${dims.map((d) => `<div class="grade"><b>${esc(d.label)}</b><b>${d.points} / ${d.max}</b><p>${esc(d.feedback)}</p></div>`).join('')}
    ${
      !r.review
        ? `<p class="muted">Automatic grading covers 70 points. ${session.provider === 'mock' ? 'Connect a model for the remaining 30.' : 'Optional review sends the diff, notes, conversation and results to your provider for the other 30.'}</p>
      ${session.provider !== 'mock' ? '<button id="evaluate">Request independent AI review</button>' : ''}`
        : ''
    }
    <h3>Next practice</h3><p>${problems.length ? 'Reproduce “' + esc(problems[0].name) + '” with the smallest input. Check the violated contract, then retry from a fresh copy.' : !r.dimensions[2].points ? 'Write a new failing test before the next repair.' : 'Repeat the workflow on an unfamiliar repository with the timer on.'}</p>
    ${r.testError ? '<p>' + esc(r.testError) + '</p>' : ''}
    <details class="section" ${problems.length ? 'open' : ''}><summary>Test evidence · ${problems.length} unresolved</summary>${[
      ...r.tests,
    ]
      .sort((a, b) => a.pass - b.pass)
      .map((t, i) => testHTML(t, i, true))
      .join('')}</details>
    <details class="section"><summary>Your patch</summary><pre>${diffHTML(r.diff || 'No changes')}</pre></details>
    <details class="section"><summary>Reference repairs · spoilers</summary>${r.fixes.map((p) => `<h3>${esc(p.issue)}</h3><p>${esc(p.why)}</p><code>${esc(p.file)}</code><pre class="removed">${esc(p.before)}</pre><pre class="added">${esc(p.after)}</pre>`).join('')}</details>
    <details class="section"><summary>Session replay · ${session.events.length} events</summary>${timeline}</details>
    <div class="row"><button id="again">Retry mock</button><a href="/repos.html">All repositories →</a></div>`,
  );
  $('#again').onclick = () => preview(session.info);
  if ($('#evaluate'))
    $('#evaluate').onclick = guard(async function () {
      this.disabled = true;
      this.textContent = 'Evaluating…';
      try {
        session.report = await request('review');
        report();
      } finally {
        this.disabled = false;
        this.textContent = 'Request independent AI review';
      }
    });
}
async function springPanel(mode = 'inspect') {
  const previous = document.querySelector('#live');
  if (!previous) {
    dialog(
      session.info.title,
      `<div id="live">
      <div class="live-tools">
        <button id="webtab" class="active">Application</button>
        <button id="dbtab">Database</button>
        <button id="logtab">Logs</button>
        <div class="grow"></div>
        <a id="separate" target="_blank" rel="noopener" hidden>Open tab ↗</a>
        <button id="rebuild">Rebuild</button>
        <button id="resetData">Reset data</button>
        <button id="stopApp">Stop</button>
      </div>
      <p id="live-state" role="status"></p>
      <iframe id="webapp" title="Running Spring Boot application" sandbox="allow-scripts allow-forms allow-same-origin"></iframe>
      <div id="dbview" hidden></div><pre id="applog" hidden></pre></div>`,
    );
    const views = { webtab: 'webapp', dbtab: 'dbview', logtab: 'applog' };
    for (const [tab, view] of Object.entries(views)) {
      $('#' + tab).onclick = guard(async () => {
        for (const [button, pane] of Object.entries(views)) {
          $('#' + button).classList.toggle('active', button === tab);
          $('#' + pane).hidden = pane !== view;
        }
        if (tab !== 'webtab') await springPanel('inspect');
      });
    }
    $('#rebuild').onclick = guard(() => springPanel('preview'));
    $('#resetData').onclick = guard(() => {
      if (confirm('Restore the seeded preview database? Your code and test history stay intact.'))
        return springPanel('reset');
    });
    $('#stopApp').onclick = guard(() => springPanel('stop'));
    modal.addEventListener(
      'close',
      () => {
        if (!modal.open) modal.replaceChildren();
      },
      { once: true },
    );
  }
  const panel = $('#live');
  const state = $('#live-state');
  if (panel.dataset.busy) return;
  panel.dataset.busy = '1';
  state.textContent =
    mode === 'stop' ? 'Stopping Spring Boot…' : 'Connecting to Spring Boot and ' + databaseLabel() + '…';
  panel.querySelectorAll('button').forEach((b) => (b.disabled = true));
  try {
    await save();
    const data = await request(mode);
    if (data.complete) return location.reload();
    if (!panel.isConnected) return;
    if (data.stopped) {
      modal.close();
      notify('App stopped. Your database is saved.');
      return;
    }
    const url = new URL(data.url);
    if (url.hostname !== '127.0.0.1' || url.protocol !== 'http:') throw Error('Expected a local app.');
    state.textContent = data.stale
      ? 'Running an older build. Rebuild to load your edits.'
      : 'Running · Spring Boot / ' + databaseLabel() + ' · ' + url.host + ' · Database saved per attempt';
    $('#separate').href = url.href;
    $('#separate').hidden = false;
    if ($('#webapp').src !== url.href || mode !== 'inspect') $('#webapp').src = url.href;
    $('#applog').textContent = data.logs || 'No server output.';
    $('#dbview').innerHTML =
      '<div class="row"><b>' +
      databaseLabel() +
      ' · Public schema</b><div class="grow"></div><button id="refreshDb">Refresh rows</button></div>' +
      Object.entries(data.tables)
        .map(([name, rows]) => {
          const keys = Object.keys(rows[0] || {});
          return (
            `<h3>${esc(name)} <small>${rows.length} rows</small></h3>` +
            (rows.length
              ? `<div class="db-scroll"><table><thead><tr>${keys.map((k) => '<th>' + esc(k) + '</th>').join('')}</tr></thead><tbody>${rows.map((row) => '<tr>' + keys.map((k) => '<td>' + esc(row[k]) + '</td>').join('') + '</tr>').join('')}</tbody></table></div>`
              : '<p>No records yet.</p>')
          );
        })
        .join('');
    $('#refreshDb').onclick = guard(() => springPanel('inspect'));
  } catch (err) {
    if (!panel.isConnected) return;
    state.textContent = 'Could not start the application. Check the build output below.';
    $('#webapp').hidden = $('#dbview').hidden = true;
    $('#applog').hidden = false;
    $('#applog').textContent = err.message;
    writeLine(err.message);
  } finally {
    delete panel.dataset.busy;
    panel.querySelectorAll('button').forEach((b) => (b.disabled = false));
  }
}

function storefront() {
  const listings = [
    ['a', 1, 200, 2, 0],
    ['b', 1, 300, 1, 0],
    ['a', 2, 199, 3, 0],
    ['a', 3, 500, 3, 3],
  ];
  let visits = [];
  dialog(
    'Storefront preview',
    `<p>Each visit uses your current code with the same browsing history. Compare the listing snapshot, response and card.</p>
    <div class="row">${['Store A · 1', 'Store B · 1', 'Price · 2', 'Held · 3'].map((label, i) => `<button data-visit="${i}">${label}</button>`).join('')}
    <button id="reset-shop">Reset</button></div><div id="product"></div>`,
  );
  async function visit(i) {
    const [store, sku, cents, stock, reserved] = listings[i];
    if (visits.length >= 30) visits = [];
    visits.push([store, sku]);
    const out = $('#product');
    try {
      await save();
      const { actual, complete } = await request('invoke', { input: { listings, visits } });
      if (complete) return location.reload();
      const item = actual.at(-1);
      out.innerHTML = `<p>Visits · ${visits.map((row) => row.join('/')).join(' → ')}</p>
        <div class="product"><small>STORE ${store.toUpperCase()} / SKU ${sku}</small>
        <h2>${esc(item.card?.price || 'Unavailable')}</h2>
        <button ${item.card?.canBuy ? 'class="primary"' : 'disabled'}>${item.card?.canBuy ? 'Add to cart' : 'Sold out'}</button></div>
        <p>Source · ${cents} cents · ${stock} on hand · ${reserved} reserved</p>
        <b>GET /v2/listings?id=${sku} · X-Store: ${store}</b><pre>${esc(json(item.response))}</pre>`;
      out.querySelector('button').onclick = () => {
        out.querySelector('button').textContent = 'Added to demo cart';
      };
    } catch (err) {
      out.textContent = err.message;
    }
  }
  modal.querySelectorAll('[data-visit]').forEach((b) => (b.onclick = () => visit(Number(b.dataset.visit))));
  $('#reset-shop').onclick = () => {
    visits = [];
    $('#product').textContent = 'Session cleared';
  };
  visit(0);
}
function submit() {
  if (session.report) return report();
  dialog(
    'Submit your patch?',
    `<p>Run all public and hidden checks and lock this attempt for review. Your notes and edits will remain available.</p>
    <p>${changed().length} changed files · ${session.info.hidden} hidden checks</p>
    <button class="primary" id="confirm">Finish and grade</button>`,
  );
  $('#confirm').onclick = guard(async function () {
    submitting = true;
    this.disabled = true;
    this.textContent = 'Grading…';
    try {
      await save();
      await request('submit');
      location.reload();
    } finally {
      submitting = false;
      this.disabled = false;
    }
  });
}
function split(handle, variable, axis, sign, min, max) {
  const layout = $('#layout');
  handle.onpointerdown = (e) => {
    handle.setPointerCapture(e.pointerId);
    const start = e[axis],
      value = parseFloat(getComputedStyle(layout).getPropertyValue(variable));
    handle.onpointermove = (m) =>
      layout.style.setProperty(variable, Math.max(min, Math.min(max, value + (m[axis] - start) * sign)) + 'px');
    handle.onlostpointercapture = () => (handle.onpointermove = null);
  };
}
async function workspace() {
  const ready = loadEditor();
  session = await request('open');
  const { info, provider, report: final } = session;
  revision = session.revision;
  saved = snapshot();
  offset = session.now - Date.now();
  const cached = JSON.parse(localStorage.getItem(key) || 'null');
  if (!final && cached && cached.revision === revision) {
    Object.assign(session, JSON.parse(cached.raw));
    notify('Recovered local edits.');
  }
  root.innerHTML = `<div id="layout" class="${final ? 'locked' : ''}">
  <header class="bar">
    <a class="back" href="/repos.html" title="All mocks">${icon('back')}</a>
    ${btn('toggle-files', icon('split'), 'Toggle explorer')}
    <strong>${esc(info.title)}</strong>
    <span id="save">${final ? 'Submitted' : 'Saved'}</span><div class="grow"></div>
    <span id="clock">${icon('clock')}<time></time></span>
    ${themeButton}${btn('toggle-chat', icon('agent'), 'Toggle assistant')}
    ${final ? '' : btn('run', icon('play') + ' Run tests', 'Run public and custom tests')}
    <button class="primary" id="submit">${final ? 'Report' : 'Submit'}</button>
  </header>
  <aside id="left"><div class="rail-title">INCIDENTS <span>${String(info.issues.length).padStart(2, '0')}</span></div>
    <div id="tickets">${info.issues.map((issue, i) => `<button data-issue="${i}"><code>${number(i)}</code>${esc(issue)}</button>`).join('')}</div>
    ${isSpring(info) && !final ? '<button class="launch-app" id="spring">Launch app ↗</button>' : ''}
    ${info.id === 'marketplace' && !final ? '<button id="shop">Storefront preview ↗</button>' : ''}
    <button id="brief">Read full brief ${icon('next')}</button>
    <div class="rail-title">EXPLORER<span>${info.count}</span></div>
    <label class="search">${icon('search')}<input id="search" placeholder="Search files and code" aria-label="Search files and code"></label>
    <div id="files">${tree(Object.keys(session.files))}</div>
  </aside>
  <div class="resize" id="west"></div>
  <section class="center">
    <div id="tabs"></div><div id="path"></div><div id="editor"></div>
    <div class="resize" id="south"></div>
    <div id="bottom">
      <nav><button data-panel="tests" class="selected">Tests <span id="counts"></span></button>
      <button data-panel="terminal">Terminal</button><button data-panel="diff">Diff <span id="diff-count">${changed().length}</span></button>
      <button data-panel="notes">Notes</button><div class="grow"></div>
      <button id="add" title="Open regression tests">+ Test</button></nav>
      <small id="stale" hidden>Code changed · rerun tests</small>
      <div class="output" id="tests"></div><div class="output" id="terminal" hidden><pre id="log"></pre>
        <form id="shell"><span>$</span><input id="cmd" aria-label="Workspace command" autocomplete="off" spellcheck="false"></form></div>
      <pre class="output" id="diff" hidden></pre>
      <div class="output" id="notes" hidden><textarea id="reason" maxlength="5000" placeholder="Explain what failed, why it failed and how you verified the fix. Include any AI suggestions you rejected." ${final ? 'readonly' : ''}>${esc(session.notes)}</textarea></div>
    </div>
  </section>
  <div class="resize" id="east"></div>
  <aside id="right"><div class="assistant-title">${icon('agent')} AI assistant <div class="grow"></div><small>${provider === 'mock' ? 'Offline' : esc(provider)}</small></div>
    <div id="messages"></div><small id="thinking" hidden>Reviewing your workspace…</small>
    ${
      final
        ? '<p class="muted">Submitted · read only</p>'
        : `<div class="composer"><textarea id="prompt" maxlength="3000" placeholder="Ask about your repository…" aria-label="Ask assistant"></textarea>
    <div><small>${icon('folder')} Repository context</small>${btn('ask', icon('send'), 'Send question')}</div></div>
    <footer>${provider === 'mock' ? 'Offline · no code sent' : 'Asking sends files and results to ' + esc(provider)}</footer>`
    }
  </aside></div>`;
  themeSetup();
  await ready;
  editor = monaco.editor.create($('#editor'), {
    model: null,
    theme: 'lab-' + theme,
    automaticLayout: true,
    minimap: { enabled: false },
    fontSize: 13.5,
    lineHeight: 22,
    padding: { top: 12 },
    scrollBeyondLastLine: false,
    wordWrap: 'on',
    tabSize: 2,
    overviewRulerLanes: 0,
    lineNumbersMinChars: 3,
    renderLineHighlight: 'all',
    fixedOverflowWidgets: true,
    fontFamily: 'SFMono-Regular, Menlo, Consolas, monospace',
    stickyScroll: { enabled: false },
  });
  for (const [file, text] of Object.entries(session.files)) {
    const model = monaco.editor.createModel(
      text,
      file.endsWith('.jsx') ? 'javascript' : undefined,
      monaco.Uri.file('/' + file),
    );
    models.set(file, model);
    model.onDidChangeContent(() => {
      session.files[file] = model.getValue();
      dirty();
    });
  }
  tabs.add('README.md');
  select(isSpring(info) ? Object.keys(session.files).find((f) => f.endsWith('Controller.java')) : 'src/index.js');
  if (saved !== snapshot()) dirty();
  editor.addCommand(
    monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
    guard(() => run()),
  );
  editor.addCommand(
    monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS,
    guard(() => save()),
  );
  $('#search').oninput = search;
  if ($('#spring')) $('#spring').onclick = guard(() => springPanel());
  if ($('#shop')) $('#shop').onclick = storefront;
  $('#brief').onclick = () => select('README.md');
  $('#add').onclick = () => {
    select('tests/regression.json');
    if (final) return;
    const model = editor.getModel();
    if (model.getValue().trim() === '[]') {
      const example = JSON.parse(session.files['tests/public.json'])[0];
      editor.executeEdits('template', [
        { range: model.getFullModelRange(), text: json([{ ...example, name: 'My regression' }]) },
      ]);
      notify('Example inserted. Change the input and expected output to cover a new case.');
    }
  };
  $('#reason').oninput = (e) => {
    session.notes = e.target.value;
    dirty();
  };
  $('#submit').onclick = submit;
  if (!final) {
    $('#run').onclick = guard(() => run());
    $('#ask').onclick = guard(ask);
    $('#prompt').onkeydown = (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        $('#ask').click();
      }
    };
  }
  $('#shell').onsubmit = guard(async (e) => {
    e.preventDefault();
    const text = $('#cmd').value;
    $('#cmd').value = '';
    await command(text);
  });
  writeLine('');
  renderMessages();
  showResults();
  root.onclick = guard(async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.file) select(d.file, Number(d.line));
    if (d.remove) {
      tabs.delete(d.remove);
      if (active === d.remove) select([...tabs].at(-1) || 'README.md');
      else refreshTabs();
    }
    if (d.test != null) await run(Number(d.test));
    if (d.panel) await showPanel(d.panel);
    if (d.question && !final) {
      $('#prompt').value = d.question;
      $('#prompt').focus();
    }
    if (d.proposal && !final) proposal(Number(d.proposal));
    if (d.issue != null)
      dialog(
        info.issues[d.issue],
        `<p>${esc(info.brief)}</p><p>${esc(session.files['README.md'].split('## Public contract')[1].split('## Local development')[0])}</p><p>Keep all other behavior intact. Include regression evidence and root-cause notes.</p>`,
      );
  });
  for (const [button, side] of [
    ['files', 'left'],
    ['chat', 'right'],
  ]) {
    $('#toggle-' + button).onclick = () => {
      const layout = $('#layout');
      layout.classList.remove('show-' + (side === 'left' ? 'right' : 'left'));
      layout.classList.toggle((matchMedia('(max-width: 1000px)').matches ? 'show-' : 'hide-') + side);
    };
  }
  split($('#west'), '--left', 'clientX', 1, 185, 355);
  split($('#east'), '--right', 'clientX', -1, 250, 460);
  split($('#south'), '--bottom', 'clientY', -1, 105, 540);
  function tick() {
    const sec = elapsed();
    $('time').textContent = final ? duration(final.elapsed) : (sec < 0 ? '+' : '') + duration(Math.abs(sec));
    $('#clock').classList.toggle('late', !final && sec < 300);
    if (!final && session.timed && sec <= 0 && !submitting) {
      clearInterval(timer);
      location.reload();
    }
  }
  timer = setInterval(tick, 1000);
  tick();
  if (final) report();
}
(id ? workspace() : library()).catch((err) => {
  root.innerHTML =
    '<div class="loading"><p>' + esc(err.message) + '</p><a href="/repos.html">Back to repository mocks</a></div>';
});
