const Ledger = require('./storage/ledger');
const accept = require('./services/accept');

module.exports = function processBatch(batch) {
  const ledger = new Ledger();
  const responses = batch.map(([shop, key, order, cents]) =>
    accept(ledger, { shop, key, order, cents }));
  return { responses, charges: ledger.charges };
};
