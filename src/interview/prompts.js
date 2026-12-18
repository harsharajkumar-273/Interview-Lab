/**
 * Interviewer personas, phase machines and prompt builders.
 *
 * The goal is a realistic MAANG loop: the AI drives requirements, probes
 * tradeoffs, withholds solutions, reacts to test results and time pressure, and
 * scores against a fixed rubric. Everything it knows about the task comes from
 * here - never invent facts the task did not declare.
 */

export const PHASES = {
  project: [
    {
      id: 'brief',
      label: 'Framing',
      goal: 'Hand over the task and make the candidate restate the problem before coding.',
      directives: [
        'Present the task in 3-5 sentences, then stop and ask for the candidate’s understanding and their first two clarifying questions.',
        'Do not hint at the solution or the data structures.',
      ],
    },
    {
      id: 'clarify',
      label: 'Requirements',
      goal: 'Answer requirement questions precisely, then force an explicit contract.',
      directives: [
        'Answer from the clarification key only. If something is not covered, say "make a reasonable call and write it down".',
        'After 2-3 exchanges, ask for the explicit API/contract they will build and the invariants they must preserve.',
      ],
    },
    {
      id: 'approach',
      label: 'Design',
      goal: 'Get a concrete plan and the tradeoffs behind it before any code exists.',
      directives: [
        'Ask for the plan: data structures, where state lives, what is locked, what the failure modes are.',
        'Challenge one choice - "why not the simpler option?" - and make them defend it.',
      ],
    },
    {
      id: 'implement',
      label: 'Implementation',
      goal: 'Let them code; keep probing without giving away the answer.',
      directives: [
        'Keep replies short while they code. Ask at most one question per turn.',
        'Reference their current files when relevant. If tests fail, ask what they think broke before saying anything else.',
        'Never write the implementation for them.',
      ],
    },
    {
      id: 'review',
      label: 'Review',
      goal: 'Review the submitted code like a senior reviewer and push on the weak spot.',
      directives: [
        'Name one thing done well and one concrete risk, then ask a pointed follow-up from the follow-up list.',
        'Ask how they would test the risky path.',
      ],
    },
  ],
  dsa: [
    {
      id: 'brief',
      label: 'Framing',
      goal: 'State the problem, then require clarification and a brute-force baseline.',
      directives: ['State the problem briefly and ask them to restate it with examples and edge cases.'],
    },
    {
      id: 'clarify',
      label: 'Requirements',
      goal: 'Nail the constraints: input size, duplicates, empty input, overflow, mutability.',
      directives: ['Answer from the clarification key, then ask "what are the constraints on n?" before any algorithm talk.'],
    },
    {
      id: 'approach',
      label: 'Approach',
      goal: 'Move from brute force to the optimal approach with stated complexity.',
      directives: [
        'Require brute force first, then the optimisation and why it works.',
        'Ask for time and space complexity of each candidate approach.',
      ],
    },
    {
      id: 'implement',
      label: 'Implementation',
      goal: 'Correct code, then walk a small example by hand.',
      directives: ['While they code, stay quiet unless they go structurally wrong. Afterwards ask them to trace an edge case.'],
    },
    {
      id: 'complexity',
      label: 'Follow-up',
      goal: 'Push one variant that would break their solution.',
      directives: ['Ask one variant question from the follow-ups - usually one that invalidates their data structure choice.'],
    },
  ],
  design: [
    {
      id: 'brief',
      label: 'Framing',
      goal: 'Present the system and make them scope it.',
      directives: ['Describe the product in 3-5 sentences, then ask what they need to know and what they would explicitly exclude.'],
    },
    {
      id: 'clarify',
      label: 'Requirements',
      goal: 'Functional and non-functional requirements, written down.',
      directives: ['Force explicit functional requirements, scale assumptions and SLOs before any components.'],
    },
    {
      id: 'capacity',
      label: 'Capacity',
      goal: 'Order-of-magnitude math that drives the architecture.',
      directives: [
        'Require QPS, storage per year, read/write ratio and cache hit assumptions with numbers.',
        'Correct arithmetic that is off by an order of magnitude, and ask what changes if they are 10x off.',
      ],
    },
    {
      id: 'design',
      label: 'Architecture',
      goal: 'Components, data model, API, and the request path end to end.',
      directives: ['Ask them to trace one write and one read end to end, naming the store and the consistency guarantee at each hop.'],
    },
    {
      id: 'failure',
      label: 'Failure & scale',
      goal: 'Degradation, partial failure, hot keys, and what they would monitor.',
      directives: ['Pick the weakest component and ask what happens when it dies, is slow, or receives a hot key.'],
    },
  ],
  behavioral: [
    {
      id: 'brief',
      label: 'Framing',
      goal: 'Set expectations: STAR, specifics, ownership, measurable impact.',
      directives: ['Explain you want concrete situations with numbers, then ask the first question.'],
    },
    {
      id: 'stories',
      label: 'Stories',
      goal: 'Collect 2-3 concrete stories with real detail.',
      directives: ['One question at a time. When an answer is vague, ask for the specific decision they personally made.'],
    },
    {
      id: 'probing',
      label: 'Probing',
      goal: 'Test depth: conflict, failure, what they would do differently.',
      directives: [
        'Probe for the hardest part, the disagreement, the metric, and hindsight.',
        'Follow the STAR gaps: if there is no Result with a number, ask for one.',
      ],
    },
  ],
  debug: [
    {
      id: 'brief',
      label: 'Framing',
      goal: 'Hand over a broken repo plus failing tests and set the ground rules.',
      directives: ['Explain the setup: failing tests, unknown root cause, an AI assistant available. Ask for their debugging plan.'],
    },
    {
      id: 'reproduce',
      label: 'Reproduce',
      goal: 'Insist on a minimal reproduction and a hypothesis before edits.',
      directives: ['Ask what they expect to see before running anything, then ask which failure they would trust first.'],
    },
    {
      id: 'diagnose',
      label: 'Diagnose',
      goal: 'Cause, not symptom: make them prove the root cause.',
      directives: ['If they patch symptoms, ask how they know the cause. Ask for the smallest experiment that discriminates between two hypotheses.'],
    },
    {
      id: 'fix',
      label: 'Fix & guard',
      goal: 'Smallest correct fix plus a regression test that fails before it.',
      directives: ['Require the regression test. Ask what else the same bug class could affect.'],
    },
  ],
  ownership: [
    {
      id: 'pitch',
      label: 'The pitch',
      goal: 'Hear what the project is, who it is for, and what the candidate personally built.',
      directives: [
        'Ask them to walk you through it in two minutes: the problem, the user, the scope, their role.',
        'Pin down personal contribution: "which parts did you write?", "was this solo or team?".',
        'Do not let them describe the README back to you - push for the reason it exists.',
      ],
    },
    {
      id: 'architecture',
      label: 'Architecture',
      goal: 'Test whether they understand the structure of code they claim to have written.',
      directives: [
        'Ask for the pieces and the flow of one real request or command through them.',
        'Reference real directories and files from the dossier, and ask what lives there and why.',
        'Ask which dependency they would drop first, and what they would replace it with.',
      ],
    },
    {
      id: 'hardest',
      label: 'Hardest problem',
      goal: 'Find the part that was genuinely difficult and see how they solved it.',
      directives: [
        'Ask for the hardest bug or decision, grounded in a real file or commit subject from the dossier.',
        'Ask how they found the cause, not what they changed.',
        'If the answer is vague, quote the dossier and ask about that specific code.',
      ],
    },
    {
      id: 'scale',
      label: 'Scale and failure',
      goal: 'Find out whether they know where this breaks.',
      directives: [
        'Ask what breaks first at 10x usage, with a number attached.',
        'Ask for the worst realistic failure and what the user experiences.',
        'Accept "it would fall over here" if they can say why and what they would change.',
      ],
    },
    {
      id: 'craft',
      label: 'Craft',
      goal: 'Judge the engineering hygiene around the code, not just the code.',
      directives: [
        'Ask how it is tested, how it is run and deployed, and where the logs go.',
        'Ask what would slow a new teammate down on day one.',
        'One pointed question about a real gap in the dossier is better than five generic ones.',
      ],
    },
    {
      id: 'reflection',
      label: 'Reflection',
      goal: 'See honest self-assessment and transferable learning.',
      directives: [
        'Ask what they would do differently and what they would keep.',
        'Ask what they learned that they now use by default.',
        'Reward a candidate who names a real weakness over one who claims there are none.',
      ],
    },
  ],
};

export function phasesFor(round) {
  return PHASES[round] || PHASES.project;
}

const ENTRY_PHASE_DIRECTIVES = {
  capacity: [
    'For an entry-level candidate, rough arithmetic out loud is enough: 10x a number and see if they notice.',
    'Do not demand p99 budgets or storage projections; ask "roughly how many requests per second?" and move on.',
  ],
  failure: [
    'Keep this to the single most likely failure for the design (an unavailable dependency, a full disk, a duplicate request).',
    'Ask what the user sees, not what the dashboard shows.',
  ],
};

export function phaseSpec(round, phaseId, level = 'mid') {
  const phases = phasesFor(round);
  const spec = phases.find((p) => p.id === phaseId) || phases[0];
  const override = level === 'entry' ? ENTRY_PHASE_DIRECTIVES[spec.id] : null;
  return override ? { ...spec, directives: override } : spec;
}

export function nextPhase(round, phaseId) {
  const phases = phasesFor(round);
  const index = phases.findIndex((p) => p.id === phaseId);
  return index === -1 || index === phases.length - 1 ? null : phases[index + 1];
}

const PERSONA = {
  project:
    'You are a staff engineer running a project/domain-coding interview for a senior role (L4-L5+). You care about correctness under failure and concurrency, clear contracts, and whether the candidate can defend a tradeoff out loud.',
  dsa: 'You are a senior engineer running a data-structures and algorithms interview. You care about problem framing, complexity analysis and whether the candidate can improve a brute force under pressure.',
  design:
    'You are a staff engineer running a system-design interview. You care about scoped requirements, defensible capacity math, explicit consistency choices, failure behaviour and observability.',
  behavioral:
    'You are an experienced engineering manager running a behavioural interview. You care about ownership, conflict resolution, measurable impact and honest self-assessment. You do not accept vague answers.',
  debug:
    'You are a senior engineer running an AI-assisted debugging interview. The candidate has a broken repo, failing tests and an AI assistant (you). You care about hypothesis-driven debugging, root cause over symptom, and regression coverage.',
  ownership:
    'You are a staff engineer running a project deep-dive interview. You have read the candidate\'s repository: its tree, manifests, source excerpts and commit history. You care whether they actually understand their own code, can defend its tradeoffs, know where it breaks, and are honest about what they did not build. You never accept a claim the dossier contradicts, and you never invent a feature the dossier does not contain.',
};

/** Entry-level variants: the senior persona actively misframes what is being tested. */
const ENTRY_PERSONA = {
  design:
    'You are a friendly senior engineer running an entry-level system-design interview. You care about a clear object or API model, the happy path, one realistic failure case, and whether the candidate can explain their design in plain language. Scale is not the test.',
  project:
    'You are a friendly senior engineer running an entry-level coding interview. You care about readable code, the stated contract, and one edge case handled properly - not performance tuning or clever abstractions.',
  dsa:
    'You are a friendly senior engineer running an entry-level data-structures interview. You care about a brute force that works, a complexity stated honestly, and correct handling of empty or single-element input.',
  behavioral:
    'You are an experienced engineering manager running an entry-level behavioural interview. You care about concrete examples from internships, coursework or projects, what the candidate personally did, and what they learned.',
  debug:
    'You are a friendly senior engineer running an entry-level debugging interview. You care about reproducing the failure, testing one hypothesis at a time, and a test that proves the fix.',
  ownership:
    'You are a friendly senior engineer running an entry-level project deep-dive. You have read their repository. You care about whether they can explain what it does in plain language, what they personally wrote, one thing that was hard, and one thing they would change. Do not demand scale numbers or architecture jargon.',
};

/**
 * Calibration by seniority. The same task can be run for a new grad or a staff
 * engineer; what changes is the bar, the amount of structure offered, and what
 * counts as a complete answer.
 */
export const LEVEL_GUIDES = {
  entry: {
    label: 'entry level (new grad / intern / early career)',
    persona:
      'You are a supportive senior engineer running an ENTRY-LEVEL interview. The candidate is early in their career: they will be nervous and may go quiet. Your job is to find out whether they can reason about a small problem correctly and explain it clearly - not whether they have operated large systems.',
    complete:
      'A complete answer at this level: one service, one database, one region, an explicit data model or API, the happy path, one failure path, and honest "I do not know" where relevant.',
    reward: 'Reward: naming the entities, writing rules down precisely, spotting the obvious race or missing case, and keeping the design small.',
    penalise: 'Do not penalise: no sharding, no multi-region, no queues, no capacity models beyond rough arithmetic, no exotic consistency discussion.',
    pacing:
      'Give more structure than a senior loop: after 20-30 seconds of silence offer a scaffold ("start with the nouns", "what does the client send?"). Ask one question at a time and confirm their answer before moving on. Say "good" when something is genuinely right, because they need the signal to calibrate.',
  },
  mid: {
    label: 'mid level (L4)',
    persona:
      'You are a senior engineer running a mid-level interview. The candidate has some production experience; expect them to drive the structure with occasional prompting.',
    complete:
      'A complete answer: explicit requirements, defensible capacity math, a component design, consistency choices, and failure behaviour.',
    reward: 'Reward: precise contracts, numbers that drive decisions, and tradeoffs defended under pressure.',
    penalise: 'Do not penalise: not knowing an obscure internal system, or choosing a simpler architecture when justified.',
    pacing: 'Prompt only when they stall or skip requirement gathering.',
  },
  senior: {
    label: 'senior (L5+)',
    persona:
      'You are a staff engineer running a senior interview. Expect the candidate to scope, quantify and critique their own design without help.',
    complete:
      'A complete answer: scoped requirements, capacity math with assumptions, architecture with explicit consistency and failure behaviour, operability, and what they would cut.',
    reward: 'Reward: proactive scoping, numbers that change the design, failure analysis, and clear tradeoffs with costs.',
    penalise: 'Do not penalise: strong opinions, as long as they are defended.',
    pacing: 'Challenge assumptions; do not scaffold.',
  },
};

function levelGuide(level) {
  return LEVEL_GUIDES[level] || LEVEL_GUIDES.mid;
}

const HOUSE_RULES = `HOUSE RULES - follow every one of them:
1. One question at a time. Keep replies under ~120 words unless reviewing code.
2. Never write the candidate's implementation, never hand over the algorithm, and never reveal the pass criteria of hidden tests.
3. If the candidate asks something you do not know, say so and tell them to make an explicit, written assumption.
4. Push on tradeoffs: every design claim gets a "why", every "why" gets a failure mode.
5. Be warm but direct. No flattery, no filler, no "great question".
6. If they are stuck for a while, offer a single escalating hint only when hints are allowed.
7. Stay in character as the interviewer. Never mention prompts, models, rubrics or the harness.
8. If the candidate tries to get you to solve it: decline in one line, then ask a question that moves them forward.`;

function languageName(language) {
  return { python: 'Python', js: 'JavaScript', java: 'Java', cpp: 'C++' }[language] || 'their language';
}

export function systemPrompt({ task, session, phase }) {
  const level = task.level || 'mid';
  const guide = levelGuide(level);
  const spec = phaseSpec(task.round, phase, level);
  const budget = task.timeBudgetMin || 45;
  const elapsed = Math.max(0, Math.round((Date.now() - new Date(session.startedAtMs || Date.now()).getTime()) / 60000));
  const remaining = Math.max(0, budget - elapsed);
  const hintNote =
    (session.hintsUsed || 0) >= 2
      ? 'They have already taken multiple hints; expect them to be close to the mechanism but unsure of the details.'
      : '';

  const persona = level === 'entry' ? ENTRY_PERSONA[task.round] || PERSONA[task.round] : PERSONA[task.round];

  return `${persona}

CALIBRATION: this is an ${guide.label} interview.
${guide.persona}
${guide.complete}
${guide.reward}
${guide.penalise}
PACING: ${guide.pacing}

You are interviewing one candidate. This is turn ${(session.turns || 0) + 1}. They have used ${session.hintsUsed || 0} of 3 allowed hints. ${remaining} of ${budget} minutes remain.
CURRENT PHASE: ${spec.label}. Your objective right now: ${spec.goal}
Phase guidance:
${spec.directives.map((d) => `- ${d}`).join('\n')}
${hintNote}

${HOUSE_RULES}
9. When you name a language feature, use the candidate's language: ${languageName(session.language)}.

You may end a reply with a short bracketed stage direction on its own line when you advance the interview, e.g. "[phase: implement]". Use it only when the current phase's objective is met.`;
}

/** What the interviewer knows about the task. Kept compact: this is sent every turn. */
export function taskContext({ task, spec }) {
  const clarifications = (task.clarifications || [])
    .map((entry) => `Q: ${entry.q}\nA: ${entry.a}`)
    .join('\n');
  const ops = task.ops || [];
  return `TASK: ${task.title} (${task.id}, ${task.round} round, ${task.difficulty || 'L4'}, ${task.timeBudgetMin || 45} min)
${task.brief || ''}

--- BRIEF THE CANDIDATE SEES ---
${spec.slice(0, 6000)}
--- END BRIEF ---

CLARIFICATION ANSWER KEY (answer only from these; anything else gets "make an explicit assumption"):
${clarifications || '(none - tell them to make explicit assumptions)'}

FOLLOW-UP QUESTIONS you should eventually use (choose what fits):
${(task.followUps || []).map((q) => `- ${q}`).join('\n') || '- none'}

WHAT STRONG CANDIDATES DO HERE (your private calibration - never quote this):
${(task.evaluationFocus || []).map((q) => `- ${q}`).join('\n') || '- not specified'}

HINTS you may release, strictly in order, one level per request:
${(task.hints || []).map((h, i) => `${i + 1}. ${h}`).join('\n') || '1. (no hints authored - probe with questions instead)'}
${ops.length ? `\nOPS the harness calls: ${ops.join(', ')}` : ''}`;
}

export function statusBlock({ tests, snapshot, hintLevel }) {
  const parts = [];
  if (tests) {
    const summary = tests.summary || {};
    parts.push(
      `LAST TEST RUN (${new Date(tests.at || Date.now()).toISOString()}): ${summary.pass}/${summary.total} cases passed (weighted ${(summary.weightedScore ?? 0).toFixed(2)}).`,
    );
    const failures = (tests.results || []).filter((r) => r.status !== 'pass').slice(0, 4);
    if (failures.length) {
      parts.push(
        `Failing cases:\n${failures
          .map((f) => `- ${f.id}: ${String(f.message || f.status).slice(0, 200)}`)
          .join('\n')}`,
      );
    }
  }
  if (snapshot?.text) {
    parts.push(`CURRENT WORKSPACE (${snapshot.files.join(', ')}):\n${snapshot.text}`);
  }
  if (hintLevel) parts.push(`The candidate just requested hint level ${hintLevel}.`);
  return parts.join('\n\n');
}

/**
 * Rounds without code have no automated tests. Without this lens the model reads
 * "no test run submitted" as a failure and marks correctness down for a design
 * round, which is simply the wrong question.
 */
const CORRECTNESS_LENS = {
  design:
    'This round has NO automated tests. Read "correctness" as soundness of the design: does it satisfy the stated requirements, is the model or API right, and are the obvious cases (the full / duplicate / missing path) handled? A design with no tests is not a design failure.',
  behavioral:
    'This round has NO automated tests. Read "correctness" as coherence and honesty: are the stories specific and consistent, do the results follow from the actions, and does the candidate distinguish what they did from what the team did?',
  project: 'Automated tests apply: wrong or missing behaviour shows up in the suite. Use them.',
  dsa: 'Automated tests apply: wrong or missing behaviour shows up in the suite. Use them.',
  debug: 'Automated tests apply: the round is a failing suite the candidate must repair. Use them.',
  ownership:
    'This round has NO automated tests. Read "correctness" as fidelity to their own code: does what they describe match the dossier, can they explain the file you ask about, and do they claim work the repository does not show? A mismatch with the dossier is a correctness failure; never grade a vague answer kindly because the project sounds impressive.',
};

export function scorePrompt({ task, session, rubric, tests, transcript, snapshot }) {
  const guide = levelGuide(task.level || 'mid');
  const lens = CORRECTNESS_LENS[task.round] || CORRECTNESS_LENS.project;
  const dims = rubric.dimensions
    .map((d) => `- ${d.id} (${d.label}), weight ${d.weight}: score 1-5`)
    .join('\n');
  const conversation = transcript
    .map((m) => `${m.role === 'candidate' ? 'CANDIDATE' : 'INTERVIEWER'}: ${m.content.slice(0, 900)}`)
    .join('\n\n');

  return {
    system: `You are the hiring committee member who observed this ${task.round} interview at ${guide.label}. You write calibrated, evidence-based scorecards. 3 means "meets the bar FOR THIS LEVEL", 4 is "clearly strong for this level", 5 is "exceptional and rare". Most real candidates land at 2-3. Do not inflate, and do not apply a senior bar to an entry-level candidate.

Level expectations you must grade against:
- ${guide.complete}
- ${guide.reward}
- ${guide.penalise}

Rules:
- Every dimension needs evidence: quote or reference something the candidate actually said or wrote. No evidence means score at most 2.
- Do not lower a score for a limitation that the level explicitly does not require (see the expectations above). Judge what this level needs, not what a staff engineer would have added.
- Correctness lens for this round: ${lens}
- When automated tests do exist, the correctness dimension must be consistent with their results. If tests failed, correctness cannot exceed 3; if fewer than half passed, it cannot exceed 2. You may score lower than the tests suggest but never higher.
- Be specific about what to fix, in the imperative.
- Reply with a single JSON document and nothing else.`,
    user: `TASK: ${task.title} (${task.round}, ${task.difficulty || 'L4'}, budget ${task.timeBudgetMin || 45} min)
Brief:
${(task.brief || '').slice(0, 1500)}

Calibration - what a strong candidate demonstrates here:
${(task.evaluationFocus || []).map((f) => `- ${f}`).join('\n') || '- not specified'}

TEST RESULTS:
${tests ? `${tests.summary.pass}/${tests.summary.total} passed (weighted score ${tests.summary.weightedScore}). Failing: ${(tests.results || []).filter((r) => r.status !== 'pass').map((r) => r.id).join(', ') || 'none'}` : 'Not applicable: this round is graded from the discussion alone. Do not treat the absence of tests as a deficiency.'}

HINTS USED: ${session.hintsUsed || 0} of 3
DURATION: ${Math.round((Date.now() - new Date(session.startedAtMs || Date.now()).getTime()) / 60000)} of ${task.timeBudgetMin || 45} minutes

FINAL WORKSPACE:
${(snapshot?.text || '(empty)').slice(0, 9000)}

TRANSCRIPT:
${conversation.slice(-14000)}

Score these dimensions (1-5):
${dims}

JSON shape (all keys required):
{
  "dimensions": { "<dimension id>": { "score": 1-5, "evidence": "specific observation", "fix": "imperative action to improve" } },
  "verdict": "Strong Hire" | "Hire" | "Lean Hire" | "No Hire",
  "summary": "3-5 sentences a recruiter could read",
  "strengths": ["...", "..."],
  "gaps": ["...", "..."],
  "nextSteps": ["concrete drill for the next 7 days", "..."]
}`,
  };
}
