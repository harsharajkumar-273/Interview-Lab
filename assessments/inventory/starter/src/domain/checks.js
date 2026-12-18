module.exports = function validate(stock, units, observed) {
  if (observed > stock.version) return 'stale';
  if (!Number.isInteger(units) || units < 1) return 'invalid';
  if (units > stock.available) return 'insufficient';
};
