const { compare, windowFor } = require('./paging');

module.exports = function browse(rows, { category, page = 1, size = 2 }) {
  const matches = rows.filter(row => !category || row.category === category);
  const [start, end] = windowFor(page, size);
  const ids = matches.sort(compare).slice(start, end).map(row => row.id);
  return { ids, total: rows.length };
};
