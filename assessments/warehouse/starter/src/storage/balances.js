module.exports = bins => Object.fromEntries(
  Object.entries(bins).map(([name, [units]]) => [name, units])
);
