/**
 * Import a repository as an "ownership" interview: read the code, analyse it, and
 * prepare the questions an interviewer would ask about it.
 */
import { chatJson, llmStatus } from '../llm/index.js';
import { getProject, projectId, saveProject, writeProjectDocs } from '../core/projects.js';
import { buildDigest } from './digest.js';

const PHASE_IDS = ['pitch', 'architecture', 'hardest', 'scale', 'craft', 'reflection'];

const ANALYSIS_SYSTEM = `You are a staff engineer preparing to interview a candidate about a project they built.
You are given a dossier of their repository: metadata, directory structure, README, manifests, source excerpts and commit subjects.

Write the preparation notes an interviewer would actually use. Be concrete: name real files, real dependencies, real commit subjects from the dossier. Never invent files, features or numbers that the dossier does not support. If something is unclear, say what is unclear rather than guessing.

Return JSON only, in this shape:
{
  "title": "the project's name as a human would say it",
  "subtitle": "one line: what it does and for whom",
  "level": "entry | mid | senior (judge from scope, not star count)",
  "timeBudgetMin": 30-50,
  "summary": "3-5 sentences on what it is, its stack, and how complete it looks",
  "whatItIs": "one paragraph the interviewer can use to frame the round",
  "stack": ["language/framework/runtime with the role it plays"],
  "architecture": ["component or layer: what it does, where it lives in the tree"],
  "decisions": ["a real design decision visible in the code, and the tradeoff it implies"],
  "risks": ["a concrete risk or gap an interviewer should probe, grounded in the dossier"],
  "questions": [{ "phase": "pitch|architecture|hardest|scale|craft|reflection", "question": "a specific question, referencing real files or commits where possible", "why": "what a good answer must contain" }]
}
Provide 2-3 questions per phase and keep every question answerable from having built the thing.`;

function offlineAnalysis({ digest, id }) {
  const repo = digest.repo;
  const files = [...digest.text.matchAll(/^### (.+)$/gm)].map((match) => match[1]).filter((name) => !/^(README|package|requirements|pyproject|go\.mod|Cargo|pom|build|composer|Gemfile|Dockerfile|docker-compose|Makefile|\.env|tsconfig|vite|next)/i.test(name));
  const manifests = [...digest.text.matchAll(/^### ((?:package|requirements|pyproject|go|Cargo|pom|build|composer|Gemfile|Dockerfile|docker-compose|Makefile|\.env|tsconfig|vite|next)[^\n]*)$/gim)].map((match) => match[1]);
  const firstFile = files[0] || 'the main entry point';
  const questions = [
    { phase: 'pitch', question: `In two minutes: what does ${repo.name} do, who is it for, and what was your role?`, why: 'a clear problem statement, the user, and an honest split of credit' },
    { phase: 'pitch', question: 'What was the hardest part of getting this to work end to end?', why: 'a specific technical obstacle, not a generic answer' },
    { phase: 'architecture', question: `Walk me through the structure: what are the pieces and how does a request or command flow through them?`, why: 'named components, real directories, the actual data flow' },
    { phase: 'architecture', question: manifests.length ? `I see ${manifests.slice(0, 3).join(', ')} - what do those dependencies do for you, and which would you drop?` : 'How do you start and deploy this? What runs where?', why: 'justified dependencies rather than a pile of libraries' },
    { phase: 'hardest', question: `Open ${firstFile} in your head: what is the subtlest thing happening in there?`, why: 'the candidate can explain their own code, including the non-obvious parts' },
    { phase: 'hardest', question: 'Tell me about a bug you hit here: how did you find the cause?', why: 'hypothesis-driven debugging, not "I restarted it"' },
    { phase: 'scale', question: 'What breaks first if usage grows 10x? What would you change?', why: 'a named bottleneck and a concrete change' },
    { phase: 'scale', question: 'What is the worst failure you can imagine here, and what happens to the user?', why: 'failure behaviour and blast radius, not just the happy path' },
    { phase: 'craft', question: 'How is this tested? What would you test next?', why: 'honest coverage assessment plus a targeted next test' },
    { phase: 'craft', question: 'If a new teammate joined tomorrow, what would slow them down?', why: 'onboarding, docs, structure and naming' },
    { phase: 'reflection', question: 'If you rebuilt it today, what would you do differently and why?', why: 'learning, and the ability to critique your own work' },
    { phase: 'reflection', question: 'What did building this teach you that you now use by default?', why: 'transferable learning, stated concretely' },
  ];
  return {
    title: repo.name || id,
    subtitle: repo.description || `${repo.language} project imported from GitHub`,
    level: 'mid',
    timeBudgetMin: 40,
    summary: `${repo.full} is a ${repo.language || 'software'} project with ${digest.stats.files} indexed files across ${digest.stats.dirs} directories, last pushed ${String(repo.pushedAt || '').slice(0, 10) || 'recently'}. The dossier below was assembled without a model, so the questions are generic; add an API key for questions grounded in your actual code.`,
    whatItIs: repo.description || `A ${repo.language || 'software'} project you built and are about to defend.`,
    stack: [repo.language || 'unknown language', ...manifests.slice(0, 3)],
    architecture: digest.stats.dirs ? [`${digest.stats.dirs} top-level directories`, `entry points: ${files.slice(0, 3).join(', ') || 'not detected'}`] : ['single-directory project'],
    decisions: [],
    risks: ['no model analysis: the interviewer has the code dossier but no prepared critique'],
    questions,
    offline: true,
  };
}

async function analyse({ digest, id }) {
  const status = llmStatus();
  if (status.live) {
    try {
      const { data } = await chatJson({
        system: ANALYSIS_SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Read this dossier and prepare the interview. The candidate imported it from GitHub.\n\n${digest.text}`,
          },
        ],
        tier: 'strong',
        purpose: 'project-analysis',
        maxOutputTokens: 4096,
      });
      const questions = Array.isArray(data?.questions)
        ? data.questions
            .filter((question) => question && typeof question.question === 'string')
            .map((question) => ({
              phase: PHASE_IDS.includes(String(question.phase)) ? String(question.phase) : 'architecture',
              question: String(question.question).slice(0, 400),
              why: String(question.why || '').slice(0, 300),
            }))
            .slice(0, 24)
        : [];
      return {
        title: String(data?.title || digest.repo.name || id).slice(0, 120),
        subtitle: String(data?.subtitle || digest.repo.description || '').slice(0, 200),
        level: ['entry', 'mid', 'senior'].includes(String(data?.level)) ? String(data.level) : 'mid',
        timeBudgetMin: Math.min(60, Math.max(20, Number(data?.timeBudgetMin) || 40)),
        summary: String(data?.summary || '').slice(0, 1200),
        whatItIs: String(data?.whatItIs || '').slice(0, 1200),
        stack: (Array.isArray(data?.stack) ? data.stack : []).map((item) => String(item).slice(0, 160)).slice(0, 10),
        architecture: (Array.isArray(data?.architecture) ? data.architecture : []).map((item) => String(item).slice(0, 200)).slice(0, 12),
        decisions: (Array.isArray(data?.decisions) ? data.decisions : []).map((item) => String(item).slice(0, 240)).slice(0, 10),
        risks: (Array.isArray(data?.risks) ? data.risks : []).map((item) => String(item).slice(0, 240)).slice(0, 10),
        questions: topUpQuestions(questions.length ? questions : offlineAnalysis({ digest, id }).questions, { digest, id }),
        offline: false,
        model: status.strongModel || status.model,
      };
    } catch (err) {
      const fallback = offlineAnalysis({ digest, id });
      fallback.error = err.message;
      fallback.summary = `${fallback.summary}\n\nThe model call failed (${err.message.slice(0, 160)}).`;
      return fallback;
    }
  }
  return offlineAnalysis({ digest, id });
}

function bullet(items, empty = '_none detected_') {
  return items && items.length ? items.map((item) => `- ${item}`).join('\n') : empty;
}

/**
 * A terse model answer can leave a phase with nothing to ask. Fill every phase up to
 * two questions from the deterministic templates so no part of the round is empty.
 */
function topUpQuestions(questions, { digest, id }) {
  const byPhase = new Map();
  for (const question of questions) byPhase.set(question.phase, (byPhase.get(question.phase) || 0) + 1);
  const fallback = offlineAnalysis({ digest, id }).questions;
  const merged = [...questions];
  for (const phase of PHASE_IDS) {
    const have = byPhase.get(phase) || 0;
    if (have >= 2) continue;
    const pool = fallback.filter((question) => question.phase === phase && !merged.some((item) => item.question === question.question));
    merged.push(...pool.slice(0, 2 - have));
  }
  return merged.slice(0, 24);
}

function renderSpec(record, digestText) {
  const byPhase = new Map(PHASE_IDS.map((phase) => [phase, []]));
  for (const question of record.analysis.questions || []) {
    if (!byPhase.has(question.phase)) byPhase.set(question.phase, []);
    byPhase.get(question.phase).push(question);
  }
  const questionBlocks = PHASE_IDS.map((phase) => {
    const items = byPhase.get(phase) || [];
    if (!items.length) return '';
    return `### ${phase}\n${items.map((item) => `- **Ask:** ${item.question}${item.why ? `\n  - a good answer must include: ${item.why}` : ''}`).join('\n')}`;
  })
    .filter(Boolean)
    .join('\n\n');

  return `# Project deep dive: ${record.title}

This is an interview about a project **the candidate built**. Your job is to find out whether they
understand it, can defend its tradeoffs, and can tell the truth about what they did not do.
Base every question on the dossier below — never invent files or features.

## What it is
${record.analysis.summary || record.brief}

${record.analysis.whatItIs || ''}

- Repository: ${record.repo.full} (${record.repo.url}) — ${record.repo.private ? 'private' : 'public'}
- Stack: ${(record.analysis.stack || []).join(' · ') || record.repo.language || 'unknown'}
- Scale: ${record.digest.stats.files} files indexed, ${record.digest.stats.codeFiles} source files read, ${record.digest.stats.commits} commits seen
- Suggested length: ${record.timeBudgetMin} minutes

## Architecture as read from the tree
${bullet(record.analysis.architecture)}

## Decisions visible in the code
${bullet(record.analysis.decisions)}

## Risks worth probing
${bullet(record.analysis.risks, '_not analysed_')}

## Prepared questions by phase
${questionBlocks || '_no prepared questions - ask from the dossier_'}

## Rules for this round
- The candidate must do the talking. Ask one question at a time and follow up on vague answers.
- Ground follow-ups in specifics: a file name, a dependency, a commit subject, a number.
- If they claim something the dossier contradicts, quote the dossier and ask them to reconcile it.
- Do not accept "we" for work that looks like one author; ask what they personally wrote.
- Never solve or redesign the project for them; ask what they would change and why.

---

${digestText}`;
}

function renderBrief(record) {
  return `# ${record.title}

${record.analysis.subtitle || record.repo.description || ''}

${record.analysis.summary || ''}

## What the interviewer will push on
${bullet(record.analysis.risks, '_no risks analysed_')}

## Questions prepared from your code
${bullet((record.analysis.questions || []).map((question) => `**${question.phase}** — ${question.question}`))}

---

_Imported from ${record.repo.url} on ${String(record.importedAt).slice(0, 16).replace('T', ' ')}._
_${record.analysis.offline ? 'Analysed offline from the dossier (no model call).' : `Analysed by ${record.analysis.model || 'the model'}.`}_
`;
}

/**
 * Read a repository and register it as interview material.
 * @returns {Promise<{id:string, project:object, created:boolean}>}
 */
export async function importRepo(fullName, { includePrivate = false } = {}) {
  const id = projectId(fullName);
  const digest = await buildDigest(fullName);
  if (digest.repo.private && !includePrivate) {
    throw new Error(`${fullName} is private - allow private repositories to import it (the code will be sent to your model provider for analysis)`);
  }

  const analysis = await analyse({ digest, id });
  const record = {
    id,
    round: 'ownership',
    source: 'github',
    title: analysis.title || digest.repo.name,
    subtitle: analysis.subtitle || digest.repo.description || '',
    level: analysis.level || 'mid',
    difficulty: analysis.level === 'entry' ? 'L3' : analysis.level === 'senior' ? 'L5' : 'L4',
    timeBudgetMin: analysis.timeBudgetMin || 40,
    languages: [],
    visibleCases: 0,
    brief: analysis.whatItIs || analysis.summary || digest.repo.description || '',
    tags: ['github', 'ownership', ...(digest.repo.topics || []).slice(0, 3)],
    companies: [],
    importedAt: new Date().toISOString(),
    repo: digest.repo,
    digest: { stats: digest.stats },
    analysis: {
      offline: Boolean(analysis.offline),
      model: analysis.model || null,
      error: analysis.error || null,
      summary: analysis.summary || '',
      whatItIs: analysis.whatItIs || '',
      stack: analysis.stack || [],
      architecture: analysis.architecture || [],
      decisions: analysis.decisions || [],
      risks: analysis.risks || [],
      questions: analysis.questions || [],
    },
  };

  saveProject(record);
  writeProjectDocs(id, {
    digest: digest.text,
    spec: renderSpec(record, digest.text),
    brief: renderBrief(record),
  });
  return { id, project: record, created: true };
}

export function isImported(fullName) {
  try {
    return Boolean(getProject(projectId(fullName)));
  } catch {
    return false;
  }
}
