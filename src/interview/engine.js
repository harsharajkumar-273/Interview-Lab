import fs from 'node:fs';
import path from 'node:path';
import { config, activeProvider } from '../core/config.js';
import { chatText, chatJson, llmStatus } from '../llm/index.js';
import { getTask, specMarkdown, taskLevel } from '../core/catalog.js';
import { runCases } from '../core/runner.js';
import {
  getSession,
  saveSession,
  appendMessage,
  readTranscript,
  recordSubmission,
  readSubmission,
  workspaceDir,
  workspaceSnapshot,
  workspaceCode,
  saveReport,
} from '../core/store.js';
import {
  systemPrompt,
  taskContext,
  statusBlock,
  scorePrompt,
  phaseSpec,
  nextPhase,
  phasesFor,
} from './prompts.js';
import { renderReport } from './report.js';

const PHASE_MARKER = /\[phase:\s*([a-z_-]+)\]/i;

function taskOf(session) {
  const task = getTask(session.taskId);
  if (!task) throw new Error(`task ${session.taskId} no longer exists`);
  return { ...task, level: taskLevel(task) };
}

/**
 * Rubric for a task's level: per-level weights (normalised) and verdict
 * thresholds. An entry-level round should not be scored with senior weights.
 */
export function rubricFor(task) {
  const base = config().rubric;
  const level = task.level || taskLevel(task);
  const weights = base.byLevel?.[level];
  const dimensions = base.dimensions.map((dim) => ({
    ...dim,
    weight: weights?.[dim.id] ?? dim.weight,
  }));
  const total = dimensions.reduce((sum, dim) => sum + dim.weight, 0) || 1;
  const normalised = dimensions.map((dim) => ({ ...dim, weight: dim.weight / total }));
  const calibration = config().interview?.levelCalibration?.[level] || {};
  return {
    level,
    dimensions: normalised,
    verdicts: calibration.verdicts || base.verdicts,
    hintPenalty: calibration.hintPenalty ?? config().interview?.hintPenalty ?? 0.4,
  };
}

function historyFor(session, { limit } = {}) {
  const cfg = config().interview || {};
  const transcript = readTranscript(session.id, { limit: limit || cfg.transcriptTurnsForContext || 24 });
  return transcript
    .filter((m) => m.role === 'candidate' || m.role === 'interviewer')
    .map((m) => ({ role: m.role === 'candidate' ? 'user' : 'assistant', content: m.content }));
}

/** Opening message: what the interviewer says when you sit down. */
export async function startInterview(sessionId, { regenerate = false } = {}) {
  const session = getSession(sessionId);
  const task = taskOf(session);
  const transcript = readTranscript(session.id);
  const existing = transcript.find((m) => m.role === 'interviewer' && m.kind === 'opening');
  if (existing && !regenerate) return { session, opening: existing.content };

  // Rounds start on their own first phase; "brief" is only a default.
  const firstPhase = phasesFor(task.round)[0]?.id;
  if (firstPhase && firstPhase !== session.phase && session.phase === 'brief') {
    session.phase = firstPhase;
    saveSession(session);
  }

  const spec = specMarkdown(task);
  const instruction =
    task.round === 'ownership'
      ? 'Begin the interview now. Greet them briefly, say you have read their repository (name it and one concrete thing you noticed in it), then ask them to walk you through what it does, who it is for, and what they personally built. Do not list your prepared questions and do not summarise the dossier back at them.'
      : 'Begin the interview now. Open as the interviewer: greet them briefly, present the task in 3-5 sentences as a senior engineer would, and ask for their understanding plus their first clarifying questions. Do not summarise the whole spec.';
  const messages = [
    {
      role: 'user',
      content: `${taskContext({ task, spec })}

${instruction}`,
    },
  ];

  let opening;
  try {
    const result = await chatText({
      system: systemPrompt({ task, session, phase: session.phase }),
      messages,
      purpose: 'interviewer',
      mock: offlineOpening(task),
    });
    opening = result.text.trim();
  } catch (err) {
    opening = offlineOpening(task) + `\n\n(Interviewer offline: ${err.message.slice(0, 160)})`;
  }

  appendMessage(session.id, { role: 'interviewer', content: opening, kind: 'opening', phase: session.phase });
  return { session: getSession(session.id), opening };
}

function offlineOpening(task) {
  const budget = task.timeBudgetMin || 45;
  if (task.round === 'ownership') {
    const repo = task.repo?.full || task.title;
    return `Hi - thanks for making the time. I have read through **${repo}**, and this round is a project deep dive: about ${budget} minutes on the thing you built.

To start: in two or three minutes, walk me through what it does, who it is for, and which parts you personally wrote. Then we will go into the design, the hardest part of it, and what you would change.`;
  }
  return `Hi - thanks for making the time. Today's ${task.round} round is **${task.title}**, and you have about ${budget} minutes.

Here is the setup: ${task.brief || 'see the task brief'}

Before any code: in two or three sentences, what is the problem you are solving, and what are your first clarifying questions?`;
}

/** Candidate speaks; interviewer replies. */
export async function say(sessionId, message) {
  if (!message || !message.trim()) throw new Error('empty message');
  const session = getSession(sessionId);
  const task = taskOf(session);
  const spec = specMarkdown(task);
  const phase = phaseSpec(task.round, session.phase);

  appendMessage(session.id, { role: 'candidate', content: message.trim(), phase: session.phase });

  const refreshed = getSession(session.id);
  const snapshot = refreshed.language && refreshed.language !== 'none' ? workspaceSnapshot(session.id) : null;
  const status = statusBlock({ tests: refreshed.tests, snapshot });

  const messages = [
    ...historyFor(refreshed),
    ...(status ? [{ role: 'user', content: `[harness status - not from the candidate]\n${status}` }] : []),
    { role: 'user', content: message.trim() },
  ];

  let reply;
  let offline = false;
  try {
    const result = await chatText({
      system: `${systemPrompt({ task, session: refreshed, phase: refreshed.phase })}\n\n${taskContext({ task, spec })}`,
      messages,
      tier: 'fast',
      purpose: 'interviewer',
      mock: offlineReply(refreshed, message),
    });
    reply = result.text.trim();
    offline = Boolean(result.offline);
  } catch (err) {
    offline = true;
    reply = `${offlineReply(refreshed, message)}\n\n_(The model call failed: ${err.message.slice(0, 180)}. The interview state is intact - retry when the provider is reachable.)_`;
  }

  const marker = reply.match(PHASE_MARKER);
  let phaseId = refreshed.phase;
  if (marker) {
    const candidatePhase = marker[1].toLowerCase();
    const valid = phasesFor(task.round).some((p) => p.id === candidatePhase);
    if (valid && candidatePhase !== refreshed.phase) phaseId = candidatePhase;
    reply = reply.replace(PHASE_MARKER, '').trim();
  }

  appendMessage(session.id, { role: 'interviewer', content: reply, phase: phaseId, kind: 'reply' });
  const updated = getSession(session.id);
  updated.phase = phaseId;
  saveSession(updated);

  return { session: getSession(session.id), reply, phase: phaseId, phaseLabel: phaseSpec(task.round, phaseId).label, offline };
}

function offlineReply(session, message) {
  const round = session.round;
  const trimmed = message.trim();
  const short = trimmed.length > 90 ? `${trimmed.slice(0, 90)}...` : trimmed;
  if (/\?$/.test(trimmed)) {
    return `(offline interviewer) I can't evaluate that without the model, so decide it explicitly and write the assumption in a comment. Given what you said - "${short}" - what breaks first if that assumption is wrong?`;
  }
  const prompts = {
    project: 'Walk me through the invariant your code must preserve, and where a concurrent writer could violate it.',
    dsa: 'What is the time and space complexity of that, and what input shape would make it degenerate?',
    design: 'Trace one write end to end and name the consistency guarantee at each hop.',
    behavioral: 'What did you personally decide, and what number moved because of it?',
    debug: 'What experiment would distinguish your hypothesis from the alternative, and what would you expect to see?',
  };
  return `(offline interviewer) Noted. ${prompts[round] || prompts.project}`;
}

/** Release the next hint in the ladder. */
export async function hint(sessionId) {
  const session = getSession(sessionId);
  const task = taskOf(session);
  const max = config().interview?.maxHints ?? 3;
  const taskLevelName = task.level || taskLevel(task);
  const level = Math.min((session.hintsUsed || 0) + 1, max);
  const ladder = task.hints || [];
  const fallback = ladder[level - 1] || 'No further hints - re-read the spec and write down what you are assuming.';

  let text;
  let offline = false;
  try {
    const result = await chatText({
      system: systemPrompt({ task, session, phase: session.phase }),
      messages: [
        ...historyFor(session, { limit: 8 }),
        {
          role: 'user',
          content: `[harness] The candidate asked for hint level ${level} of ${max}. Release hint ${level} from your ladder in ONE or TWO sentences, in your own words, then ask one question that keeps them moving. Do not reveal anything beyond that level.`,
        },
      ],
      purpose: 'hint',
      mock: fallback,
    });
    text = result.text.trim();
    offline = Boolean(result.offline);
  } catch {
    offline = true;
    text = fallback;
  }

  const updated = getSession(session.id);
  updated.hintsUsed = level;
  saveSession(updated);
  appendMessage(session.id, { role: 'interviewer', content: text, kind: 'hint', hintLevel: level, phase: updated.phase });
  const calibration = config().interview?.levelCalibration?.[taskLevelName] || {};
  return {
    session: getSession(session.id),
    hint: text,
    level,
    max,
    penalty: calibration.hintPenalty ?? config().interview?.hintPenalty ?? 0.4,
    offline,
  };
}

function verdictFor({ build, summary, results }) {
  if (build) return build.stage === 'compile' ? 'Compile Error' : build.stage === 'load' ? 'Runtime Error' : 'Runtime Error';
  const relevant = (results || []).filter((r) => r.id !== '_runtime');
  if (summary.total > 0 && summary.pass === summary.total) return 'Accepted';
  if (summary.timeout > 0 && summary.fail === 0 && summary.error === 0 && summary.skipped === 0) {
    return 'Time Limit Exceeded';
  }
  if ((results || []).some((r) => r.id === '_runtime')) return 'Runtime Error';
  return 'Wrong Answer';
}

/** A custom case the candidate typed: one call, or an explicit step list. */
function normalizeCustomCase(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('custom case must be a JSON object');
  }
  const body = JSON.stringify(input);
  if (body.length > 20000) throw new Error('custom case is too large (20 KB max) - try a smaller input');

  const hasSteps = Array.isArray(input.steps) && input.steps.length > 0;
  const hasOp = typeof input.op === 'string' && input.op.length > 0;
  if (!hasSteps && !hasOp) {
    throw new Error('custom case needs "op" (one call) or "steps" (a sequence) - see the sample cases for the shape');
  }
  if (hasSteps && input.steps.length > 200) throw new Error('custom case has too many steps (200 max)');

  const out = {
    id: 'custom',
    name: input.name || 'custom case',
    visible: true,
    weight: 0,
  };
  if (hasSteps) {
    out.mode = 'steps';
    out.steps = input.steps;
    if (input.setup) out.setup = input.setup;
  } else {
    if (input.mode === 'aggregate' || input.mode === 'concurrency') out.mode = input.mode;
    out.op = input.op;
    out.args = input.args && typeof input.args === 'object' ? input.args : {};
    for (const key of ['count', 'threads', 'iterations', 'op2', 'args2', 'setup', 'then']) {
      if (input[key] !== undefined) out[key] = input[key];
    }
  }
  // Expectations are optional: without one the harness returns the value to eyeball.
  for (const key of ['expect', 'expectShape', 'expectApprox', 'expectAny', 'expectContains', 'expectError', 'expectTrue']) {
    if (input[key] !== undefined) out[key] = input[key];
  }
  return out;
}

function customVerdict(run) {
  if (run.build) return run.build.stage === 'compile' ? 'Compile Error' : 'Runtime Error';
  const result = (run.results || []).find((r) => r.id === 'custom');
  if (!result) return 'Runtime Error';
  if (result.status === 'timeout') return 'Time Limit Exceeded';
  if (result.status === 'error') return 'Runtime Error';
  if (result.status === 'fail') return 'Output (check failed)';
  return 'Output';
}

/**
 * Run the suite. `mode: 'run'` executes only the visible cases (LeetCode's Run),
 * `mode: 'submit'` executes everything and records a submission (LeetCode's Submit),
 * `mode: 'custom'` executes one case the candidate typed (LeetCode's custom input).
 */
export async function runTests(sessionId, { visibleOnly = false, mode = 'run', customCase = null } = {}) {
  const session = getSession(sessionId);
  const task = taskOf(session);
  if (!session.language || session.language === 'none') {
    throw new Error(`${task.round} rounds have no runnable code - use the interviewer instead`);
  }
  const casesFile = path.join(task.dir, 'cases.json');
  const spec = JSON.parse(fs.readFileSync(casesFile, 'utf8'));
  const custom = mode === 'custom';
  const submit = mode === 'submit' && !visibleOnly;
  let caseList = spec.cases || [];
  if (custom) {
    caseList = [normalizeCustomCase(customCase)];
  } else if (visibleOnly || !submit) {
    const limit = task.visibleCases ?? 2;
    const flagged = caseList.filter((c) => c.visible === true);
    caseList = flagged.length ? flagged : caseList.slice(0, limit);
  }

  const run = await runCases({
    task,
    language: session.language,
    solutionDir: workspaceDir(session.id),
    caseList,
    tag: session.id,
  });

  const verdict = custom
    ? customVerdict(run)
    : verdictFor({ build: run.build, summary: run.summary, results: run.results });
  const tests = {
    at: new Date().toISOString(),
    language: session.language,
    mode: custom ? 'custom' : submit ? 'submit' : 'run',
    build: run.build || null,
    results: run.results || [],
    summary: run.summary,
    verdict,
    durationMs: run.durationMs || 0,
    memoryKb: run.memoryKb || 0,
    customInput: custom ? caseList[0] : null,
  };
  const updated = getSession(session.id);
  updated.tests = tests;
  saveSession(updated);
  if (submit) {
    recordSubmission(session.id, {
      verdict,
      summary: run.summary,
      durationMs: run.durationMs,
      memoryKb: run.memoryKb || 0,
      build: run.build,
      code: workspaceCode(session.id),
    });
  }

  const passed = tests.summary.pass;
  const total = tests.summary.total;
  const note = tests.build
    ? `${verdict} (${tests.build.stage}): ${String(tests.build.message || '').slice(0, 300)}`
    : `${verdict} — ${passed}/${total} cases passed (weighted ${(tests.summary.weightedScore ?? 0).toFixed(2)}).`;
  appendMessage(session.id, { role: 'system', kind: 'tests', content: note, phase: updated.phase });

  return { session: getSession(session.id), ...tests, verdict };
}

/** Final rubric scoring + report. */
export async function score(sessionId) {
  let session = getSession(sessionId);
  if (session.language && session.language !== 'none') {
    // Only reuse a full submission of the exact current workspace.
    const last = session.tests?.mode === 'submit' && readSubmission(sessionId, 0);
    const files = workspaceCode(sessionId, { maxBytes: Infinity, maxFiles: Infinity });
    if (!last || JSON.stringify(last.files) !== JSON.stringify(files)) {
      session = (await runTests(sessionId, { mode: 'submit' })).session;
    }
  }
  const task = taskOf(session);
  const rubric = rubricFor(task);
  const transcript = readTranscript(session.id);
  const snapshot = session.language && session.language !== 'none' ? workspaceSnapshot(session.id) : null;

  let parsed = null;
  let offline = false;
  let error = null;

  const prompt = scorePrompt({ task, session, rubric, tests: session.tests, transcript, snapshot });
  // Scoring is the one call a candidate cannot redo cheaply, so a transient provider
  // failure must not silently cost them the scorecard: try the strong tier, then
  // downgrade to the fast tier twice before admitting defeat.
  const attempts = [
    { tier: 'strong', delayMs: 0 },
    { tier: 'fast', delayMs: 500 },
    { tier: 'fast', delayMs: 1500 },
  ];
  for (const [index, attempt] of attempts.entries()) {
    try {
      if (attempt.delayMs) await new Promise((resolve) => setTimeout(resolve, attempt.delayMs));
      const { data } = await chatJson({
        system: prompt.system,
        messages: [{ role: 'user', content: prompt.user }],
        tier: attempt.tier,
        purpose: index === 0 ? 'score' : `score-retry-${index}`,
      });
      parsed = normalizeScorecard(data, rubric);
      error = null;
      offline = false;
      break;
    } catch (err) {
      error = index === 0 ? err.message : `${error} · ${err.message}`;
      offline = true;
      parsed = null;
    }
  }
  if (!parsed) parsed = fallbackScorecard(session, task, rubric);

  // A discussion round has no tests, so with no model there is no evidence at all.
  // Refusing to score is honest; inventing 1.5s for every dimension is not.
  const scorecard =
    offline && !session.tests
      ? unscoredCard({ task, rubric, offline, error, session })
      : finalizeScorecard({ parsed, session, task, rubric, offline, error });
  const updated = getSession(session.id);
  updated.scorecard = scorecard;
  updated.phase = 'scored';
  saveSession(updated);

  const report = renderReport({ session: getSession(session.id), task, scorecard, transcript });
  const reportFile = saveReport(session.id, report);

  return { session: getSession(session.id), scorecard, report, reportPath: reportFile };
}

function normalizeScorecard(data, rubric) {
  const dims = {};
  const source = data?.dimensions && typeof data.dimensions === 'object' ? data.dimensions : {};
  for (const dim of rubric.dimensions) {
    const raw = source[dim.id] || {};
    const score = Number(raw.score);
    dims[dim.id] = {
      score: Number.isFinite(score) ? Math.min(5, Math.max(1, Math.round(score * 2) / 2)) : null,
      evidence: String(raw.evidence || '').slice(0, 600),
      fix: String(raw.fix || '').slice(0, 400),
    };
  }
  return {
    dimensions: dims,
    summary: String(data?.summary || '').slice(0, 1600),
    strengths: asList(data?.strengths),
    gaps: asList(data?.gaps),
    nextSteps: asList(data?.nextSteps),
    modelVerdict: typeof data?.verdict === 'string' ? data.verdict : null,
  };
}

function asList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v)).slice(0, 8);
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

/** Deterministic scorecard when there is no model (or the call failed). */
function fallbackScorecard(session, task, rubric) {
  const summary = session.tests?.summary;
  const passRate = summary ? summary.passRate ?? 0 : 0;
  const correctness = summary ? 1 + 4 * (summary.weightedScore ?? 0) : 2;
  const dimensions = {};
  for (const dim of rubric.dimensions) {
    const base = dim.id === 'correctness' ? correctness : Math.max(1.5, correctness - 0.5);
    dimensions[dim.id] = {
      score: Math.round(base * 2) / 2,
      evidence: summary
        ? `Derived from the test run: ${summary.pass}/${summary.total} cases passed (${Math.round(passRate * 100)}%).`
        : 'No test run and no model available, so this is a placeholder.',
      fix: 'Re-run scoring with an API key configured for a qualitative read on this dimension.',
    };
  }
  return {
    dimensions,
    summary: summary
      ? `Offline scorecard: ${summary.pass}/${summary.total} cases passed (weighted ${(summary.weightedScore ?? 0).toFixed(2)}) on ${task.title}. Configure an LLM provider for a qualitative read of communication and design.`
      : 'Offline scorecard with no test data. Configure an LLM provider (or run the tests) for a real evaluation.',
    strengths: summary && passRate >= 0.9 ? ['Strong test coverage: nearly every hidden case passed.'] : [],
    gaps: summary && passRate < 1 ? [`${summary.fail + summary.error + summary.timeout} cases failed.`] : [],
    nextSteps: ['Run `lab doctor` and add an API key for qualitative feedback.', 'Re-run the task and aim to explain each invariant out loud before coding.'],
    modelVerdict: null,
  };
}

function unscoredCard({ task, rubric, offline, error, session }) {
  return {
    overall: null,
    verdict: 'Not scored',
    unscored: true,
    modelVerdict: null,
    dimensions: rubric.dimensions.map((dim) => ({
      id: dim.id,
      label: dim.label,
      weight: dim.weight,
      score: null,
      evidence: '',
      fix: '',
      note: 'no evidence available',
    })),
    summary:
      'This round was not scored. It is a discussion round with no automated tests, and the model call failed, so there is nothing objective to grade against. Nothing has been invented.',
    strengths: [],
    gaps: [],
    nextSteps: ['Re-run scoring once the provider is reachable: `lab score ' + session.id + '`.'],
    tests: null,
    hintsUsed: session.hintsUsed || 0,
    minutes: Math.round((Date.now() - new Date(session.startedAtMs || Date.now()).getTime()) / 60000),
    budgetMin: task.timeBudgetMin || 45,
    scoredAt: new Date().toISOString(),
    offline,
    error: error ? String(error).slice(0, 400) : null,
    level: rubric.level,
  };
}

function finalizeScorecard({ parsed, session, task, rubric, offline, error }) {
  const dims = [];
  let weightedTotal = 0;
  let weightSum = 0;

  const testSummary = session.tests?.summary;
  const testDerivedCorrectness = testSummary ? 1 + 4 * (testSummary.weightedScore ?? 0) : null;

  for (const dim of rubric.dimensions) {
    const entry = parsed.dimensions?.[dim.id] || { score: null, evidence: '', fix: '' };
    let score = entry.score;
    let note = '';
    if (score === null) {
      score = testSummary && dim.id === 'correctness' ? testDerivedCorrectness : 2.5;
      note = 'no model evidence, defaulted';
    }
    // Integrity rule: the model may be harsher than the tests, never kinder.
    if (dim.id === 'correctness' && testDerivedCorrectness !== null && score > testDerivedCorrectness + 0.5) {
      score = Math.round(testDerivedCorrectness * 2) / 2;
      note = 'capped by test results';
    }
    weightedTotal += score * dim.weight;
    weightSum += dim.weight;
    dims.push({
      id: dim.id,
      label: dim.label,
      weight: dim.weight,
      score,
      evidence: entry.evidence || '',
      fix: entry.fix || '',
      note,
    });
  }

  const overall = weightSum ? weightedTotal / weightSum : 0;
  const verdict = (rubric.verdicts || []).find((v) => overall >= v.min)?.verdict || 'No Hire';

  return {
    overall: Number(overall.toFixed(2)),
    verdict,
    modelVerdict: parsed.modelVerdict,
    dimensions: dims,
    summary: parsed.summary,
    strengths: parsed.strengths,
    gaps: parsed.gaps,
    nextSteps: parsed.nextSteps,
    tests: testSummary || null,
    hintsUsed: session.hintsUsed || 0,
    minutes: Math.round((Date.now() - new Date(session.startedAtMs || Date.now()).getTime()) / 60000),
    budgetMin: task.timeBudgetMin || 45,
    scoredAt: new Date().toISOString(),
    offline,
    error: error ? String(error).slice(0, 400) : null,
    provider: llmStatus(),
  };
}

export { phaseSpec, nextPhase, llmStatus, activeProvider };
