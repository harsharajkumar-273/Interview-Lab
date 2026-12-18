const toCard = require('../card');

module.exports = function productPage(client) {
  return function visit(shop, id) {
    const response = client.fetch(shop, id);
    if (response.status === 404) return { response, card: null };
    if (response.status !== 200) throw Error('Listing request failed: ' + response.status);
    return { response, card: toCard(response.body) };
  };
};
