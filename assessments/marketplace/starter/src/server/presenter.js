module.exports = function present([store, id, cents, stock, reserved]) {
  return {
    store, id,
    unit_price_cents: cents,
    available_units: stock
  };
};
