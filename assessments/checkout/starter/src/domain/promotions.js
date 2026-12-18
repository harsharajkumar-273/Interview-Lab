const FREE_AT = 5000;
const STANDARD_FEE = 499;

exports.savings = (subtotal, coupon) =>
  coupon === 'SAVE10' ? Math.round(subtotal / 10) : 0;

exports.delivery = (net, member) =>
  member || net > FREE_AT ? 0 : STANDARD_FEE;
