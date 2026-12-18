import { postJson, normalizeMessages } from './http.js';

/** Anthropic Messages API. */
export async function chat({
  apiKey,
  model,
  system,
  messages,
  temperature = 0.35,
  maxOutputTokens = 2048,
  timeoutMs = 120000,
  baseUrl = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com/v1',
}) {
  const { system: sys, messages: msgs } = normalizeMessages(system, messages);
  const body = {
    model,
    max_tokens: maxOutputTokens,
    temperature,
    messages: msgs.map((m) => ({ role: m.role, content: m.content })),
    ...(sys ? { system: sys } : {}),
  };
  const data = await postJson(`${baseUrl.replace(/\/$/, '')}/messages`, {
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': process.env.ANTHROPIC_VERSION || '2023-06-01',
    },
    body,
    timeoutMs,
    provider: 'anthropic',
  });
  const text = (data?.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();
  return {
    provider: 'anthropic',
    model,
    text,
    finishReason: data?.stop_reason || null,
    usage: {
      inputTokens: data?.usage?.input_tokens ?? null,
      outputTokens: data?.usage?.output_tokens ?? null,
      totalTokens:
        (data?.usage?.input_tokens ?? 0) + (data?.usage?.output_tokens ?? 0) || null,
    },
  };
}
