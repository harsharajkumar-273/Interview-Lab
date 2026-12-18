const { utc } = require('../lib/calendar');

module.exports = function next(start, anchor) {
  const [year, month] = start.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return utc(year, month, anchor);
};
