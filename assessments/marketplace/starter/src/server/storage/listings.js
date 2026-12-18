// The in-memory adapter implements the same lookup contract as the production
// catalog reader. A request uses one snapshot, taken before the first visit.
module.exports = class ListingStore {
  constructor(rows) {
    this.catalogs = new Map();
    for (const row of rows) {
      const [shop, id] = row;
      if (!this.catalogs.has(shop)) this.catalogs.set(shop, new Map());
      this.catalogs.get(shop).set(id, row);
    }
  }

  find(shop, id) {
    return this.catalogs.get(shop)?.get(id) ?? null;
  }
};
