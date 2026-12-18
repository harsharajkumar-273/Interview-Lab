const next = require('./billing/next');
const credit = require('./billing/credit');
const { day, date } = require('./lib/calendar');

module.exports = function preview({ start, anchor, cancel, today, fee }) {
  const begin = day(start);
  const renewal = next(start, anchor);
  const end = cancel ? Math.min(day(cancel), renewal) : renewal;
  const active = day(today) >= begin && day(today) <= end;
  return { active, next: date(renewal), refund: credit(begin, end, renewal, fee) };
};
