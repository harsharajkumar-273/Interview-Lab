module.exports = (method, quantity) => {
  if (!Number.isInteger(quantity)) return false;
  if (method === 'ADD') return quantity > 0;
  return method === 'SET' && quantity > 0;
};
