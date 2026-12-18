/**
 * GitHub REST client. No dependencies: plain fetch against api.github.com.
 *
 * Auth is a personal access token from .env (GITHUB_TOKEN or GH_TOKEN) or the
 * gh CLI's stored token. Without a token the client falls back to public data
 * for GITHUB_USER. The token never leaves this process and never reaches a model.
 */

const DEFAULT_API = 'https://api.github.com';

export function githubSettings() {
  const token = String(process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  const user = String(process.env.GITHUB_USER || process.env.GITHUB_OWNER || '').trim();
  const includePrivate = /^(1|true|yes|on)$/i.test(String(process.env.GITHUB_INCLUDE_PRIVATE || ''));
  return {
    token,
    user,
    includePrivate,
    api: String(process.env.GITHUB_API_BASE || DEFAULT_API).replace(/\/+$/, ''),
  };
}

export function githubStatus() {
  const settings = githubSettings();
  return {
    configured: Boolean(settings.token || settings.user),
    authenticated: Boolean(settings.token),
    user: settings.user || null,
    includePrivate: settings.includePrivate,
    api: settings.api,
    hint: settings.token
      ? 'token found - private repositories are available when you allow them per import'
      : settings.user
        ? `no token: only public repositories of ${settings.user} are visible (60 requests/hour)`
        : 'set GITHUB_TOKEN (and optionally GITHUB_USER) in .env, then restart the server',
  };
}

class GitHubError extends Error {
  constructor(message, { status = 0, rateLimit = null } = {}) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.rateLimit = rateLimit;
  }
}

async function request(path, { method = 'GET', accept = 'application/vnd.github+json', body } = {}) {
  const settings = githubSettings();
  const headers = {
    accept,
    'x-github-api-version': '2022-11-28',
    'user-agent': 'maang-interview-lab',
  };
  if (settings.token) headers.authorization = `Bearer ${settings.token}`;
  if (body) headers['content-type'] = 'application/json';

  let response;
  try {
    response = await fetch(`${settings.api}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (err) {
    throw new GitHubError(`could not reach ${settings.api} (${err.message}) - check your network or GITHUB_API_BASE`);
  }

  const remaining = response.headers.get('x-ratelimit-remaining');
  const reset = response.headers.get('x-ratelimit-reset');
  const rateLimit = remaining === null ? null : { remaining: Number(remaining), reset: reset ? Number(reset) : null };

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    let detail = text.slice(0, 300);
    try {
      detail = JSON.parse(text).message || detail;
    } catch {
      /* keep the raw text */
    }
    if (response.status === 401) throw new GitHubError('GitHub rejected the token (401) - check GITHUB_TOKEN in .env', { status: 401 });
    if (response.status === 403 && rateLimit?.remaining === 0) {
      const when = rateLimit.reset ? new Date(rateLimit.reset * 1000).toISOString().slice(11, 16) : 'later';
      throw new GitHubError(`GitHub rate limit reached - add a GITHUB_TOKEN or wait until ${when} UTC (public limit: 60/hour)`, { status: 403, rateLimit });
    }
    if (response.status === 404) throw new GitHubError(`not found on GitHub: ${path} (404)`, { status: 404 });
    throw new GitHubError(`GitHub error ${response.status}: ${detail}`, { status: response.status, rateLimit });
  }

  if (accept.includes('raw') || accept.includes('html')) return { text: await response.text(), rateLimit };
  const data = await response.json().catch(() => null);
  return { data, rateLimit };
}

export async function listRepos({ includeForks = false, includePrivate = false, limit = 200 } = {}) {
  const settings = githubSettings();
  if (!settings.token && !settings.user) {
    throw new GitHubError('GitHub is not configured - set GITHUB_TOKEN or GITHUB_USER in .env and restart');
  }
  const repos = [];
  const perPage = 100;
  for (let page = 1; page <= 3 && repos.length < limit; page += 1) {
    const path = settings.token
      ? `/user/repos?per_page=${perPage}&page=${page}&sort=pushed&affiliation=owner`
      : `/users/${encodeURIComponent(settings.user)}/repos?per_page=${perPage}&page=${page}&sort=pushed&type=owner`;
    const { data } = await request(path);
    if (!Array.isArray(data) || !data.length) break;
    for (const repo of data) {
      if (repo.archived) continue;
      if (repo.fork && !includeForks) continue;
      if (repo.private && !(includePrivate || settings.includePrivate)) continue;
      repos.push({
        full: repo.full_name,
        name: repo.name,
        owner: repo.owner?.login || '',
        description: repo.description || '',
        private: Boolean(repo.private),
        fork: Boolean(repo.fork),
        archived: Boolean(repo.archived),
        stars: repo.stargazers_count || 0,
        forks: repo.forks_count || 0,
        language: repo.language || '',
        topics: repo.topics || [],
        sizeKb: repo.size || 0,
        defaultBranch: repo.default_branch || 'main',
        pushedAt: repo.pushed_at || null,
        createdAt: repo.created_at || null,
        url: repo.html_url || `https://github.com/${repo.full_name}`,
      });
    }
    if (data.length < perPage) break;
  }
  return repos.sort((a, b) => String(b.pushedAt).localeCompare(String(a.pushedAt)));
}

export async function getRepo(full) {
  const { data } = await request(`/repos/${full}`);
  return data;
}

export async function getLanguages(full) {
  const { data } = await request(`/repos/${full}/languages`);
  return data || {};
}

export async function getReadme(full, { maxChars = 6000 } = {}) {
  try {
    const { text } = await request(`/repos/${full}/readme`, { accept: 'application/vnd.github.raw' });
    return String(text || '').slice(0, maxChars);
  } catch {
    return '';
  }
}

export async function getTree(full, branch) {
  try {
    const { data } = await request(`/repos/${full}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
    return (data?.tree || []).filter((entry) => entry.type === 'blob').map((entry) => entry.path);
  } catch (err) {
    if (err.status === 404) return [];
    throw err;
  }
}

export async function getFile(full, filePath, { maxChars = 4000 } = {}) {
  try {
    const { text } = await request(`/repos/${full}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}`, {
      accept: 'application/vnd.github.raw',
    });
    return String(text || '').slice(0, maxChars);
  } catch {
    return '';
  }
}

export async function getCommits(full, { limit = 15 } = {}) {
  try {
    const { data } = await request(`/repos/${full}/commits?per_page=${limit}`);
    return (data || []).map((commit) => ({
      sha: String(commit.sha || '').slice(0, 7),
      message: String(commit.commit?.message || '').split('\n')[0].slice(0, 160),
      author: commit.commit?.author?.name || commit.author?.login || '',
      at: commit.commit?.author?.date || null,
    }));
  } catch {
    return [];
  }
}

export { GitHubError };
