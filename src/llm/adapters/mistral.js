import { postJson, normalizeMessages } from './http.js';

/** Mistral AI (OpenAI-compatible chat completions). */
export async function chat({
  apiKey,
  model,
  system,
  messages,
  temperature = 0.35,
  maxOutputTokens = 2048,
  json = false,
  timeoutMs = 120000,
  baseUrl = process.env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1',
}) {
  const { system: sys, messages: msgs } = normalizeMessages(system, messages);
  const payload = {
    model,
    messages: [...(sys ? [{ role: 'system', content: sys }] : []), ...msgs],
    temperature,
    max_tokens: maxOutputTokens,
    ...(json ? { response_format: { type: 'json_object' } } : {}),
  };
  const data = await postJson(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    headers: { authorization: `Bearer ${apiKey}` },
    body: payload,
    timeoutMs,
    provider: 'mistral',
  });
  const text = (data?.choices?.[0]?.message?.content || '').trim();
  return {
    provider: 'mistral',
    model,
    text,
    finishReason: data?.choices?.[0]?.finish_reason || null,
    usage: {
      inputTokens: data?.usage?.prompt_tokens ?? null,
      outputTokens: data?.usage?.completion_tokens ?? null,
      totalTokens: data?.usage?.total_tokens ?? null,
    },
  };
}
