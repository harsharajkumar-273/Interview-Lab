const { savings, delivery } = require('../domain/promotions');
const { taxOn } = require('../domain/tax');

module.exports = function quote({ lines, coupon, member, taxBps = 0 }) {
  const subtotal = lines.reduce((sum, line) => sum + line.unitCents * line.quantity, 0);
  const discount = savings(subtotal, coupon);
  const net = subtotal - discount;
  const shipping = delivery(net, member);
  const tax = taxOn(subtotal, taxBps);
  return { subtotal, discount, shipping, tax, total: net + shipping + tax };
};
