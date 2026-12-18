const createRouter = require('./server/http/router');
const createTransport = require('./web/transport');
const productPage = require('./web/components/product');
const Client = require('./web/client');

// One page session shares a client across navigations. The HTTP boundary is
// in-process so the same fixtures can reproduce the full browsing sequence.
module.exports = function renderSession({ listings, visits }) {
  const dispatch = createRouter(listings);
  const get = createTransport(dispatch);
  const visit = productPage(new Client(get));

  return visits.map(([store, id]) => visit(store, id));
};
