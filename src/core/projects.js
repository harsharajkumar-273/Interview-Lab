/**
 * Imported projects (GitHub repositories you own) become interview material.
 *
 * Each import is a directory under imports/<id>/ holding:
 *   project.json  the task-shaped record the catalog reads
 *   spec.md       the dossier the interviewer is given (tree, files, commits, questions)
 *   brief.md      the human-readable analysis shown on the problem page
 */
import fs from 'node:fs';
import path from 'node:path';
import { paths, ensureDir, readJson, writeJson, listDirs } from './paths.js';

export const PROJECT_ID = /^gh-[a-z0-9][a-z0-9._-]*$/i;

export function projectsRoot() {
  return ensureDir(path.join(paths.root, 'imports'));
}

export function projectId(fullName) {
  const raw = String(fullName || '').trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(raw)) throw new Error(`not a GitHub repository: "${fullName}" (expected owner/name)`);
  return `gh-${raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)}`;
}

export function projectDir(id) {
  if (!PROJECT_ID.test(String(id))) throw new Error(`invalid project id: ${id}`);
  return path.join(projectsRoot(), id);
}

export function listProjects() {
  const root = projectsRoot();
  const out = [];
  for (const id of listDirs(root)) {
    const file = path.join(root, id, 'project.json');
    if (!fs.existsSync(file)) continue;
    try {
      const record = readJson(file);
      out.push({
        ...record,
        id: record.id || id,
        round: 'ownership',
        dir: path.join(root, id),
        folder: id,
        imported: true,
        languages: record.languages || [],
      });
    } catch {
      /* skip an unreadable import */
    }
  }
  return out.sort((a, b) => String(b.importedAt).localeCompare(String(a.importedAt)));
}

export function getProject(id) {
  if (!PROJECT_ID.test(String(id))) return null;
  const file = path.join(projectDir(id), 'project.json');
  if (!fs.existsSync(file)) return null;
  const record = readJson(file);
  return { ...record, id: record.id || id, round: 'ownership', dir: projectDir(id), folder: id, imported: true, languages: [] };
}

export function saveProject(record) {
  const dir = ensureDir(projectDir(record.id));
  writeJson(path.join(dir, 'project.json'), record);
  return record;
}

export function writeProjectDocs(id, { spec, brief, digest }) {
  const dir = ensureDir(projectDir(id));
  if (digest !== undefined) fs.writeFileSync(path.join(dir, 'digest.md'), digest);
  if (spec !== undefined) fs.writeFileSync(path.join(dir, 'spec.md'), spec);
  if (brief !== undefined) fs.writeFileSync(path.join(dir, 'brief.md'), brief);
}

export function readProjectDoc(id, name) {
  const file = path.join(projectDir(id), name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

export function removeProject(id) {
  const dir = projectDir(id);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}
