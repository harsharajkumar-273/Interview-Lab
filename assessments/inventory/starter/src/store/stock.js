module.exports = class Stock {
  constructor(available) {
    this.holds = new Map();
    this.available = available;
    this.version = 0;
  }

  adjust(delta) {
    this.available += delta;
    this.version += 1;
  }
};
