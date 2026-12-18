const usd = require('./currency');

module.exports = function card(listing) {
  return {
    price: usd(listing.unit_price_cents),
    canBuy: listing.available_units > 0
  };
};
