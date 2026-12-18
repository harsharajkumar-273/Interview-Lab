import fs from 'node:fs';
import path from 'node:path';
import { paths, readJson } from './paths.js';

/**
 * Minimal .env loader (zero dependencies). Values already present in the
 * process environment win, so `GOOGLE_API_KEY=... node src/cli.js` overrides
 * the file. Never logs values.
 */
export function loadEnvFile(file = path.join(paths.root, '.env')) {
  if (!fs.existsSync(file)) return { loaded: false, file, keys: [] };
  const keys = [];
  const raw = fs.readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
      keys.push(key);
    }
  }
  return { loaded: true, file, keys };
}

export const PROVIDERS = {
  gemini: { label: 'Google Gemini', keyVars: ['GOOGLE_API_KEY', 'GEMINI_API_KEY'] },
  openai: { label: 'OpenAI', keyVars: ['OPENAI_API_KEY'] },
  anthropic: { label: 'Anthropic Claude', keyVars: ['ANTHROPIC_API_KEY'] },
  mistral: { label: 'Mistral AI', keyVars: ['MISTRAL_API_KEY'] },
  mock: { label: 'Offline mock (no LLM)', keyVars: [] },
};

let cached = null;

export function config() {
  if (cached) return cached;
  const base = readJson(path.join(paths.config, 'default.json'));
  const local = readJson(path.join(paths.config, 'local.json'), null);
  const merged = deepMerge(base, local || {});
  const env = process.env;

  merged.llm.provider = (env.LLM_PROVIDER || merged.llm.provider || 'gemini').toLowerCase();
  if (env.LLM_TEMPERATURE) merged.llm.temperature = Number(env.LLM_TEMPERATURE);
  if (env.LLM_MAX_OUTPUT_TOKENS) merged.llm.maxOutputTokens = Number(env.LLM_MAX_OUTPUT_TOKENS);
  if (env.LLM_TIMEOUT_MS) merged.llm.timeoutMs = Number(env.LLM_TIMEOUT_MS);
  if (env.LAB_PORT) merged.server = { ...(merged.server || {}), port: Number(env.LAB_PORT) };
  if (!merged.server) merged.server = { port: 7373 };

  cached = merged;
  return merged;
}

export function providerKey(provider = config().llm.provider) {
  const spec = PROVIDERS[provider];
  if (!spec) return { provider, key: null, envVar: null, label: provider };
  for (const envVar of spec.keyVars) {
    const value = process.env[envVar];
    if (value && value.trim()) return { provider, key: value.trim(), envVar, label: spec.label };
  }
  return { provider, key: null, envVar: spec.keyVars[0] || null, label: spec.label };
}

/** Resolve the provider actually usable right now (falls back to `mock`). */
export function activeProvider() {
  const wanted = config().llm.provider;
  const { key, label } = providerKey(wanted);
  if (wanted === 'mock') return { provider: 'mock', model: null, live: false, reason: 'LLM_PROVIDER=mock', label };
  if (!key) {
    return {
      provider: 'mock',
      model: null,
      live: false,
      requested: wanted,
      reason: `no API key for ${label} (set ${PROVIDERS[wanted]?.keyVars?.join(' or ') || 'a key'})`,
      label,
    };
  }
  return { provider: wanted, model: modelFor('strong'), live: true, label };
}

export function modelFor(tier = 'fast') {
  const cfg = config();
  const provider = cfg.llm.provider;
  const envModel = process.env.LLM_MODEL;
  if (envModel) return envModel;
  const tierEnv = tier === 'strong' ? process.env.LLM_MODEL_STRONG : process.env.LLM_MODEL_FAST;
  if (tierEnv) return tierEnv;
  const models = cfg.llm.models[provider] || cfg.llm.models.gemini;
  return models[tier] || models.fast;
}

function deepMerge(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return b ?? a;
  if (typeof a !== 'object' || a === null) return b ?? a;
  if (typeof b !== 'object' || b === null) return b ?? a;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = deepMerge(a[k], v);
  return out;
}
