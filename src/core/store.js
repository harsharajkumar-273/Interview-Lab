import fs from 'node:fs';
import path from 'node:path';
import { paths, ensureDir, readJson, writeJson, slug, nowStamp, walkFiles } from './paths.js';
import { getTask, starterFiles, starterDir } from './catalog.js';
import { resolveLanguage } from './runner.js';

const SESSION_ID = /^[a-z0-9][a-z0-9._-]*$/i;

export function sessionsRoot() {
  return ensureDir(paths.sessions);
}

export function sessionDir(id) {
  if (!SESSION_ID.test(String(id))) throw new Error(`invalid session id: ${id}`);
  return path.join(paths.sessions, id);
}

export function listSessions() {
  const root = sessionsRoot();
  const out = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !SESSION_ID.test(entry.name)) continue;
    const file = path.join(root, entry.name, 'session.json');
    if (!fs.existsSync(file)) continue;
    try {
      const session = readJson(file);
      out.push({
        id: session.id,
        taskId: session.taskId,
        round: session.round,
        language: session.language,
        phase: session.phase,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        hintsUsed: session.hintsUsed || 0,
        accepted: Boolean(session.accepted),
        lastVerdict: session.lastVerdict || null,
        submissions: (session.submissions || []).length,
        hasReport: Boolean(session.scorecard),
        overall: session.scorecard?.overall ?? null,
        offline: Boolean(session.scorecard?.offline),
        nextStep: session.scorecard?.nextSteps?.[0] || '',
        tests: session.tests?.summary || null,
      });
    } catch {
      /* skip unreadable session */
    }
  }
  return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function createSession({ taskId, language, candidate = 'candidate' }) {
  const task = getTask(taskId);
  if (!task) throw new Error(`unknown task: ${taskId}`);
  const languages = task.languages || [];
  const lang = languages.length ? resolveLanguage(language || languages[0]) : 'none';
  if (languages.length && !languages.includes(lang)) {
    throw new Error(`${task.id} is not available in ${lang} (has: ${languages.join(', ')})`);
  }

  const base = slug(`${task.id}-${lang}`);
  let id = `${base}-${nowStamp()}`;
  let counter = 1;
  while (fs.existsSync(path.join(paths.sessions, id))) {
    counter += 1;
    id = `${base}-${nowStamp()}-${counter}`;
  }

  const dir = ensureDir(path.join(paths.sessions, id));
  const workspace = path.join(dir, 'workspace');
  ensureDir(workspace);

  if (languages.length) {
    for (const file of starterFiles(task, lang)) {
      const source = path.join(starterDir(task, lang), file);
      const target = path.join(workspace, file);
      ensureDir(path.dirname(target));
      fs.copyFileSync(source, target);
    }
  }

  const session = {
    id,
    taskId: task.id,
    round: task.round,
    language: lang,
    candidate,
    phase: 'brief',
    hintsUsed: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    startedAtMs: Date.now(),
    title: task.title || task.id,
    timeBudgetMin: task.timeBudgetMin || 45,
    tests: null,
    scorecard: null,
    turns: 0,
  };
  writeJson(path.join(dir, 'session.json'), session);
  fs.writeFileSync(path.join(dir, 'transcript.jsonl'), '');
  return session;
}

export function getSession(id) {
  const file = path.join(sessionDir(id), 'session.json');
  if (!fs.existsSync(file)) throw new Error(`no session ${id}`);
  return readJson(file);
}

export function saveSession(session) {
  session.updatedAt = new Date().toISOString();
  writeJson(path.join(sessionDir(session.id), 'session.json'), session);
  return session;
}

export function appendMessage(id, message) {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...message }) + '\n';
  fs.appendFileSync(path.join(sessionDir(id), 'transcript.jsonl'), line);
  const session = getSession(id);
  if (message.role === 'candidate') session.turns = (session.turns || 0) + 1;
  if (message.phase) session.phase = message.phase;
  return saveSession(session);
}

export function readTranscript(id, { limit = 0 } = {}) {
  const file = path.join(sessionDir(id), 'transcript.jsonl');
  if (!fs.existsSync(file)) return [];
  const lines = fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean);
  const messages = [];
  for (const line of lines) {
    try {
      messages.push(JSON.parse(line));
    } catch {
      /* skip corrupt line */
    }
  }
  return limit > 0 ? messages.slice(-limit) : messages;
}

// --------------------------------------------------------------------- files
export function workspaceDir(id) {
  return path.join(sessionDir(id), 'workspace');
}

export function workspaceFiles(id) {
  return walkFiles(workspaceDir(id)).filter((f) => !f.startsWith('.'));
}

export function readWorkspaceFile(id, relative) {
  const root = workspaceDir(id);
  const full = path.resolve(root, relative);
  if (!full.startsWith(root)) throw new Error('path escapes the workspace');
  if (!fs.existsSync(full)) throw new Error(`no such file: ${relative}`);
  return fs.readFileSync(full, 'utf8');
}

export function writeWorkspaceFile(id, relative, content) {
  const root = workspaceDir(id);
  const full = path.resolve(root, relative);
  if (!full.startsWith(root)) throw new Error('path escapes the workspace');
  ensureDir(path.dirname(full));
  fs.writeFileSync(full, content);
  return { path: relative, bytes: Buffer.byteLength(content) };
}

/** Snapshot of the workspace for the interviewer (bounded, so prompts stay sane). */
export function workspaceSnapshot(id, { maxBytes = 14000, maxFiles = 12 } = {}) {
  const files = workspaceFiles(id);
  let budget = maxBytes;
  const chunks = [];
  for (const file of files.slice(0, maxFiles)) {
    let body = readWorkspaceFile(id, file);
    if (body.length > budget) body = body.slice(0, Math.max(0, budget)) + '\n... [truncated]';
    if (budget <= 0) break;
    budget -= body.length;
    chunks.push(`--- ${file} ---\n${body}`);
  }
  return { files, text: chunks.join('\n\n') };
}

/**
 * Record a Submit attempt: keeps history, the exact code that was submitted, and flips
 * `accepted` on a clean pass. The code lives in its own file so session.json stays small.
 */
export function recordSubmission(id, submission) {
  const session = getSession(id);
  const dir = ensureDir(path.join(sessionDir(id), 'submissions'));
  const serial = (session.submissionSeq || 0) + 1;
  session.submissionSeq = serial;

  let codeRef = null;
  let codeFiles = 0;
  let codeBytes = 0;
  if (submission.code && submission.code.length) {
    const payload = { language: session.language, at: new Date().toISOString(), files: submission.code };
    const body = JSON.stringify(payload);
    codeFiles = submission.code.length;
    codeBytes = body.length;
    codeRef = path.join(dir, `${String(serial).padStart(4, '0')}.json`);
    fs.writeFileSync(codeRef, body);
  }

  const entry = {
    serial,
    at: new Date().toISOString(),
    language: session.language,
    verdict: submission.verdict,
    summary: submission.summary,
    durationMs: submission.durationMs || 0,
    memoryKb: submission.memoryKb || 0,
    build: submission.build || null,
    codeRef: codeRef ? path.basename(codeRef) : null,
    codeFiles,
    codeBytes,
  };
  session.submissions = [entry, ...(session.submissions || [])].slice(0, 50);
  if (submission.verdict === 'Accepted') {
    session.accepted = true;
    session.acceptedAt = session.acceptedAt || entry.at;
  }
  session.lastVerdict = submission.verdict;
  return saveSession(session);
}

/**
 * The code behind one recorded submission, matched by serial or by list index.
 * Returns null when that submission has no snapshot.
 */
export function readSubmission(id, key) {
  const session = getSession(id);
  const submissions = session.submissions || [];
  const index = Number(key);
  if (!Number.isInteger(index) || index < 0 || index >= submissions.length) return null;
  const entry = submissions[index];
  const found = { entry, index, files: [] };
  if (!entry.codeRef) return found;
  const file = path.join(sessionDir(id), 'submissions', entry.codeRef);
  if (!fs.existsSync(file)) return found;
  try {
    const payload = readJson(file);
    return { ...found, language: payload.language, at: payload.at, files: payload.files || [] };
  } catch {
    return found;
  }
}

/** A workspace snapshot as [{ path, content }], for storing with a submission. */
export function workspaceCode(id, { maxBytes = 200000, maxFiles = 20 } = {}) {
  const out = [];
  let budget = maxBytes;
  for (const file of workspaceFiles(id).slice(0, maxFiles)) {
    if (budget <= 0) break;
    let content = readWorkspaceFile(id, file);
    if (content.length > budget) content = `${content.slice(0, Math.max(0, budget))}\n... [truncated for storage]`;
    budget -= content.length;
    out.push({ path: file, content });
  }
  return out;
}

export function saveReport(id, markdown) {
  const file = path.join(sessionDir(id), 'report.md');
  fs.writeFileSync(file, markdown);
  return file;
}

export function reportPath(id) {
  return path.join(sessionDir(id), 'report.md');
}
