/**
 * Turn a repository into a bounded dossier an interviewer can actually read.
 *
 * A repo can be 40k files; a prompt cannot. This picks the files a senior
 * engineer would open first - manifests, entry points, CI config - sketches the
 * tree, and spends the rest of the budget on real source and commit subjects.
 */
import { getCommits, getFile, getLanguages, getReadme, getRepo, getTree } from './client.js';

const SOURCE_EXT = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.java', '.kt', '.go', '.rs', '.rb', '.php', '.cs', '.swift',
  '.c', '.cc', '.cpp', '.h', '.hpp', '.scala', '.ex', '.exs', '.sh', '.sql', '.lua', '.dart', '.vue', '.svelte',
]);

const SKIP_PATH = /(^|\/)(node_modules|vendor|dist|build|out|target|\.next|\.nuxt|coverage|__pycache__|\.venv|venv|Pods|\.git)\//i;
const SKIP_FILE = /(\.min\.(js|css)|\.lock$|package-lock\.json$|yarn\.lock$|pnpm-lock\.yaml$|\.map$|\.snap$|\.svg$|\.png$|\.jpe?g$|\.gif$|\.ico$|\.woff2?$|\.ttf$|\.pdf$|\.csv$|\.zip$)/i;
const TESTISH = /(^|\/)(__tests__|tests?|spec|e2e|fixtures?|mocks?)\//i;

const MANIFESTS = [
  ['package.json', 2200],
  ['requirements.txt', 900],
  ['pyproject.toml', 1200],
  ['go.mod', 900],
  ['Cargo.toml', 900],
  ['pom.xml', 1200],
  ['build.gradle', 900],
  ['composer.json', 800],
  ['Gemfile', 600],
  ['Dockerfile', 900],
  ['docker-compose.yml', 900],
  ['docker-compose.yaml', 900],
  ['Makefile', 700],
  ['.env.example', 600],
  ['tsconfig.json', 600],
  ['vite.config.ts', 600],
  ['next.config.js', 600],
];

const ENTRYPOINT = /(^|\/)(index|main|app|server|bootstrap|cli|entry|manage)\.[a-z]+$/i;
const ENTRY_DIR = /^(src|app|lib|cmd|pkg|internal|core|server|api)\//i;

function isSource(filePath) {
  const dot = filePath.lastIndexOf('.');
  return dot !== -1 && SOURCE_EXT.has(filePath.slice(dot).toLowerCase());
}

export function pickCodeFiles(paths, { limit = 9, prefer = [] } = {}) {
  const usable = paths.filter(
    (filePath) => isSource(filePath) && !SKIP_PATH.test(filePath) && !SKIP_FILE.test(filePath) && !TESTISH.test(filePath),
  );
  const scored = usable.map((filePath) => {
    const depth = filePath.split('/').length;
    let score = 100 - depth * 12;
    if (ENTRYPOINT.test(filePath)) score += 55;
    if (ENTRY_DIR.test(filePath)) score += 12;
    if (/\.(ts|tsx|py|java|go|rs|rb|cpp|js)$/i.test(filePath)) score += 4;
    if (/(^|\/)(readme|license|changelog)/i.test(filePath)) score -= 40;
    if (prefer.some((needle) => filePath.toLowerCase().includes(String(needle).toLowerCase()))) score += 40;
    return { filePath, score };
  });
  return scored
    .sort((a, b) => b.score - a.score || a.filePath.length - b.filePath.length)
    .slice(0, limit)
    .map((entry) => entry.filePath);
}

export function summariseTree(paths, { maxDirs = 14, maxListed = 70 } = {}) {
  const dirs = new Map();
  const files = [];
  for (const filePath of paths) {
    if (SKIP_PATH.test(filePath)) continue;
    if (SKIP_FILE.test(filePath)) continue;
    const parts = filePath.split('/');
    if (parts.length > 1) {
      const top = parts[0];
      dirs.set(top, (dirs.get(top) || 0) + 1);
    } else {
      files.push(filePath);
    }
  }
  const dirLines = [...dirs.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxDirs)
    .map(([dir, count]) => `${dir}/ (${count} file${count === 1 ? '' : 's'})`);
  const listed = files
    .filter((filePath) => !SKIP_FILE.test(filePath))
    .slice(0, maxListed);
  return { dirLines, rootFiles: listed, dirCount: dirs.size, fileCount: paths.length };
}

async function fetchManifests(full, visible) {
  const out = [];
  for (const [name, cap] of MANIFESTS) {
    const hit = visible.find((filePath) => filePath === name || filePath.endsWith(`/${name}`));
    if (!hit) continue;
    const content = await getFile(full, hit, { maxChars: cap });
    if (content) out.push({ path: hit, content });
  }
  const workflows = visible.filter((filePath) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(filePath)).slice(0, 2);
  for (const filePath of workflows) {
    const content = await getFile(full, filePath, { maxChars: 800 });
    if (content) out.push({ path: filePath, content });
  }
  return out;
}

/**
 * @returns {Promise<{text:string, stats:object, repo:object}>} a bounded dossier
 */
export async function buildDigest(full, { budgetChars = 26000, codeFiles = 9 } = {}) {
  const repo = await getRepo(full);
  const branch = repo.default_branch || 'main';
  const [languages, readme, tree, commits] = await Promise.all([
    getLanguages(full),
    getReadme(full, { maxChars: 5000 }),
    getTree(full, branch),
    getCommits(full, { limit: 15 }),
  ]);

  const visible = tree.filter((filePath) => !SKIP_PATH.test(filePath));
  const structure = summariseTree(tree);
  const manifestFiles = await fetchManifests(full, visible);

  const wanted = pickCodeFiles(visible, {
    limit: codeFiles,
    prefer: (repo.topics || []).slice(0, 3),
  });
  const sourceFiles = [];
  for (const filePath of wanted) {
    const content = await getFile(full, filePath, { maxChars: 3000 });
    if (content && content.trim()) sourceFiles.push({ path: filePath, content });
  }

  const totalKb = Object.values(languages).reduce((sum, lines) => sum + Number(lines || 0), 0);
  const langLine = Object.entries(languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, lines]) => `${name} ${totalKb ? Math.round((lines / totalKb) * 100) : 0}%`)
    .join(', ');

  const lines = [];
  lines.push(`# Repository dossier: ${repo.full_name}`);
  lines.push('');
  lines.push(`- URL: ${repo.html_url}`);
  lines.push(`- Owner/name: ${repo.full_name} · default branch \`${branch}\` · ${repo.private ? '**private**' : 'public'}`);
  lines.push(`- Description: ${repo.description || '(none set)'}`);
  lines.push(`- Primary language: ${repo.language || '(unknown)'}${langLine ? ` · mix: ${langLine}` : ''}`);
  lines.push(`- Size: ~${Math.max(1, Math.round((repo.size || 0) / 1024))} MB · ${tree.length} files indexed · ${visible.length} after ignoring build output`);
  lines.push(`- Stars ${repo.stargazers_count || 0} · forks ${repo.forks_count || 0} · open issues ${repo.open_issues_count || 0}`);
  lines.push(`- Created ${String(repo.created_at || '').slice(0, 10)} · last push ${String(repo.pushed_at || '').slice(0, 10)}`);
  if ((repo.topics || []).length) lines.push(`- Topics: ${repo.topics.join(', ')}`);
  if (repo.homepage) lines.push(`- Homepage: ${repo.homepage}`);
  lines.push('');

  lines.push('## Structure (directories, by file count)');
  for (const line of structure.dirLines) lines.push(`- ${line}`);
  if (structure.rootFiles.length) {
    lines.push('');
    lines.push(`## Root files`);
    lines.push(structure.rootFiles.slice(0, 40).join(', '));
  }
  lines.push('');

  if (readme) {
    lines.push('## README (excerpt)');
    lines.push('```markdown');
    lines.push(readme.trim().slice(0, 5000));
    lines.push('```');
    lines.push('');
  }

  if (manifestFiles.length) {
    lines.push('## Build and dependency manifests');
    for (const file of manifestFiles) {
      lines.push(`### ${file.path}`);
      lines.push(`\`\`\`${file.path.endsWith('.json') ? 'json' : ''}`);
      lines.push(file.content.trim());
      lines.push('```');
    }
    lines.push('');
  }

  if (sourceFiles.length) {
    lines.push('## Source files (excerpts, chosen for depth and entry-point role)');
    for (const file of sourceFiles) {
      lines.push(`### ${file.path}`);
      lines.push('```');
      lines.push(file.content.trim());
      lines.push('```');
    }
    lines.push('');
  }

  if (commits.length) {
    lines.push('## Recent commits (newest first)');
    for (const commit of commits) {
      lines.push(`- ${String(commit.at || '').slice(0, 10)} ${commit.sha} ${commit.message}${commit.author ? ` — ${commit.author}` : ''}`);
    }
    lines.push('');
  }

  let text = lines.join('\n');
  if (text.length > budgetChars) {
    text = `${text.slice(0, budgetChars)}\n\n[... dossier truncated at ${budgetChars} characters ...]`;
  }

  return {
    text,
    stats: {
      files: tree.length,
      visibleFiles: visible.length,
      dirs: structure.dirCount,
      codeFiles: sourceFiles.length,
      manifests: manifestFiles.length,
      commits: commits.length,
      chars: text.length,
    },
    repo: {
      full: repo.full_name,
      name: repo.name,
      owner: repo.owner?.login || String(full).split('/')[0],
      url: repo.html_url,
      description: repo.description || '',
      private: Boolean(repo.private),
      fork: Boolean(repo.fork),
      stars: repo.stargazers_count || 0,
      forks: repo.forks_count || 0,
      issues: repo.open_issues_count || 0,
      language: repo.language || '',
      languages,
      topics: repo.topics || [],
      homepage: repo.homepage || '',
      defaultBranch: branch,
      createdAt: repo.created_at || null,
      pushedAt: repo.pushed_at || null,
      sizeKb: repo.size || 0,
    },
  };
}
