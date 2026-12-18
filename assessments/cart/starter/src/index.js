const update = require('./cart/update');
const receipt = require('./cart/receipt');
module.exports = function replay({ prices, requests }) {
  const items = new Map();
  const accepted = requests.map(([method, sku, quantity]) =>
    update(items, prices, method, sku, quantity));
  return { accepted, ...receipt(items, prices) };
};
