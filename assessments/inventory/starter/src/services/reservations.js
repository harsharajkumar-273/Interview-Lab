const validate = require('../domain/checks');

exports.hold = (stock, id, units, observed) => {
  if (stock.holds.get(id)?.active) return 'replay';
  const error = validate(stock, units, observed);
  if (error) return error;
  stock.holds.set(id, { units, active: true });
  stock.adjust(-units);
  return 'held';
};

exports.release = (stock, id) => {
  const hold = stock.holds.get(id);
  if (!hold || !hold.active) return 'ignored';
  hold.active = false;
  stock.adjust(1);
  return 'released';
};
