const { list } = require('./storage/products');
const browse = require('./search/browse');

module.exports = function search({ products, query }) {
  const rows = list(products);
  return browse(rows, query);
};
