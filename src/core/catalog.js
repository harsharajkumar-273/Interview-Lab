import fs from 'node:fs';
import path from 'node:path';
import { paths, readJson, listDirs, walkFiles } from './paths.js';
import { listProjects } from './projects.js';

export const ROUNDS = ['ownership', 'project', 'dsa', 'design', 'behavioral', 'debug'];

export const LEVELS = ['entry', 'mid', 'senior'];
const LEVEL_LABEL = { entry: 'Entry level', mid: 'Mid level', senior: 'Senior' };

/** entry | mid | senior, from task.level or derived from difficulty. */
export function taskLevel(task) {
  if (task.level && LEVELS.includes(task.level)) return task.level;
  const difficulty = String(task.difficulty || 'L4').toUpperCase();
  if (/L3|INTERN|ENTRY|JUNIOR/.test(difficulty)) return 'entry';
  if (/L5|L6|SENIOR|STAFF/.test(difficulty)) return 'senior';
  return 'mid';
}

let cache = null;

/** Discover every task under tasks/<round>/<task-id>/task.json. */
export function allTasks({ fresh = false } = {}) {
  if (cache && !fresh) return cache;
  const tasks = [];
  for (const round of listDirs(paths.tasks)) {
    const roundDir = path.join(paths.tasks, round);
    for (const id of listDirs(roundDir)) {
      const dir = path.join(roundDir, id);
      const manifest = path.join(dir, 'task.json');
      if (!fs.existsSync(manifest)) continue;
      try {
        const task = readJson(manifest);
        tasks.push({
          ...task,
          id: task.id || id,
          round: task.round || round,
          dir,
          roundDir: round,
          folder: id,
        });
      } catch (err) {
        tasks.push({ id, round, dir, error: `invalid task.json: ${err.message}` });
      }
    }
  }
  // Projects imported from GitHub live in imports/, not tasks/, but behave like tasks.
  for (const project of listProjects()) {
    tasks.push({
      ...project,
      visibleCases: 0,
      dir: project.dir,
      roundDir: 'imports',
      folder: project.folder,
    });
  }
  cache = tasks.sort((a, b) => (a.round === b.round ? a.id.localeCompare(b.id) : ROUNDS.indexOf(a.round) - ROUNDS.indexOf(b.round)));
  return cache;
}

/** Drop the task cache (after importing or removing a project). */
export function invalidateTasks() {
  cache = null;
}

export function getTask(id) {
  const needle = String(id || '').toLowerCase();
  const tasks = allTasks();
  const exact = tasks.find((t) => t.id.toLowerCase() === needle || t.folder.toLowerCase() === needle);
  if (exact) return exact;
  const partial = tasks.filter((t) => t.id.toLowerCase().includes(needle) || t.folder.toLowerCase().includes(needle));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) {
    throw new Error(`ambiguous task "${id}" - matches: ${partial.map((t) => t.id).join(', ')}`);
  }
  return null;
}

export function publicTask(task, { language } = {}) {
  const languages = task.languages || [];
  return {
    id: task.id,
    round: task.round,
    title: task.title || task.id,
    subtitle: task.subtitle || '',
    difficulty: task.difficulty || 'L4',
    level: taskLevel(task),
    levelLabel: LEVEL_LABEL[taskLevel(task)],
    timeBudgetMin: task.timeBudgetMin || 45,
    languages,
    language: language && languages.includes(language) ? language : languages[0] || null,
    tags: task.tags || [],
    companies: task.companies || [],
    brief: task.brief || '',
    accent: task.accent || '',
    visibleCases: task.visibleCases ?? 2,
    fileCount: language ? starterFiles(task, language).length : 0,
  };
}

export function specMarkdown(task) {
  const file = path.join(task.dir, 'spec.md');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : task.brief || '';
}

export function rubricMarkdown(task) {
  const file = path.join(task.dir, 'rubric.md');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

export function starterDir(task, language) {
  return path.join(task.dir, 'starter', language);
}

export function starterFiles(task, language) {
  const dir = starterDir(task, language);
  return walkFiles(dir).filter((f) => !f.startsWith('.'));
}

export function referenceDir(task, language) {
  return path.join(task.dir, 'solution', language);
}

export function hasReference(task, language) {
  return fs.existsSync(referenceDir(task, language));
}

export function cases(task) {
  const file = path.join(task.dir, 'cases.json');
  if (!fs.existsSync(file)) return { version: 1, cases: [] };
  return readJson(file);
}

export function visibleCases(task) {
  const all = cases(task).cases || [];
  const limit = task.visibleCases ?? 2;
  const flagged = all.filter((c) => c.visible === true);
  if (flagged.length) return flagged;
  return all.slice(0, limit);
}

export function hiddenCount(task) {
  const all = cases(task).cases || [];
  const visible = new Set(visibleCases(task).map((c) => c.id));
  return all.filter((c) => !visible.has(c.id)).length;
}

export function taskCounts() {
  const counts = { project: 0, dsa: 0, design: 0, behavioral: 0, debug: 0 };
  for (const task of allTasks()) {
    if (counts[task.round] !== undefined) counts[task.round] += 1;
  }
  return counts;
}

export function validateTask(task) {
  const problems = [];
  if (!task.title) problems.push('missing title');
  if (!ROUNDS.includes(task.round)) problems.push(`round must be one of ${ROUNDS.join(', ')}`);
  if (task.round === 'project' || task.round === 'dsa' || task.round === 'debug') {
    const spec = cases(task);
    if (!spec.cases?.length) problems.push('no cases.json cases');
    for (const language of task.languages || []) {
      if (!fs.existsSync(starterDir(task, language))) problems.push(`missing starter/${language}`);
      else if (!starterFiles(task, language).length) problems.push(`starter/${language} is empty`);
    }
  }
  return problems;
}
