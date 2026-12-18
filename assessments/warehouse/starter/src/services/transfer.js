const permits = require('../domain/limits');
module.exports = function transfer(state, bins, from, to, units) {
  if (!Object.hasOwn(bins, from) || !Object.hasOwn(bins, to)) return false;
  if (!permits(state[from], state[to], bins[to][1], units)) return false;
  state[from] -= units;
  state[to] += units;
  return true;
};
