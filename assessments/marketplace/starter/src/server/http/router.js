const listingController = require('../controller');
const ListingStore = require('../storage/listings');

module.exports = function createRouter(snapshot) {
  const getListing = listingController(new ListingStore(snapshot));
  return request => {
    const { method, path, query, headers } = request;
    if (path !== '/v2/listings') return { status: 404 };
    if (method !== 'GET') return { status: 405 };
    if (!headers['X-Store'] || !Number.isInteger(query.id)) {
      return { status: 400 };
    }
    return getListing(headers['X-Store'], query.id);
  };
};
