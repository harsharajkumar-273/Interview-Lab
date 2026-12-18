module.exports = class Outbox {
  sent = new Set();
  key(id, channel) { return String(id); }
  done(key) { return this.sent.has(key); }
  mark(key) { this.sent.add(key); }
};
