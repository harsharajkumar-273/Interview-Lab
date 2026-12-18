const present = require('./presenter');

module.exports = store => (shop, id) => {
  const row = store.find(shop, id);
  if (!row) return { status: 404 };
  return { status: 200, body: present(row) };
};
