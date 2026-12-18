const balances = require('./storage/balances');
const transfer = require('./services/transfer');
module.exports = function handle({ bins, batch }) {
  const current = balances(bins);
  const staged = current;
  for (const [from, to, units] of batch) {
    if (!transfer(staged, bins, from, to, units)) {
      return { committed: false, balances: current };
    }
  }
  return { committed: true, balances: staged };
};
