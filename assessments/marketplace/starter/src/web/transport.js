// A transport boundary also used by the mobile search client.
module.exports = function createTransport(dispatch) {
  return (store, id) => {
    const response = dispatch({
      method: 'GET',
      path: '/v2/listings',
      query: { id },
      headers: { 'X-Store': store, Accept: 'application/json' }
    });
    return JSON.parse(JSON.stringify(response));
  };
};
