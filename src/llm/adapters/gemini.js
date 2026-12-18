import { postJson, normalizeMessages } from './http.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** Google Gemini (generateContent REST, x-goog-api-key auth). */
export async function chat({
  apiKey,
  model,
  system,
  messages,
  temperature = 0.35,
  maxOutputTokens = 2048,
  json = false,
  timeoutMs = 120000,
}) {
  const { system: sys, messages: msgs } = normalizeMessages(system, messages);
  const body = {
    contents: msgs.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    generationConfig: {
      temperature,
      maxOutputTokens,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (sys) body.systemInstruction = { parts: [{ text: sys }] };

  const data = await postJson(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    headers: { 'x-goog-api-key': apiKey },
    body,
    timeoutMs,
    provider: 'gemini',
  });

  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p.text || '').join('').trim();
  const usage = data?.usageMetadata || {};
  return {
    provider: 'gemini',
    model,
    text,
    finishReason: data?.candidates?.[0]?.finishReason || null,
    blocked: data?.promptFeedback?.blockReason || null,
    usage: {
      inputTokens: usage.promptTokenCount ?? null,
      outputTokens: usage.candidatesTokenCount ?? null,
      totalTokens: usage.totalTokenCount ?? null,
    },
  };
}
