module.exports = function permits(available, used, capacity, units) {
  if (!Number.isInteger(units) || units <= 0) return false;
  return available >= units && units <= capacity;
};
