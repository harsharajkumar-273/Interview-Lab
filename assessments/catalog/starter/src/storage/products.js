exports.list = rows => rows
  .map(([id, category, cents, active]) => ({ id, category, cents, active }))
  .filter(product => product.active);
