const { scope, matches } = require('../domain/identity');

module.exports = function accept(ledger, request) {
  const key = scope(request);
  const saved = ledger.receipts.get(key);
  if (saved) return matches(saved, request) ? ledger.charge(request) : 'conflict';
  if (!Number.isInteger(request.cents) || request.cents < 1) return 'invalid';

  const receipt = ledger.charge(request);
  ledger.receipts.set(key, receipt);
  return receipt;
};
