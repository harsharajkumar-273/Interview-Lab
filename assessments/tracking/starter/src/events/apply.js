const { rank, closed } = require('../domain/status');

module.exports = function apply(store, event) {
  const current = store.latest.get(event.id);
  if (rank(event.status) < 0) return;
  if (current) {
    if (closed(current.status)) return;
    if (event.at < current.at) return;
    if (rank(event.status) < 0) return;
  }
  store.record(event);
};
