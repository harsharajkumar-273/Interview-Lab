const deliver = require('./worker/deliver');
const Outbox = require('./store/outbox');
module.exports = function execute(requests) {
  const outbox = new Outbox();
  return requests.map(([id, channel, outcomes]) =>
    deliver(outbox, id, channel, outcomes));
};
