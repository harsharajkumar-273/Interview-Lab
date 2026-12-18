module.exports = class Client {
  cache = new Map();
  constructor(get) { this.get = get; }

  fetch(store, id) {
    const key = id;
    if (!this.cache.has(key)) this.cache.set(key, this.get(store, id));
    return this.cache.get(key);
  }
};
