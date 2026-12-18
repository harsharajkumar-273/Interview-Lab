const Stock = require('./store/stock');
const { hold, release } = require('./services/reservations');

module.exports = function replay({ available, commands }) {
  const stock = new Stock(available);
  const results = commands.map(args => args.length === 1
    ? release(stock, args[0])
    : hold(stock, ...args));
  return { results, available: stock.available, version: stock.version };
};
