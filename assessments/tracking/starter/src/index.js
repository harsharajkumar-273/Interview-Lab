const Tracking = require('./storage/tracking');
const apply = require('./events/apply');

module.exports = function receive(batch) {
  const store = new Tracking();
  for (const [id, at, status] of batch) apply(store, { id, at, status });
  return store.snapshot();
};
