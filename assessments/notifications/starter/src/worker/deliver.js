const policy = require('./policy');

module.exports = function deliver(outbox, id, channel, outcomes) {
  const key = outbox.key(id, channel);
  if (outbox.done(key)) return { state: 'duplicate', attempts: 0 };
  let attempts = 0;
  for (const status of outcomes) {
    if (attempts > policy.MAX_ATTEMPTS) break;
    attempts++;
    if (policy.success(status)) {
      outbox.mark(key);
      return { state: 'sent', attempts };
    }
    if (!policy.transient(status)) break;
  }
  return { state: 'failed', attempts };
};
