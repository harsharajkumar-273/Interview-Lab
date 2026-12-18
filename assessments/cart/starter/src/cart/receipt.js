module.exports = function receipt(items, prices) {
  let total = 0;
  for (const [sku, quantity] of items) {
    total += prices[sku];
  }
  return { quantities: Object.fromEntries(items), total };
};
