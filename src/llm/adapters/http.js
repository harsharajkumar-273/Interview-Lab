export class LlmError extends Error {
  constructor(message, { status, code, retryable = false, body } = {}) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.body = body;
  }
}

export async function postJson(url, { headers = {}, body, timeoutMs = 120000, provider = 'llm' }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const detail =
        data?.error?.message || data?.message || data?.raw || res.statusText || 'unknown error';
      // Some upstream edges surface quota/saturation as an empty-bodied 404.
      // Those are transient, so retry them like a 429/5xx.
      const emptyBody = !text.trim();
      throw new LlmError(`${provider} HTTP ${res.status}: ${String(detail).slice(0, 500) || '(empty body)'}`, {
        status: res.status,
        retryable:
          res.status === 429 ||
          res.status === 408 ||
          res.status >= 500 ||
          (emptyBody && (res.status === 404 || res.status === 403)),
        body: data,
        code: `${provider}_http_${res.status}`,
      });
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new LlmError(`${provider} timed out after ${timeoutMs}ms`, {
        retryable: true,
        code: `${provider}_timeout`,
      });
    }
    if (err instanceof LlmError) throw err;
    throw new LlmError(`${provider} network error: ${err.message}`, {
      retryable: true,
      code: `${provider}_network`,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeMessages(system, messages) {
  const filtered = (messages || [])
    .filter((m) => m && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role === 'assistant' || m.role === 'model' ? 'assistant' : 'user', content: m.content }));
  // Some providers require the conversation to start with a user turn.
  while (filtered.length && filtered[0].role === 'assistant') filtered.shift();
  if (!filtered.length) filtered.push({ role: 'user', content: 'Continue.' });
  return { system: system || '', messages: filtered };
}
