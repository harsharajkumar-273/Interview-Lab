/**
 * Robust JSON extraction for LLM output. Models wrap JSON in fences, add
 * prose, emit trailing commas or smart quotes. We try hard, then fail loudly
 * with the raw text so the caller can retry.
 */
export function extractJson(text, { allowArray = true } = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('empty model response (no JSON to extract)');
  }
  const cleaned = stripFences(text);
  const candidates = [];
  const objStart = cleaned.indexOf('{');
  const arrStart = allowArray ? cleaned.indexOf('[') : -1;
  if (objStart !== -1) candidates.push(balancedSlice(cleaned, objStart, '{', '}'));
  if (arrStart !== -1 && (objStart === -1 || arrStart < objStart)) {
    const slice = balancedSlice(cleaned, arrStart, '[', ']');
    if (slice) candidates.unshift(slice);
  }
  for (const candidate of candidates.filter(Boolean)) {
    for (const attempt of [candidate, sanitize(candidate)]) {
      try {
        return JSON.parse(attempt);
      } catch {
        /* try next */
      }
    }
  }
  throw new Error(`model did not return parseable JSON: ${preview(text)}`);
}

function stripFences(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/```(?:json|javascript|js|ts)?\s*/gi, '')
    .replace(/```/g, '')
    .trim();
}

function balancedSlice(text, start, open, close) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  const lastClose = text.lastIndexOf(close);
  return lastClose > start ? text.slice(start, lastClose + 1) : null;
}

function sanitize(json) {
  return json
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":');
}

export function preview(text, n = 400) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n)}...` : s;
}
