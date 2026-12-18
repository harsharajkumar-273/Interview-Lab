import * as gemini from './adapters/gemini.js';
import * as openai from './adapters/openai.js';
import * as anthropic from './adapters/anthropic.js';
import * as mistral from './adapters/mistral.js';
import * as mock from './adapters/mock.js';
import { config, providerKey, activeProvider, PROVIDERS } from '../core/config.js';
import { extractJson, preview } from './json.js';

const ADAPTERS = { gemini, openai, anthropic, mistral, mock };

export const ledger = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  offlineCalls: 0,
  failures: 0,
  modelSwitches: 0,
  lastModel: null,
  lastError: null,
  reset() {
    this.calls = 0;
    this.inputTokens = 0;
    this.outputTokens = 0;
    this.offlineCalls = 0;
    this.failures = 0;
    this.modelSwitches = 0;
    this.lastModel = null;
    this.lastError = null;
  },
  record(result) {
    this.calls += 1;
    if (result.offline) this.offlineCalls += 1;
    this.inputTokens += result.usage?.inputTokens || 0;
    this.outputTokens += result.usage?.outputTokens || 0;
    this.lastModel = result.model;
  },
};

export function llmStatus() {
  const active = activeProvider();
  return {
    ...active,
    available: Object.keys(PROVIDERS),
    configured: config().llm.provider,
    fastModel: active.live ? modelChain('fast')[0] : 'mock',
    strongModel: active.live ? modelChain('strong')[0] : 'mock',
    fastChain: active.live ? modelChain('fast') : ['mock'],
    strongChain: active.live ? modelChain('strong') : ['mock'],
    lastModel: ledger.lastModel,
    lastError: ledger.lastError,
  };
}

/**
 * Ordered models to try for a tier. A retired model or an exhausted quota
 * should degrade to the next entry, never break the session.
 */
export function modelChain(tier = 'fast') {
  const cfg = config().llm;
  const provider = activeProvider().provider;
  if (provider === 'mock') return ['mock'];
  const dedupe = (list) => [...new Set(list.filter(Boolean))];

  const single = process.env.LLM_MODEL;
  const tiered = tier === 'strong' ? process.env.LLM_MODEL_STRONG : process.env.LLM_MODEL_FAST;
  const configured = cfg.models?.[provider]?.[tier];
  const fallbacks = cfg.fallbacks?.[provider]?.[tier] || [];
  if (single) return dedupe([single, ...fallbacks]);
  if (tiered) return dedupe([tiered, ...fallbacks]);
  return dedupe([configured, ...fallbacks]);
}

const RETIRED = /no longer available|not found|unsupported|does not exist|deprecated|not supported/i;

let lastCallAt = 0;
async function paceCalls() {
  const gap = config().llm.minIntervalMs ?? 300;
  const wait = lastCallAt + gap - Date.now();
  if (wait > 0) await sleep(wait);
  lastCallAt = Date.now();
}

/**
 * One LLM turn with a fallback chain.
 * @param {object} opts
 * @param {string} [opts.system]
 * @param {{role:string,content:string}[]} opts.messages
 * @param {'fast'|'strong'} [opts.tier]
 * @param {string} [opts.purpose]
 * @param {boolean} [opts.json]
 * @param {string|Function} [opts.mock] text returned when offline
 */
export async function chatText({
  system,
  messages,
  tier = 'fast',
  purpose = 'interviewer',
  temperature,
  maxOutputTokens,
  json = false,
  mock: mockText,
}) {
  const active = activeProvider();
  const cfg = config().llm;
  const provider = active.provider;
  const adapter = ADAPTERS[provider] || ADAPTERS.mock;
  const { key } = providerKey(provider);
  const retries = cfg.retries ?? 2;
  const chain = modelChain(tier);

  const sweeps = cfg.sweeps ?? 2;
  let lastErr;
  for (let sweep = 0; sweep < sweeps; sweep += 1) {
    if (sweep > 0) await sleep(1200 * sweep);
    for (let index = 0; index < chain.length; index += 1) {
    const model = chain[index];
    if (index > 0) ledger.modelSwitches += 1;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      await paceCalls();
      try {
        const result = await adapter.chat({
          apiKey: key,
          model,
          system,
          messages,
          temperature: temperature ?? cfg.temperature ?? 0.35,
          maxOutputTokens: maxOutputTokens ?? cfg.maxOutputTokens ?? 2048,
          json,
          timeoutMs: cfg.timeoutMs ?? 120000,
          purpose,
          mock: mockText,
        });
        ledger.record(result);
        return { ...result, attempt, fallbackReason: active.reason || null, chainIndex: index };
      } catch (err) {
        lastErr = err;
        ledger.failures += 1;
        ledger.lastError = `${err.message}`.slice(0, 300);
        if (RETIRED.test(err.message || '')) break; // dead model: next in chain
        const fatalAuth = err.status === 401 || (err.status === 403 && !/empty body/i.test(err.message || ''));
        if (fatalAuth) throw err;
        if (attempt === retries || err.retryable === false) break; // move to next model
        await sleep(800 * 2 ** attempt + Math.floor(Math.random() * 250));
        }
      }
    }
  }
  throw lastErr || new Error('no model available');
}

/** LLM turn that must return JSON. Retries once with a stricter nudge. */
export async function chatJson({
  system,
  messages,
  tier = 'fast',
  purpose = 'json',
  mock,
  maxOutputTokens,
  temperature,
  allowArray = true,
}) {
  const strict = `${system || ''}\n\nOUTPUT FORMAT (hard requirement): reply with a single valid JSON document and nothing else. No markdown fences, no commentary before or after.`;

  const first = await chatText({
    system: strict,
    messages,
    tier,
    purpose,
    json: true,
    mock,
    maxOutputTokens,
    temperature,
  });
  try {
    return { data: extractJson(first.text, { allowArray }), raw: first.text, meta: first };
  } catch {
    const retry = await chatText({
      system: strict,
      messages: [
        ...messages,
        { role: 'assistant', content: preview(first.text, 1200) },
        { role: 'user', content: 'That was not valid JSON. Reply again with ONLY the JSON document, no prose, no code fences.' },
      ],
      tier,
      purpose,
      json: true,
      mock,
      maxOutputTokens,
      temperature: 0.1,
    });
    return { data: extractJson(retry.text, { allowArray }), raw: retry.text, meta: retry };
  }
}

/** One-shot health check used by `lab doctor --probe`. */
export async function probe() {
  const started = Date.now();
  try {
    const result = await chatText({
      messages: [{ role: 'user', content: 'Reply with the single word: ready' }],
      maxOutputTokens: 24,
      temperature: 0,
      purpose: 'probe',
      mock: 'ready',
    });
    return { ok: true, model: result.model, ms: Date.now() - started, offline: Boolean(result.offline), text: result.text.slice(0, 40) };
  } catch (err) {
    return { ok: false, ms: Date.now() - started, error: err.message.slice(0, 300) };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { PROVIDERS };
