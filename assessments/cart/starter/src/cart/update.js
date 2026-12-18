const valid = require('../domain/quantity');
module.exports = function update(items, prices, method, sku, quantity) {
  if (!Object.hasOwn(prices, sku) || !valid(method, quantity)) return false;
  const previous = items.get(sku) || 0;
  const next = method === 'ADD' ? quantity : quantity;
  if (next > 10) return false;
  if (next === 0) items.delete(sku);
  else items.set(sku, next);
  return true;
};
