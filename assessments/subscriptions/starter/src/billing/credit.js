module.exports = function credit(begin, end, renewal, fee) {
  const remaining = renewal - Math.max(begin, end);
  return Math.round(fee / (renewal - begin)) * remaining;
};
