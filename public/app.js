/* MAANG Interview Lab - front end. LeetCode-style problem workspace. No dependencies. */

const state = {
  status: null,
  problems: [],
  history: [],
  minutes: 'all',
  github: { status: null, repos: [], selected: new Set(), includePrivate: false, forked: false, busy: false, error: '', results: [] },
  roundFilter: 'all',
  levelFilter: 'all',
  company: 'all',
  sort: { key: 'default', dir: 1 },
  customText: null,
  customError: '',
  query: '',
  problem: null,
  session: null,
  language: 'python',
  leftTab: 'description',
  rightTab: 'code',
  resultTab: 'results',
  files: [],
  file: null,
  contents: {},
  dirty: new Set(),
  run: null,
  expanded: new Set(),
  transcript: [],
  pending: false,
  scorecard: null,
  busy: false,
};

const $ = (sel, root = document) => root.querySelector(sel);

const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value !== null && value !== undefined && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
};

const esc = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LEVEL_LABEL = { entry: 'Entry', mid: 'Mid', senior: 'Senior' };
const LANG_CLASS = { python: 'python', js: 'js', java: 'java', cpp: 'cpp' };
const ROUNDS = ['ownership', 'project', 'dsa', 'design', 'behavioral', 'debug'];

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'content-type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `request failed (${response.status})`);
  return data;
}

function toast(message, kind = '') {
  const node = el('div', { class: `toast ${kind}`, text: message });
  $('#toasts').append(node);
  setTimeout(() => node.remove(), kind === 'err' ? 6000 : 2800);
}

/* --------------------------------------------------------------- highlight */
const KEYWORDS = {
  python: new Set(
    'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False self'.split(' '),
  ),
  js: new Set(
    'async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return super switch this throw try typeof var void while with yield null true false undefined'.split(' '),
  ),
  java: new Set(
    'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw throws transient try void volatile while true false null var record'.split(' '),
  ),
  cpp: new Set(
    'auto bool break case catch char class const constexpr continue default delete do double else enum explicit extern false float for friend if include inline int long mutable namespace new noexcept nullptr operator private protected public return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while std string vector map set unordered_map unordered_set unique_ptr make_unique make_shared size_t uint64_t int64_t'.split(' '),
  ),
};

const TYPES = new Set('String int long double float char boolean void List Map Set Object Integer Long Double Boolean Json Math System Exception RuntimeError ValueError'.split(' '));

function escHtml(text) {
  return String(text ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
}

function hl(code, lang) {
  const kws = KEYWORDS[lang] || KEYWORDS.python;
  const lineComment = lang === 'python' ? '#' : '//';
  const out = [];
  let i = 0;
  const n = code.length;
  const wrap = (cls, text) => `<span class="tok-${cls}">${escHtml(text)}</span>`;

  while (i < n) {
    const c = code[i];
    if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out.push(wrap('com', code.slice(i, stop)));
      i = stop;
      continue;
    }
    if (code.startsWith(lineComment, i)) {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      out.push(wrap('com', code.slice(i, stop)));
      i = stop;
      continue;
    }
    if (lang === 'python' && (code.startsWith('"""', i) || code.startsWith("'''", i))) {
      const quote = code.slice(i, i + 3);
      const end = code.indexOf(quote, i + 3);
      const stop = end === -1 ? n : end + 3;
      out.push(wrap('str', code.slice(i, stop)));
      i = stop;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n) {
        if (code[j] === '\\') {
          j += 2;
          continue;
        }
        if (code[j] === c) {
          j += 1;
          break;
        }
        if (code[j] === '\n' && c !== '`') break;
        j += 1;
      }
      out.push(wrap('str', code.slice(i, j)));
      i = j;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < n && /[0-9a-fA-FxX._]/.test(code[j])) j += 1;
      out.push(wrap('num', code.slice(i, j)));
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$]/.test(code[j])) j += 1;
      const word = code.slice(i, j);
      let cls = null;
      if (kws.has(word)) cls = 'kw';
      else if (TYPES.has(word) || /^[A-Z][a-z]/.test(word)) cls = 'type';
      else if (code[j] === '(') cls = 'fn';
      out.push(cls ? wrap(cls, word) : escHtml(word));
      i = j;
      continue;
    }
    out.push(escHtml(c));
    i += 1;
  }
  return out.join('');
}

/* ------------------------------------------------------------------ markdown */
function md(text) {
  const lines = String(text ?? '').split('\n');
  const out = [];
  let index = 0;
  const inline = (s) =>
    esc(s)
      .replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\s)\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');

  while (index < lines.length) {
    const line = lines[index];
    if (/^```/.test(line)) {
      const body = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index])) body.push(lines[index++]);
      index += 1;
      out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1] || '')) {
      const header = line.split('|').slice(1, -1).map((c) => c.trim());
      index += 2;
      const rows = [];
      while (index < lines.length && /^\s*\|.*\|\s*$/.test(lines[index])) {
        rows.push(lines[index].split('|').slice(1, -1).map((c) => c.trim()));
        index += 1;
      }
      out.push(
        `<table><thead><tr>${header.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      );
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = Math.min(4, heading[1].length);
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) items.push(`<li>${inline(lines[index++].replace(/^\s*[-*]\s+/, ''))}</li>`);
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) items.push(`<li>${inline(lines[index++].replace(/^\s*\d+\.\s+/, ''))}</li>`);
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      const body = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) body.push(lines[index++].replace(/^\s*>\s?/, ''));
      out.push(`<blockquote>${inline(body.join(' '))}</blockquote>`);
      continue;
    }
    if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) {
      out.push('<hr />');
      index += 1;
      continue;
    }
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const paragraph = [];
    while (index < lines.length && lines[index].trim() && !/^(#{1,4}\s|```|\s*[-*]\s|\s*\d+\.\s|\s*\|)/.test(lines[index])) paragraph.push(lines[index++]);
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  return out.join('\n');
}

/* ------------------------------------------------------------- problem list */
const LEVEL_ORDER = { entry: 1, mid: 2, senior: 3 };
const STATUS_ORDER = { solved: 0, attempted: 1, todo: 2 };

function sortProblems(list) {
  const { key, dir } = state.sort;
  if (key === 'default') return list;
  const value = (problem) => {
    if (key === 'title') return problem.title.toLowerCase();
    if (key === 'round') return problem.round;
    if (key === 'level') return LEVEL_ORDER[problem.level] ?? 9;
    if (key === 'time') return problem.timeBudgetMin;
    if (key === 'cases') return problem.caseCount || 0;
    if (key === 'status') return STATUS_ORDER[problem.status] ?? 9;
    return 0;
  };
  return [...list].sort((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left < right) return -dir;
    if (left > right) return dir;
    return a.title.localeCompare(b.title);
  });
}

function sortHeader(key, label, extraClass = '') {
  const active = state.sort.key === key;
  const arrow = active ? (state.sort.dir === 1 ? ' ↑' : ' ↓') : '';
  return el('th', {
    class: `th-sort ${extraClass} ${active ? 'active' : ''}`.trim(),
    text: `${label}${arrow}`,
    onclick: () => {
      state.sort = { key, dir: active && state.sort.dir === 1 ? -1 : 1 };
      renderList();
    },
  });
}

function companyRow() {
  const companies = [...new Set(state.problems.flatMap((problem) => problem.companies || []))].sort();
  if (!companies.length) return el('div', { class: 'filter-row subtle', hidden: true });
  return el(
    'div',
    { class: 'filter-row subtle' },
    el('span', { class: 'filter-label', text: 'Company' }),
    el('button', {
      class: `chip small ${state.company === 'all' ? 'active' : ''}`,
      text: 'Any',
      onclick: () => {
        state.company = 'all';
        renderList();
      },
    }),
    companies.map((name) =>
      el('button', {
        class: `chip small ${state.company === name ? 'active' : ''}`,
        text: name,
        onclick: () => {
          state.company = state.company === name ? 'all' : name;
          renderList();
        },
      }),
    ),
  );
}

const roundNames = { ownership: 'Your projects', project: 'Project', dsa: 'DSA', design: 'System design', behavioral: 'Behavioral', debug: 'Debugging' };

function showHistory() {
  const rows = state.history.map((attempt) => {
    const task = state.problems.find((p) => p.id === attempt.taskId);
    const result = attempt.offline ? attempt.lastVerdict || 'Unscored'
      : attempt.overall != null ? attempt.overall.toFixed(2) + ' / 5' : attempt.lastVerdict || 'In progress';
    return el('article', { class: 'attempt' },
      el('strong', { text: task?.title || attempt.taskId }),
      el('small', { text: [new Date(attempt.updatedAt).toLocaleString(), attempt.language === 'none' ? 'Discussion' : attempt.language, result].join(' · ') }),
      attempt.nextStep && el('p', { text: attempt.nextStep }),
      el('a', { href: '#/session/' + attempt.id, onclick: closeModal, text: 'Open attempt →' }),
      attempt.hasReport && el('button', { class: 'btn quiet small', text: 'Scorecard', onclick: async () => {
        try {
          const { session } = await api('/api/sessions/' + attempt.id);
          renderScorecard(session.scorecard, session.id);
        } catch (err) { toast(err.message, 'err'); }
      } }),
    );
  });
  openModal('Practice history', el('div', {}, rows.length ? rows : 'Your attempts and feedback will appear here after your first round.'));
}

function practiceOverview(problems) {
  const completed = state.problems.filter(p => p.status === 'solved').length;
  const total = state.problems.length;
  const resume = state.history.find(a => !a.accepted && !a.hasReport && problems.some(p => p.id === a.taskId));
  const next = problems.find(p => p.id === resume?.taskId) || problems.find(p => p.status === 'todo') || problems[0];
  return el('section', { class: 'overview' },
    el('div', { class: 'feature' },
      el('small', { text: resume ? 'Continue practicing' : next?.attempts ? 'Revisit a round' : 'Suggested round' }),
      el('h1', { text: next?.title || 'No matching rounds' }),
      next && el('p', { text: [roundNames[next.round], LEVEL_LABEL[next.level], next.timeBudgetMin + ' min'].join('   ·   ') }),
      next ? el('a', { class: 'launch', href: resume ? '#/session/' + resume.id : '#/p/' + next.id,
        text: resume ? 'Resume round   →' : next.attempts ? 'Open round   →' : 'Start round   →' })
        : el('button', { class: 'launch', text: 'Clear filters', onclick: clearFilters })),
    el('div', { class: 'progress-line' },
      el('div', { class: 'progress-heading' }, el('strong', { text: 'Your progress' }), el('button', { onclick: showHistory, text: 'History ↗' })),
      el('div', { class: 'progress-detail' },
        el('div', { class: 'ring', style: '--pct:' + (100 * completed / (total || 1)) + '%' },
          el('strong', { text: completed + ' / ' + total })),
        el('div', { class: 'breakdown' }, ROUNDS.map(round => {
          const items = state.problems.filter(p => p.round === round);
          return el('div', {}, roundNames[round], el('b', { text: items.filter(p => p.status === 'solved').length + ' / ' + items.length }));
        }))),
      el('small', { text: 'Accepted solutions and scored discussions' })),
  );
}

/* ------------------------------------------------------- GitHub import flow */
async function openImportPanel() {
  if (!state.github.status) {
    try {
      state.github.status = await api('/api/github/status');
    } catch (err) {
      toast(err.message, 'err');
      return;
    }
  }
  const status = state.github.status;
  const body = el('div', {}, renderImportPanel(status));
  openModal('Import from GitHub', body);
  const foot = $('#modalFoot');
  foot.replaceChildren(
    el('button', { class: 'btn quiet', text: 'Close', onclick: closeModal }),
    el('button', {
      class: 'btn',
      text: 'Import selected',
      onclick: () => importSelected(body),
    }),
  );
  if (status.configured && !state.github.repos.length) await loadGitHubRepos(body);
}

function renderImportPanel(status) {
  const box = el('div', { class: 'gh-panel' });
  const gh = state.github;

  if (!status.configured) {
    box.append(
      el('div', { class: 'gh-setup' },
        el('h3', { text: 'Connect your GitHub account' }),
        el('p', { text: status.hint }),
        el('pre', { class: 'gh-code', text: 'GITHUB_TOKEN=ghp_your_token_here\nGITHUB_USER=your-handle' }),
        el('p', { class: 'hint', text: 'Create a token at github.com/settings/tokens with the repo scope (read-only is enough). Then restart node src/cli.js serve. Your token stays on this machine and is never sent to the model.' }),
        el('button', { class: 'btn quiet small', text: 'Check again', onclick: async (event) => {
          try {
            state.github.status = await api('/api/github/status');
            const fresh = renderImportPanel(state.github.status);
            event.target.closest('.gh-panel').replaceWith(fresh);
          } catch (err) { toast(err.message, 'err'); }
        } }),
      ),
    );
    return box;
  }

  box.append(
    el('div', { class: 'gh-toolbar' },
      el('span', { class: 'gh-who', text: status.authenticated ? `Connected: ${status.user || 'your account'}` : `Public only: ${status.user || 'not configured'}` }),
      el('label', { class: 'gh-toggle' },
        el('input', { type: 'checkbox', checked: state.draftPrivate === true, onchange: (event) => { state.draftPrivate = event.target.checked; } }),
        ' show private repos',
      ),
      el('label', { class: 'gh-toggle' },
        el('input', { type: 'checkbox', checked: state.github.forked === true, onchange: async (event) => { state.github.forked = event.target.checked; await loadGitHubRepos(box); } }),
        ' include forks',
      ),
      el('span', { style: 'flex:1' }),
      el('button', { class: 'btn quiet small', text: 'Reload', onclick: () => loadGitHubRepos(box) }),
    ),
    el('div', { class: 'gh-privacy', text: 'Imported code excerpts (README, manifests, up to 9 source files, commit subjects) are sent to your configured model provider for analysis. Nothing else leaves this machine.' }),
  );

  const list = el('div', { class: 'gh-list' });
  if (gh.busy) list.append(el('div', { class: 'gh-empty', text: 'Reading repositories from GitHub…' }));
  else if (!gh.repos.length) list.append(el('div', { class: 'gh-empty', text: 'No repositories returned. Check the token scope, or tick "include forks".' }));
  else {
    for (const repo of gh.repos) {
      const checked = gh.selected.has(repo.full) || repo.imported;
      list.append(
        el('label', { class: `gh-repo ${repo.imported ? 'imported' : ''}` },
          el('input', {
            type: 'checkbox',
            checked,
            disabled: repo.imported ? true : undefined,
            onchange: (event) => {
              if (event.target.checked) gh.selected.add(repo.full);
              else gh.selected.delete(repo.full);
              const counter = $('#ghCount');
              if (counter) counter.textContent = String(gh.selected.size);
            },
          }),
          el('span', { class: 'gh-name', text: repo.full }),
          repo.private ? el('span', { class: 'tag soft', text: 'private' }) : null,
          repo.fork ? el('span', { class: 'tag soft', text: 'fork' }) : null,
          repo.imported ? el('span', { class: 'tag score', text: 'imported' }) : null,
          el('span', { class: 'gh-meta', text: [repo.language, repo.stars ? `★ ${repo.stars}` : null, String(repo.pushedAt || '').slice(0, 10)].filter(Boolean).join(' · ') }),
          el('span', { class: 'gh-desc', text: repo.description || '' }),
        ),
      );
    }
  }
  box.append(list);

  if (gh.error) box.append(el('div', { class: 'custom-error', text: gh.error }));
  if (gh.results.length) {
    const results = el('div', { class: 'gh-results' });
    for (const result of gh.results) {
      results.append(
        el('div', { class: `gh-result ${result.ok ? 'ok' : 'bad'}` },
          el('strong', { text: result.full }),
          el('span', { text: result.ok ? ` imported · ${result.project?.questionCount || 0} questions prepared${result.project?.offline ? ' (offline analysis)' : ''}` : ` ${result.error}` }),
        ),
      );
    }
    box.append(results);
  }

  box.append(
    el('div', { class: 'gh-footer' },
      el('span', { class: 'gh-count', text: 'Selected: ' }),
      el('b', { id: 'ghCount', text: String(gh.selected.size) }),
      el('span', { text: ' — each import reads the repo and analyses it with the model, so it takes a few seconds.' }),
    ),
  );
  return box;
}

async function loadGitHubRepos(box) {
  const gh = state.github;
  gh.busy = true;
  gh.error = '';
  if (box) box.replaceChildren(renderImportPanel(gh.status));
  try {
    const query = new URLSearchParams();
    if (gh.forked) query.set('forks', '1');
    if (state.draftPrivate) query.set('private', '1');
    const data = await api(`/api/github/repos${query.toString() ? `?${query}` : ''}`);
    gh.repos = data.repos || [];
  } catch (err) {
    gh.error = err.message;
  } finally {
    gh.busy = false;
    if (box) box.replaceChildren(renderImportPanel(gh.status));
  }
}

async function importSelected(body) {
  const gh = state.github;
  const repos = [...gh.selected];
  if (!repos.length) {
    toast('Select at least one repository');
    return;
  }
  gh.busy = true;
  gh.results = [];
  if (body) body.replaceChildren(renderImportPanel(gh.status));
  try {
    const data = await api('/api/github/import', { method: 'POST', body: { repos, includePrivate: state.draftPrivate === true } });
    gh.results = data.results || [];
    gh.selected.clear();
    const importedIds = new Set((data.imports || []).map((item) => item.id));
    state.github.status = { ...gh.status, imports: data.imports || [] };
    gh.repos = gh.repos.map((repo) => ({ ...repo, imported: repo.imported || gh.results.some((result) => result.ok && result.full === repo.full) }));
    const { repos: fresh } = await api('/api/repos');
    state.problems = fresh;
    toast(`Imported ${gh.results.filter((result) => result.ok).length} of ${repos.length}`);
    renderList();
    if (body) body.replaceChildren(renderImportPanel(gh.status));
    openImportPanel();
  } catch (err) {
    gh.error = err.message;
    if (body) body.replaceChildren(renderImportPanel(gh.status));
  } finally {
    gh.busy = false;
  }
}

function clearFilters() {
  Object.assign(state, { query: '', roundFilter: 'all', levelFilter: 'all', company: 'all', minutes: 'all' });
  renderList();
}

function renderList() {
  stopTimer();
  $('#scoreBtn').hidden = true;
  $('#homeBtn').hidden = true;
  $('#timerPill').hidden = true;
  $('#crumbs').replaceChildren();

  const needle = state.query.trim().toLowerCase();
  const filtered = state.problems.filter((problem) => {
    if (state.roundFilter !== 'all' && problem.round !== state.roundFilter) return false;
    if (state.levelFilter !== 'all' && problem.level !== state.levelFilter) return false;
    if (state.company !== 'all' && !(problem.companies || []).includes(state.company)) return false;
    if (state.minutes !== 'all' && problem.timeBudgetMin > Number(state.minutes)) return false;
    if (!needle) return true;
    // like LeetCode's search: title, slug, topic tags and company tags
    return `${problem.id} ${problem.title} ${(problem.tags || []).join(' ')} ${(problem.companies || []).join(' ')}`
      .toLowerCase()
      .includes(needle);
  });
  const problems = sortProblems(filtered);

  const statusIcon = (status) => (status === 'solved' ? '✓' : status === 'attempted' ? '◔' : '');

  $('#view').replaceChildren(
    el(
      'div',
      { class: 'problems' },
      el(
        'div',
        { class: 'problems-inner' },
        practiceOverview(problems),
        el('div', { class: 'problems-head' },
          el('button', { class: 'btn ghost small gh-import-btn', text: '＋ Import from GitHub', onclick: openImportPanel }),
          el('h2', { text: 'Practice library' }),
          el('span', { text: String(problems.length) }),
          el('button', { class: 'reset', text: 'Reset filters', onclick: clearFilters }),
          el('select', { class: 'duration', 'aria-label': 'Maximum duration', onchange: e => { state.minutes = e.target.value; renderList(); } },
            ['all', '30', '45', '60', '75'].map(value => el('option', { value, selected: state.minutes === value, text: value === 'all' ? 'Any duration' : 'Up to ' + value + ' min' }))),
        ),
        el(
          'div',
          { class: 'filter-row' },
          el('button', {
            class: `chip ${state.roundFilter === 'all' ? 'active' : ''}`,
            text: 'All rounds',
            onclick: () => {
              state.roundFilter = 'all';
              renderList();
            },
          }),
          ROUNDS.filter((round) => state.problems.some((p) => p.round === round)).map((round) =>
            el('button', {
              class: `chip ${state.roundFilter === round ? 'active' : ''}`,
              text: `${roundNames[round]} (${state.problems.filter((p) => p.round === round).length})`,
              onclick: () => {
                state.roundFilter = round;
                renderList();
              },
            }),
          ),
          el('span', { style: 'width:12px' }),
          ['entry', 'mid', 'senior'].map((level) =>
            el('button', {
              class: `chip ${state.levelFilter === level ? 'active' : ''}`,
              text: `${LEVEL_LABEL[level]} (${state.problems.filter((p) => p.level === level).length})`,
              onclick: () => {
                state.levelFilter = state.levelFilter === level ? 'all' : level;
                renderList();
              },
            }),
          ),
          el('span', { class: 'grow' }),
          el('input', {
            class: 'filter-input',
            placeholder: 'Search problems…',
            value: state.query,
            oninput: (event) => {
              state.query = event.target.value;
              renderList();
              const input = $('.filter-input');
              if (input) {
                input.focus();
                input.setSelectionRange(input.value.length, input.value.length);
              }
            },
          }),
        ),
        el('details', { class: 'companies', open: state.company !== 'all' }, el('summary', { text: 'Company  ·  ' + (state.company === 'all' ? 'Any' : state.company) }), companyRow()),
        el(
          'table',
          { class: 'lc-table' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { class: 'col-status', text: '' }),
              sortHeader('title', 'Title'),
              sortHeader('round', 'Round'),
              sortHeader('level', 'Level'),
              sortHeader('cases', 'Cases', 'col-num'),
              sortHeader('time', 'Time', 'col-num'),
              sortHeader('status', 'Status'),
            ),
          ),
          el(
            'tbody',
            {},
            problems.length
              ? problems.map((problem) =>
                  el(
                    'tr',
                    { onclick: () => navigate(`#/p/${problem.id}`) },
                    el('td', { class: 'col-status' }, el('span', { class: `status-dot ${problem.status}`, text: statusIcon(problem.status) })),
                    el('td', { class: 'col-title', 'data-summary': [roundNames[problem.round], problem.lastVerdict || (problem.status === 'solved' ? 'Scored' : problem.attempts ? 'In progress' : '')].filter(Boolean).join(' · ') }, el('a', { href: '#/p/' + problem.id, text: problem.title }), el('span', { class: 'sub', text: problem.tags.slice(0, 3).join('  ·  ') })),
                    el('td', {}, el('span', { class: 'tag round', text: roundNames[problem.round] })),
                    el('td', {}, el('span', { class: `tag level-${problem.level}`, text: LEVEL_LABEL[problem.level] })),
                    el('td', { class: 'col-num', text: problem.caseCount ? String(problem.caseCount) : '—' }),
                    el('td', { class: 'col-num', text: problem.timeBudgetMin + ' min' }),
                    el(
                      'td',
                      {},
                      problem.lastVerdict
                        ? el('span', {
                            class: 'tag',
                            style: `color:${problem.lastVerdict === 'Accepted' ? 'var(--green)' : 'var(--red)'}`,
                            text: problem.lastVerdict,
                          })
                        : el('span', { style: 'color:var(--dim);font-size:12px', text: problem.status === 'solved' ? 'Scored' : problem.attempts ? 'In progress' : 'Not started' }),
                    ),
                  ),
                )
              : el('tr', {}, el('td', { colspan: '7' }, el('div', { class: 'empty', text: 'No problems match those filters.' }))),
          ),
        ),
      ),
    ),
  );
}

/* ---------------------------------------------------------------- solve page */
// A language switch or a navigation starts a chain of awaits (session create, file
// loads). If the user clicks again mid-flight, the older chain must not be allowed to
// overwrite the newer view — hence the tokens.
let navToken = 0;

async function openProblem(problemId, { sessionId = null } = {}) {
  const token = ++navToken;
  // hydrateSession re-reads the workspace from disk, so flush pending keystrokes first
  await saveCurrentFile();
  if (token !== navToken) return;
  const repo = await api(`/api/repos/${problemId}`);
  if (token !== navToken) return;
  if (state.problem?.task?.id !== repo.task.id) {
    state.customText = null;
    state.customError = '';
  }
  state.problem = repo;
  const languages = repo.task.languages || [];
  const remembered = localStorage.getItem(`lab.lang.${problemId}`);
  const language = languages.includes(remembered) ? remembered : languages[0] || 'none';
  state.language = language;

  let payload;
  if (sessionId) {
    payload = await api(`/api/sessions/${sessionId}`);
  } else {
    const candidates = (repo.attempts || []).filter((a) => a.language === language);
    const pick = candidates[0];
    payload = pick
      ? await api(`/api/sessions/${pick.id}`)
      : await api('/api/sessions', { method: 'POST', body: { taskId: problemId, language } });
  }

  if (token !== navToken) return;
  state.language = payload.session.language;
  await hydrateSession(payload, payload.opening);
  if (token !== navToken) return;
  state.leftTab = 'description';
  state.rightTab = languages.length ? 'code' : 'review';
  state.resultTab = 'results';
  state.run = payload.session.tests || null;
  renderSolve();
}

async function hydrateSession(payload, opening) {
  state.session = payload.session;
  state.files = payload.files || [];
  state.transcript = payload.transcript || [];
  state.scorecard = payload.session.scorecard || null;
  state.dirty = new Set();
  state.file = state.files.find((f) => !/^(adapter|main)\./i.test(f)) || state.files[0] || null;
  state.contents = {};
  await loadContents();
  if (state.session.id !== payload.session.id) return;
  if (opening && !state.transcript.some((m) => m.kind === 'opening')) {
    state.transcript.push({ role: 'interviewer', kind: 'opening', content: opening });
  }
}

async function loadContents() {
  const session = state.session;
  if (!session || !state.files.length) return;
  const loaded = await Promise.all(
    state.files.map(async (file) => {
      const data = await api(`/api/sessions/${session.id}/file?path=${encodeURIComponent(file)}`);
      return [file, data.content ?? ''];
    }),
  );
  if (state.session.id === session.id) state.contents = Object.fromEntries(loaded);
}

function renderSolve() {
  const problem = state.problem;
  const task = problem.task;
  const session = state.session;
  const codable = state.files.length > 0;

  $('#scoreBtn').hidden = false;
  $('#homeBtn').hidden = false;
  $('#timerPill').hidden = true;
  $('#crumbs').replaceChildren(
    el('a', { href: '#/', text: 'Problems' }),
    el('span', { class: 'sep', text: '/' }),
    el('strong', { text: task.id }),
  );

  const view = $('#view');
  view.replaceChildren(
    el(
      'div',
      { class: 'solve' },
      leftPane(problem, task, session),
      rightPane(problem, task, session, codable),
    ),
  );

  if (codable && state.rightTab === 'code') wireEditor();
  if (state.rightTab === 'review') scrollChatToEnd();
  startTimer();
}

function leftPane(problem, task, session) {
  if (state.leftTab === 'testcases' && !(problem.visibleCases || []).length) state.leftTab = 'description';

  const tabs = el(
    'div',
    { class: 'pane-tabs' },
    tab('description', 'Description', 0),
    (problem.visibleCases || []).length ? tab('testcases', 'Test cases', problem.visibleCases.length) : null,
    state.files.length > 0 && tab('submissions', 'Submissions', (session.submissions || []).length),
  );

  let body;
  if (state.leftTab === 'testcases') body = testcasePane(problem);
  else if (state.leftTab === 'submissions') body = submissionsPane(session);
  else body = descriptionPane(problem, task, session);

  return el('div', { class: 'solve-left' }, tabs, el('div', { class: 'pane-body' }, body));
}

function tab(id, label, count) {
  return el(
    'button',
    {
      class: `pane-tab ${state.leftTab === id ? 'active' : ''}`,
      onclick: () => {
        state.leftTab = id;
        renderSolve();
      },
    },
    label,
    count ? el('span', { class: 'count', text: String(count) }) : null,
  );
}

function descriptionPane(problem, task, session) {
  const accepted = Boolean(session.accepted);
  return el(
    'div',
    { class: 'problem-doc' },
    el(
      'div',
      { class: 'problem-title-row' },
      el('h1', { text: task.title }),
      el('span', { class: `tag level-${task.level}`, text: LEVEL_LABEL[task.level] }),
      el('span', { class: 'tag round', text: roundNames[task.round] }),
      accepted ? el('span', { class: 'tag score', text: '✓ Accepted' }) : null,
    ),
    el('div', { class: 'spec-pane', style: 'border:none;padding:0;max-height:none', html: md(problem.spec.replace(/^# [^\n]+\n/, '')) }),
  );
}

function testcasePane(problem) {
  const cases = problem.visibleCases || [];
  if (!cases.length) return el('div', { class: 'empty', text: 'This round is a discussion; there are no test cases.' });

  return el(
    'div',
    { class: 'testcase-list' },
    customCaseBlock(problem),
    cases.map((testCase, index) => {
      const input = describeInput(testCase);
      const expected = describeExpected(testCase);
      return el(
        'div',
        { class: 'testcase' },
        el(
          'div',
          { class: 'testcase-head' },
          el('span', { text: `Case ${index + 1}` }),
          el('span', { class: 'badge-visible', text: 'visible' }),
          el('span', { style: 'flex:1' }),
          el('span', { style: 'font-weight:400;color:var(--muted);font-size:11.5px', text: testCase.name || testCase.id }),
        ),
        el(
          'div',
          { class: 'testcase-body' },
          el('div', { class: 'kv' }, el('span', { class: 'k', text: 'input' }), el('span', { class: 'v', text: JSON.stringify(input, null, 1) })),
          el('div', { class: 'kv' }, el('span', { class: 'k', text: 'expected' }), el('span', { class: 'v', text: expected === null ? '—' : JSON.stringify(expected, null, 1) })),
        ),
      );
    }),
  );
}

function customCaseBlock(problem) {
  const seed = problem.visibleCases?.[0];
  if (state.customText === null) {
    state.customText = seed ? JSON.stringify(describeInput(seed), null, 2) : '{\n  "op": "getName",\n  "args": {}\n}';
  }
  const textarea = el('textarea', {
    class: 'custom-input',
    spellcheck: 'false',
    oninput: (event) => {
      state.customText = event.target.value;
      state.customError = '';
    },
  });
  textarea.value = state.customText;

  return el(
    'div',
    { class: 'custom-case' },
    el('div', { class: 'custom-head' }, el('span', { text: 'Custom input' }), el('span', { class: 'badge-visible', text: 'your own case' })),
    el('div', { class: 'custom-help', text: 'Same shape as a sample: { "op", "args" } for one call or { "steps": [...] }. Add "expect" to check a value, leave it out to just see the output.' }),
    textarea,
    state.customError ? el('div', { class: 'custom-error', text: state.customError }) : null,
    el(
      'div',
      { class: 'custom-actions' },
      el('button', { class: 'btn quiet small', text: 'Use sample 1', onclick: () => { state.customText = seed ? JSON.stringify(describeInput(seed), null, 2) : state.customText; state.customError = ''; renderSolve(); } }),
      el('span', { style: 'flex:1' }),
      el('button', { class: 'btn small btn-custom-run', text: '▷ Run custom case', onclick: runCustomCase }),
    ),
  );
}

async function runCustomCase() {
  if (state.busy || !state.session) return;
  let payload;
  try {
    payload = JSON.parse(state.customText || '{}');
  } catch (err) {
    state.customError = `not valid JSON: ${err.message}`;
    renderSolve();
    return;
  }
  try {
    state.busy = true;
    state.customError = '';
    if (!(await saveCurrentFile())) return;
    const run = await api(`/api/sessions/${state.session.id}/test`, { method: 'POST', body: { mode: 'custom', case: payload } });
    state.run = run;
    state.session = run.session || state.session;
    state.expanded = new Set((run.results || []).map((result) => result.id));
    state.resultTab = 'results';
    state.leftTab = 'testcases';
    renderSolve();
    toast(`custom case: ${run.verdict}`);
  } catch (err) {
    state.customError = err.message;
    renderSolve();
  } finally {
    state.busy = false;
  }
}

function describeInput(testCase) {
  const mode = testCase.mode || 'call';
  if (mode === 'steps') return { steps: testCase.steps || [] };
  if (mode === 'concurrency') return { threads: testCase.threads, iterations: testCase.iterations, op: testCase.op, args: testCase.args || {}, then: testCase.then || [] };
  if (mode === 'aggregate') return { op: testCase.op, args: testCase.args || {}, count: testCase.count, setup: testCase.setup || [] };
  return { op: testCase.op, args: testCase.args || {} };
}

function describeExpected(testCase) {
  if ('expect' in testCase) return testCase.expect;
  if ('expectShape' in testCase) return { shape: testCase.expectShape };
  if ('expectApprox' in testCase) return { approx: testCase.expectApprox };
  if ('expectError' in testCase) return { raises: testCase.expectError || 'any error' };
  if ('expectSameAs' in testCase) return { sameAs: testCase.expectSameAs };
  if ('expectContains' in testCase) return { contains: testCase.expectContains };
  if ('expectAny' in testCase) return { oneOf: testCase.expectAny };
  if (testCase.mode === 'aggregate') return { properties: testCase.assert || [] };
  if (testCase.mode === 'steps') return { perStep: (testCase.steps || []).map((s) => describeExpected(s)) };
  return null;
}

function submissionsPane(session) {
  const submissions = session.submissions || [];
  if (!submissions.length) {
    return el('div', { class: 'empty', text: 'No submissions yet. Run the sample cases, then Submit to see a verdict here.' });
  }
  return el(
    'div',
    { class: 'submissions' },
    session.accepted ? el('div', { class: 'tag score', style: 'display:inline-block;margin-bottom:12px', text: '✓ Solved' }) : null,
    submissions.map((submission, index) =>
      el(
        'div',
        {
          class: 'attempt-row clickable',
          title: 'open the code you submitted',
          onclick: () => openSubmission(index),
        },
        el('span', { class: `sub-verdict ${String(submission.verdict).replace(/\s+/g, '-')}`, text: submission.verdict }),
        el('span', { style: 'color:var(--muted)', text: `${submission.summary?.pass ?? 0}/${submission.summary?.total ?? 0} cases` }),
        submission.memoryKb ? el('span', { style: 'color:var(--dim);font-size:11.5px', text: `${Math.round(submission.memoryKb / 1024)} MB` }) : null,
        el('span', { class: 'when', text: `${submission.language} · ${String(submission.at).slice(5, 16).replace('T', ' ')}` }),
        submission.codeFiles ? el('span', { class: 'chev', text: '›' }) : null,
      ),
    ),
  );
}

/* ------------------------------------------------------- submission inspector */
function diffLines(before, after) {
  const left = String(before ?? '').split('\n');
  const right = String(after ?? '').split('\n');
  const rows = left.length;
  const cols = right.length;
  // classic LCS table, capped so a pathological file cannot freeze the tab
  if (rows * cols > 400000) {
    return [
      ...left.map((line) => ({ kind: 'del', text: line })),
      ...right.map((line) => ({ kind: 'add', text: line })),
    ];
  }
  const table = Array.from({ length: rows + 1 }, () => new Uint32Array(cols + 1));
  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (left[i] === right[j]) {
      out.push({ kind: 'same', text: left[i] });
      i += 1;
      j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      out.push({ kind: 'del', text: left[i] });
      i += 1;
    } else {
      out.push({ kind: 'add', text: right[j] });
      j += 1;
    }
  }
  while (i < rows) out.push({ kind: 'del', text: left[i++] });
  while (j < cols) out.push({ kind: 'add', text: right[j++] });
  return out;
}

function codeBlock(path, content, note = '') {
  const head = el(
    'div',
    { class: 'sub-file-head' },
    el('span', { class: 'path', text: path }),
    note ? el('span', { class: 'diff-count', text: note }) : null,
  );
  const pre = el('pre', { class: 'sub-file-code' });
  pre.innerHTML = hl(content || '', state.language === 'js' ? 'js' : state.language);
  return el('div', { class: 'sub-file' }, head, pre);
}

function diffBlock(path, before, after) {
  const rows = diffLines(before, after);
  const changed = rows.filter((row) => row.kind !== 'same').length;
  const body = el(
    'div',
    { class: 'diff' },
    rows.map((row) =>
      el('div', { class: `diff-line ${row.kind}` }, el('span', { class: 'sign', text: row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ' ' }), el('span', { class: 'code', text: row.text || ' ' })),
    ),
  );
  return el(
    'div',
    { class: 'sub-file' },
    el('div', { class: 'sub-file-head' }, el('span', { class: 'path', text: path }), el('span', { class: 'diff-count', text: changed ? `${changed} changed line${changed === 1 ? '' : 's'}` : 'unchanged' })),
    body,
  );
}

async function openSubmission(index) {
  try {
    const found = await api(`/api/sessions/${state.session.id}/submissions/${index}`);
    const previous = index + 1 < (state.session.submissions || []).length
      ? await api(`/api/sessions/${state.session.id}/submissions/${index + 1}`).catch(() => null)
      : null;
    const entry = found.entry;
    const body = el('div', {});
    body.append(
      el(
        'div',
        { class: 'verdict' },
        el('div', { class: 'score', style: 'font-size:20px', text: `#${entry.serial || index + 1}` }),
        el(
          'div',
          {},
          el('div', { class: `badge ${entry.verdict === 'Accepted' ? 'hire' : 'no'}`, text: entry.verdict }),
          el('div', {
            class: 'label',
            text: `${entry.language} · ${entry.summary?.pass ?? 0}/${entry.summary?.total ?? 0} cases · ${(entry.durationMs / 1000).toFixed(2)}s${entry.memoryKb ? ` · ${Math.round(entry.memoryKb / 1024)} MB` : ''} · ${String(entry.at).slice(0, 16).replace('T', ' ')}`,
          }),
        ),
      ),
    );

    const files = found.files || [];
    if (!files.length) {
      body.append(el('div', { class: 'empty', text: 'This submission predates code storage, so only the verdict is available.' }));
    } else if (previous?.files?.length) {
      const before = new Map(previous.files.map((file) => [file.path, file.content]));
      body.append(el('div', { class: 'diff-note', text: 'Compared with the submission below it in the list.' }));
      for (const file of files) {
        if (!before.has(file.path)) body.append(codeBlock(file.path, file.content, 'new file'));
        else if (before.get(file.path) === file.content) body.append(codeBlock(file.path, file.content, 'unchanged'));
        else body.append(diffBlock(file.path, before.get(file.path), file.content));
      }
    } else {
      for (const file of files) body.append(codeBlock(file.path, file.content));
    }

    openModal(`Submission ${entry.serial || index + 1}`, body);
    const foot = $('#modalFoot');
    foot.replaceChildren(
      el('button', { class: 'btn quiet', text: 'Close', onclick: closeModal }),
      el('button', {
        class: 'btn quiet',
        text: 'Load into editor',
        onclick: () => {
          if (!files.length) return;
          for (const file of files) {
            state.contents[file.path] = file.content;
            localStorage.setItem(`lab.file.${state.session.id}.${file.path}`, file.content);
            state.dirty.add(file.path);
          }
          state.file = files[0].path;
          closeModal();
          renderSolve();
          toast('Loaded that submission into the editor — Submit to re-run it');
        },
      }),
    );
  } catch (err) {
    toast(err.message, 'err');
  }
}

function rightPane(problem, task, session, codable) {
  const tabs = el(
    'div',
    { class: 'pane-tabs' },
    codable
      ? el('button', {
          class: `pane-tab ${state.rightTab === 'code' ? 'active' : ''}`,
          text: 'Code',
          onclick: () => {
            state.rightTab = 'code';
            renderSolve();
          },
        })
      : null,
    el('button', {
      class: `pane-tab ${state.rightTab === 'review' ? 'active' : ''}`,
      text: 'Review',
      onclick: () => {
        state.rightTab = 'review';
        renderSolve();
      },
    }),
    el('span', { style: 'flex:1' }),
    state.scorecard && el('button', { class: 'btn quiet small', text: 'Last scorecard', onclick: () => renderScorecard(state.scorecard) }),
    el('button', { class: 'btn quiet small', text: 'New attempt', title: 'Start again with a fresh timer', onclick: () => newAttempt(problem.task.id) }),
  );

  if (state.rightTab === 'review') {
    return el('div', { class: 'solve-right' }, tabs, reviewPane());
  }

  if (!codable) {
    return el(
      'div',
      { class: 'solve-right' },
      tabs,
      el('div', { class: 'empty-state' }, el('div', { class: 'big', text: '💬' }), el('div', { text: 'This round is a conversation. Open the Review tab to start it.' })),
    );
  }

  return el(
    'div',
    { class: 'solve-right' },
    tabs,
    editorTop(problem, task, session),
    fileTabs(),
    codeEditor(),
    resultsPanel(),
  );
}

function editorTop(problem, task, session) {
  const languages = task.languages || [];
  return el(
    'div',
    { class: 'editor-top' },
    el(
      'select',
      {
        class: 'lang-select',
        onchange: (event) => switchLanguage(problem.task.id, event.target.value),
      },
      languages.map((language) =>
        el('option', { value: language, selected: language === state.language }, language),
      ),
    ),
    el('span', { style: 'flex:1' }),
    el('button', { class: 'btn btn-run small', text: '▷ Run', title: 'Run the visible test cases (⌘↵)', onclick: () => runSuite('run') }),
    el('button', { class: 'btn btn-submit small', text: 'Submit', title: 'Submit against the full hidden suite', onclick: () => runSuite('submit') }),
  );
}

function fileTabs() {
  return el(
    'div',
    { class: 'filetabs' },
    state.files.map((file) =>
      el('button', {
        class: `filetab ${file === state.file ? 'active' : ''} ${state.dirty.has(file) ? 'dirty' : ''}`,
        text: file.split('/').pop(),
        title: file,
        onclick: () => {
          saveCurrentFile();
          state.file = file;
          renderSolve();
        },
      }),
    ),
  );
}

function codeEditor() {
  const content = state.contents[state.file] ?? localStorage.getItem(`lab.file.${state.session.id}.${state.file}`) ?? '';
  state.contents[state.file] = content;
  const textarea = el('textarea', { class: 'code-input', spellcheck: 'false', id: 'codeInput' });
  textarea.value = content;
  return el(
    'div',
    { class: 'code-editor' },
    el('div', { class: 'code-gutter', id: 'codeGutter' }),
    el(
      'div',
      { class: 'code-scroll' },
      el('pre', { class: 'code-hl', id: 'codeHl', 'aria-hidden': 'true' }),
      textarea,
    ),
  );
}

function paintEditor() {
  const textarea = $('#codeInput');
  const pre = $('#codeHl');
  const gutter = $('#codeGutter');
  if (!textarea || !pre || !gutter) return;
  const code = textarea.value;
  pre.innerHTML = `${hl(code, state.language === 'js' ? 'js' : state.language)}\n`;
  gutter.textContent = Array.from({ length: code.split('\n').length }, (_, i) => i + 1).join('\n');
  pre.scrollTop = textarea.scrollTop;
  pre.scrollLeft = textarea.scrollLeft;
  gutter.scrollTop = textarea.scrollTop;
}

function wireEditor() {
  const textarea = $('#codeInput');
  if (!textarea) return;
  paintEditor();

  let saveTimer = null;
  textarea.addEventListener('input', () => {
    state.contents[state.file] = textarea.value;
    state.dirty.add(state.file);
    $('.filetab.active')?.classList.add('dirty');
    paintEditor();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if ($('#codeInput') === textarea) saveCurrentFile(); }, 700);
  });
  textarea.addEventListener('scroll', () => paintEditor());
  textarea.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      runSuite('run');
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveCurrentFile(true);
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const { selectionStart: start, selectionEnd: end, value } = textarea;
      textarea.value = `${value.slice(0, start)}  ${value.slice(end)}`;
      textarea.selectionStart = textarea.selectionEnd = start + 2;
      textarea.dispatchEvent(new Event('input'));
    }
  });
  textarea.addEventListener('blur', () => saveCurrentFile());
}

// Queue writes per workspace so blur, autosave and Run cannot race one another.
let writes = Promise.resolve();
async function saveCurrentFile(explicit = false) {
  const { session, dirty, contents } = state;
  if (!session) return true;
  const save = writes.then(async () => {
    for (const file of [...dirty]) {
      const content = contents[file];
      await api(`/api/sessions/${session.id}/file?path=${encodeURIComponent(file)}`, {
        method: 'PUT', body: { path: file, content },
      });
      if (contents[file] === content) {
        dirty.delete(file);
        if (state.dirty === dirty && state.file === file) $('.filetab.active')?.classList.remove('dirty');
      }
    }
  });
  writes = save.catch(() => {});
  try {
    await save;
    if (explicit && !dirty.size) toast('Saved');
    return dirty.size === 0;
  } catch (err) {
    toast(`Save failed: ${err.message}`, 'err');
    return false;
  }
}

/* --------------------------------------------------------------- results */
function resultsPanel() {
  const run = state.run;
  const verdict = run?.verdict || null;
  const cls =
    verdict === 'Accepted'
      ? 'accepted'
      : verdict === 'Time Limit Exceeded'
        ? 'tle'
        : String(verdict || '').startsWith('Output')
          ? 'output'
          : 'wrong';
  const summary = run?.summary || null;

  const modeLabel = run?.mode === 'submit' ? 'full suite' : run?.mode === 'custom' ? 'custom case' : 'sample cases';
  const meta = [];
  if (summary && run?.mode !== 'custom') meta.push(`${summary.pass}/${summary.total} cases`);
  if (summary) meta.push(`${(summary.weightedScore ?? 0).toFixed(2)} weighted`);
  meta.push(`${((run?.durationMs || 0) / 1000).toFixed(2)}s`);
  if (run?.memoryKb) meta.push(`${Math.round(run.memoryKb / 1024)} MB`);

  const header = el(
    'div',
    { class: 'verdict-bar' },
    verdict
      ? el('span', { class: `verdict-text ${cls}`, text: verdict })
      : el('span', { style: 'font-size:12.5px;color:var(--muted)', text: 'Run the sample cases, then Submit.' }),
    summary || run ? el('span', { class: 'verdict-meta', text: meta.join(' · ') }) : null,
    el('span', { class: 'verdict-spacer' }),
    run?.mode ? el('span', { class: 'tag soft', text: modeLabel }) : null,
  );

  const caseCount = run?.results?.filter((r) => r.id !== '_runtime').length || 0;
  const consoleLines = (run?.results || []).flatMap((r) => (r.console || []).map((line) => `[${r.id}] ${line}`));
  if (run?.build) consoleLines.push(`[build:${run.build.stage}] ${run.build.message || ''}`);
  if (run?.customInput) consoleLines.push(`[input] ${JSON.stringify(run.customInput)}`);
  const errLines = (run?.results || []).filter((r) => r.id === '_runtime').map((r) => r.message || '');

  const tabs = el(
    'div',
    { class: 'results-tabs' },
    el('button', {
      class: `pane-tab ${state.resultTab === 'results' ? 'active' : ''}`,
      text: `Test Results`,
      onclick: () => {
        state.resultTab = 'results';
        renderSolve();
      },
    }),
    el('button', {
      class: `pane-tab ${state.resultTab === 'console' ? 'active' : ''}`,
      text: 'Console',
      onclick: () => {
        state.resultTab = 'console';
        renderSolve();
      },
    }),
    el('span', { style: 'flex:1' }),
    el('span', { style: 'font-size:11.5px;color:var(--dim);padding:9px 4px', text: caseCount ? `${caseCount} cases` : '' }),
  );

  let body;
  if (state.resultTab === 'console') {
    body = consoleLines.length || errLines.length
      ? el('div', { class: 'console-out', text: [...errLines, ...consoleLines].join('\n') })
      : el('div', { class: 'console-empty', text: 'Nothing printed. Anything your code writes to stdout or stderr appears here.' });
  } else if (run?.build) {
    body = el('div', { class: 'build-error', text: `${run.build.stage} failed\n\n${run.build.message || ''}` });
  } else if (!run) {
    body = el('div', { class: 'console-empty', text: 'No run yet.' });
  } else {
    body = el(
      'div',
      {},
      (run.results || [])
        .filter((result) => result.id !== '_runtime')
        .map((result, index) => caseItem(result, index)),
    );
  }

  return el('div', { class: 'results-panel' }, header, tabs, el('div', { class: 'results-body' }, body));
}

function caseItem(result, index) {
  const open = state.expanded.has(result.id);
  const hiddenPass = !result.visible && result.status === 'pass';
  const icon = { pass: '✓', fail: '✗', error: '✗', timeout: '⏱', skipped: '–' }[result.status] || '•';

  const line = el(
    'div',
    {
      class: 'case-line',
      onclick: () => {
        if (hiddenPass) return;
        if (state.expanded.has(result.id)) state.expanded.delete(result.id);
        else state.expanded.add(result.id);
        renderSolve();
      },
    },
    el('span', { class: `case-status ${result.status}`, text: icon }),
    el('span', { class: 'idx', text: `${index + 1}.` }),
    el('span', { class: 'name', text: result.name || result.id }),
    result.visible ? el('span', { class: 'tag-visible', text: 'visible' }) : el('span', { style: 'font-size:10px;color:var(--dim)', text: 'hidden' }),
    hiddenPass ? null : el('span', { class: 'chev', text: open ? '▾' : '▸' }),
  );

  if (!open || hiddenPass) return el('div', { class: 'case-item' }, line);

  const detail = el('div', { class: 'case-detail' });
  if (result.input) {
    detail.append(el('div', { class: 'detail-block' }, el('span', { class: 'lbl', text: 'input' }), el('span', { class: 'val', text: JSON.stringify(result.input, null, 1) })));
  }
  if (result.expected !== null && result.expected !== undefined) {
    detail.append(el('div', { class: 'detail-block expected' }, el('span', { class: 'lbl', text: 'expected' }), el('span', { class: 'val', text: JSON.stringify(result.expected, null, 1) })));
  }
  if (result.status !== 'pass' && result.message) {
    detail.append(el('div', { class: 'detail-block actual' }, el('span', { class: 'lbl', text: 'why it failed' }), el('span', { class: 'val', text: result.message })));
  }
  if (result.actual !== undefined && result.actual !== null) {
    detail.append(el('div', { class: 'detail-block actual' }, el('span', { class: 'lbl', text: 'output' }), el('span', { class: 'val', text: JSON.stringify(result.actual, null, 1) })));
  }
  if ((result.console || []).length) {
    detail.append(el('div', { class: 'detail-block console' }, el('span', { class: 'lbl', text: 'console' }), el('span', { class: 'val', text: result.console.join('\n') })));
  }
  detail.append(el('div', { class: 'detail-block' }, el('span', { class: 'lbl', text: 'time' }), el('span', { class: 'val', text: `${result.durationMs ?? 0} ms` })));

  return el('div', { class: 'case-item' }, line, detail);
}

async function runSuite(mode) {
  if (state.busy) return;
  try {
    state.busy = true;
    if (!(await saveCurrentFile())) return;
    const run = await api(`/api/sessions/${state.session.id}/test`, { method: 'POST', body: { mode } });
    state.run = run;
    state.session = run.session || state.session;
    state.expanded = new Set(
      (run.results || []).filter((r) => r.status !== 'pass' || r.visible).slice(0, 3).map((r) => r.id),
    );
    state.resultTab = run.build ? 'console' : 'results';
    renderSolve();
    if (run.build) toast(`${run.verdict} — ${run.build.stage}`, 'err');
    else toast(`${run.verdict} — ${run.summary.pass}/${run.summary.total} cases`);
    if (mode === 'submit' && run.verdict === 'Accepted') refreshProblemAfterAccept();
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    state.busy = false;
  }
}

async function refreshProblemAfterAccept() {
  try {
    const repo = await api(`/api/repos/${state.problem.task.id}`);
    state.problem = repo;
  } catch {
    /* cosmetic only */
  }
}

async function switchLanguage(problemId, language) {
  if (language === state.language) return;
  const token = ++navToken;
  if (!(await saveCurrentFile())) return;
  if (token !== navToken) return;
  localStorage.setItem(`lab.lang.${problemId}`, language);
  state.language = language;
  try {
    const repo = await api(`/api/repos/${problemId}`);
    if (token !== navToken) return;
    state.problem = repo;
    const candidates = (repo.attempts || []).filter((a) => a.language === language);
    const pick = candidates[0];
    const payload = pick
      ? await api(`/api/sessions/${pick.id}`)
      : await api('/api/sessions', { method: 'POST', body: { taskId: problemId, language } });
    if (token !== navToken) return;
    await hydrateSession(payload, payload.opening);
    if (token !== navToken) return;
    history.replaceState(null, '', '#/session/' + payload.session.id);
    state.run = payload.session.tests || null;
    renderSolve();
  } catch (err) {
    if (token === navToken) toast(err.message, 'err');
  }
}

async function newAttempt(problemId) {
  const token = ++navToken;
  try {
    if (!(await saveCurrentFile())) return;
    if (token !== navToken) return;
    const payload = await api('/api/sessions', { method: 'POST', body: { taskId: problemId, language: state.language } });
    if (token !== navToken) return;
    await hydrateSession(payload, payload.opening);
    if (token !== navToken) return;
    history.replaceState(null, '', '#/session/' + payload.session.id);
    state.run = null;
    state.expanded = new Set();
    toast('Fresh attempt started');
    renderSolve();
  } catch (err) {
    toast(err.message, 'err');
  }
}

/* -------------------------------------------------------------------- review */
function reviewPane() {
  const session = state.session || {};
  const messages = el('div', { class: 'messages', id: 'messages' }, state.transcript.map(messageNode));
  if (state.pending) {
    messages.append(
      el('div', { class: 'msg interviewer' }, el('span', { class: 'role', text: 'interviewer' }), el('div', { class: 'bubble' }, el('span', { class: 'typing' }, el('i'), el('i'), el('i')))),
    );
  }

  const input = el('textarea', { id: 'composerInput', placeholder: 'Answer the interviewer: your contract, invariants, tradeoffs…' });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });

  return el(
    'div',
    { style: 'display:flex;flex-direction:column;min-height:0;flex:1' },
    el(
      'div',
      { class: 'chat-head' },
      el('span', { class: 'who', text: 'Interviewer' }),
      el('span', { class: 'phase', text: session.phase || 'brief' }),
      el('span', { class: 'spacer' }),
      el('button', { class: 'btn quiet small', text: `Hint ${session.hintsUsed || 0}/3`, onclick: takeHint }),
    ),
    messages,
    el(
      'div',
      { class: 'composer' },
      input,
      el('div', { class: 'composer-actions' }, el('span', { class: 'hint-note', text: 'Enter sends · Shift+Enter newline' }), el('button', { class: 'btn primary', text: 'Send', onclick: sendMessage })),
    ),
  );
}

function messageNode(message) {
  const role = message.role === 'candidate' ? 'candidate' : message.role === 'system' ? 'system' : 'interviewer';
  const kind = message.kind === 'hint' ? 'hint' : '';
  const label = role === 'candidate' ? 'you' : role === 'system' ? 'harness' : message.kind === 'hint' ? `hint ${message.hintLevel || ''}` : 'interviewer';
  return el('div', { class: `msg ${role} ${kind}` }, el('span', { class: 'role', text: label }), el('div', { class: 'bubble', html: md(message.content) }));
}

function scrollChatToEnd() {
  const messages = $('#messages');
  if (messages) messages.scrollTop = messages.scrollHeight;
}

async function sendMessage() {
  const input = $('#composerInput');
  const text = input?.value.trim();
  if (!text || state.pending) return;
  input.value = '';
  state.transcript.push({ role: 'candidate', content: text });
  state.pending = true;
  renderSolve();
  try {
    const data = await api(`/api/sessions/${state.session.id}/chat`, { method: 'POST', body: { message: text } });
    state.transcript = data.transcript || state.transcript;
    state.session.phase = data.phase;
    if (data.offline) toast('Interviewer replied from the offline fallback');
  } catch (err) {
    toast(err.message, 'err');
    state.transcript.push({ role: 'system', content: `Interviewer unreachable: ${err.message}` });
  } finally {
    state.pending = false;
    renderSolve();
    $('#composerInput')?.focus();
  }
}

async function takeHint() {
  if (state.pending) return;
  state.pending = true;
  renderSolve();
  try {
    const data = await api(`/api/sessions/${state.session.id}/hint`, { method: 'POST', body: {} });
    state.transcript = data.transcript || state.transcript;
    state.session.hintsUsed = data.level;
    toast(`Hint ${data.level}/${data.max} released`);
  } catch (err) {
    toast(err.message, 'err');
  } finally {
    state.pending = false;
    renderSolve();
  }
}

/* -------------------------------------------------------------------- score */
async function finishAndScore() {
  if (state.busy || !state.session) return;
  try {
    state.busy = true;
    openModal('Scoring…', el('div', { class: 'empty', text: 'Checking the full suite for coding rounds and reviewing your interview…' }));
    if (!(await saveCurrentFile())) return closeModal();
    const data = await api(`/api/sessions/${state.session.id}/score`, { method: 'POST', body: {} });
    state.session = data.session;
    state.run = data.session.tests;
    state.scorecard = data.scorecard;
    renderSolve();
    state.session.scorecard = data.scorecard;
    renderScorecard(data.scorecard);
  } catch (err) {
    closeModal();
    toast(err.message, 'err');
  } finally {
    state.busy = false;
  }
}

function renderScorecard(scorecard, sessionId = state.session.id) {
  if (scorecard.offline && scorecard.tests) {
    scorecard = { ...scorecard, overall: null, verdict: 'Test results', dimensions: [] };
  }
  const badge = scorecard.offline ? 'lean' : /no hire/i.test(scorecard.verdict) ? 'no' : /lean/i.test(scorecard.verdict) ? 'lean' : 'hire';
  const body = el('div', {});
  body.append(
    el(
      'div',
      { class: 'verdict' },
      el('div', { class: 'score', text: scorecard.unscored || scorecard.overall === null ? '—' : scorecard.overall.toFixed(2) }),
      el('div', {}, el('div', { class: `badge ${badge}`, text: scorecard.verdict }), el('div', { class: 'label', text: `${scorecard.minutes} min · ${scorecard.hintsUsed} hints · ${scorecard.tests ? `${scorecard.tests.pass}/${scorecard.tests.total} cases` : 'no tests'}` })),
    ),
  );
  if (scorecard.summary) body.append(el('p', { style: 'color:var(--text-soft);line-height:1.65;margin:0 0 6px', text: scorecard.summary }));
  if (scorecard.offline) body.append(el('p', { class: 'notice', text: scorecard.unscored ? 'No live evaluation was available.' : 'Offline estimate. Only test results were measured. Other ratings are placeholders.' }));
  if (scorecard.nextSteps?.length) body.append(el('h3', { text: 'Practice next' }), el('ul', { class: 'drills' }, scorecard.nextSteps.map(text => el('li', { text }))));
  for (const dim of scorecard.dimensions) {
    const filled = Math.round(dim.score || 0);
    body.append(
      el(
        'div',
        { class: 'dim-row' },
        el('div', { class: 'dim-top' }, el('span', { class: 'dim-name', text: dim.label }), el('span', { class: 'dim-bar' }, Array.from({ length: 5 }, (_, i) => el('i', { class: i < filled ? 'on' : '' }))), el('span', { class: 'dim-score', text: dim.score === null ? '—' : dim.score.toFixed(1) })),
        dim.evidence ? el('div', { class: 'dim-evidence', text: dim.evidence }) : null,
        dim.fix ? el('div', { class: 'dim-fix', text: `→ ${dim.fix}` }) : null,
      ),
    );
  }
  openModal(scorecard.unscored || scorecard.overall === null ? scorecard.verdict : `${scorecard.verdict} — ${scorecard.overall.toFixed(2)}/5`, body);
  $('#modalFoot').replaceChildren(
    el('button', { class: 'btn quiet', text: 'Close', onclick: closeModal }),
    el('button', {
      class: 'btn quiet',
      text: 'Open report',
      onclick: async () => {
        try {
          const data = await api(`/api/sessions/${sessionId}/report`);
          openModal('report.md', el('div', { class: 'spec-pane', style: 'border:none;background:transparent;padding:0', html: md(data.markdown) }));
        } catch (err) {
          toast(err.message, 'err');
        }
      },
    }),
    el('button', { class: 'btn', text: 'Back to problems', onclick: () => { closeModal(); navigate('#/'); } }),
  );
}

function openModal(title, body) {
  $('#modalTitle').textContent = title;
  $('#modalBody').replaceChildren(body);
  $('#modalFoot').replaceChildren();
  $('#modal').hidden = false;
}
function closeModal() {
  $('#modal').hidden = true;
}

/* -------------------------------------------------------------------- shell */
let timerHandle = null;
function startTimer() {
  stopTimer();
  const session = state.session;
  if (!session) return;
  const budget = (state.session.timeBudgetMin || 45) * 60000;
  if (session.phase === 'scored' && session.scorecard) {
    const pill = $('#timerPill');
    pill.hidden = false;
    pill.className = 'pill mono';
    pill.textContent = session.scorecard.minutes + ' min';
    return;
  }
  const tick = () => {
    const remaining = budget - (Date.now() - new Date(session.startedAtMs || Date.now()).getTime());
    const pill = $('#timerPill');
    pill.hidden = false;
    const abs = Math.abs(remaining);
    pill.textContent = `${remaining < 0 ? '+' : ''}${Math.floor(abs / 60000)}:${String(Math.floor((abs % 60000) / 1000)).padStart(2, '0')}`;
    pill.className = `pill mono ${remaining < 0 ? 'danger' : remaining < 600000 ? 'warn' : ''}`;
  };
  tick();
  timerHandle = setInterval(tick, 1000);
}
function stopTimer() {
  if (timerHandle) clearInterval(timerHandle);
  timerHandle = null;
}

async function loadStatus() {
  try {
    const status = await api('/api/status');
    state.status = status;
    const pill = $('#providerPill');
    const label = $('#providerLabel');
    const dot = $('#providerDot');
    if (status.provider.live) {
      label.textContent = `${status.provider.provider} · ${status.provider.fastModel}`;
      dot.className = 'dot';
      pill.className = 'pill';
    } else {
      label.textContent = 'offline interviewer';
      dot.className = 'dot off';
      pill.className = 'pill warn';
    }
  } catch {
    $('#providerLabel').textContent = 'server offline';
  }
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

async function render() {
  if (state.dirty.size && !(await saveCurrentFile())) return;
  const hash = location.hash.replace(/^#\/?/, '');
  const [kind, id] = hash.split('/');
  try {
    if ((kind === 'p' || kind === 'repo') && id) {
      await openProblem(id);
      return;
    }
    if (kind === 'session' && id) {
      const payload = await api(`/api/sessions/${id}`);
      await openProblem(payload.session.taskId, { sessionId: id });
      return;
    }
    const token = ++navToken;
    const [{ repos }, { sessions }] = await Promise.all([api('/api/repos'), api('/api/sessions')]);
    if (token !== navToken) return;
    state.history = sessions;
    state.problems = repos;
    renderList();
  } catch (err) {
    toast(err.message, 'err');
    if (location.hash !== '#/') location.hash = '#/';
  }
}

async function boot() {
  $('#scoreBtn').addEventListener('click', finishAndScore);
  $('#homeBtn').addEventListener('click', () => navigate('#/'));
  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', (event) => {
    if (event.target.id === 'modal') closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('#modal').hidden) closeModal();
  });
  window.addEventListener('hashchange', () => render());

  await loadStatus();
  if (!location.hash) history.replaceState(null, '', '#/');
  await render();
}

boot();
