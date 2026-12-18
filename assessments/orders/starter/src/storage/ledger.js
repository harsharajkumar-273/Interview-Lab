module.exports = class Ledger {
  constructor() {
    this.charges = [];
    this.receipts = new Map();
  }

  charge({ shop, order, cents }) {
    const id = 'ch_' + (this.charges.length + 1);
    this.charges.push({ id, shop, order, cents });
    return { id, order, cents };
  }
};
