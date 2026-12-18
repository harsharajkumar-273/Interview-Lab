const { validate } = require('./http/request');
const quote = require('./services/quote');

module.exports = function postQuote(body) {
  const error = validate(body);
  if (error) return { status: 422, error };
  return { status: 200, receipt: quote(body) };
};
