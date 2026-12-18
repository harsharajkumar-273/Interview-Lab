/**
 * Offline adapter. Deterministic, no network. The caller may pass `mock` with
 * the exact text to return (used by the interview engine so the whole flow is
 * testable, and by `demo` mode). Otherwise a short generic interviewer line is
 * produced from `purpose`.
 */
const LINES = {
  interviewer:
    "(offline mode) Let's keep going. Walk me through the tradeoff you just described, and tell me what breaks first at 10x traffic.",
  hint: '(offline mode) Hint: think about the invariant that must hold on every write path.',
  review:
    '**Code review (offline mode)**\n\n- Look for the invariant that is not enforced on all write paths.\n- Check failure isolation: one bad input must not corrupt shared state.\n- Add a test that fails before your fix and passes after.\n',
  score: '',
};

export async function chat({ mock, purpose = 'interviewer', model = 'mock', messages = [] }) {
  const text =
    typeof mock === 'function'
      ? mock({ purpose, messages })
      : typeof mock === 'string' && mock.length
        ? mock
        : (LINES[purpose] ?? LINES.interviewer);
  return {
    provider: 'mock',
    model,
    text,
    offline: true,
    finishReason: 'stop',
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  };
}
