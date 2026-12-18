const BASIS = 10000;
exports.taxOn = (amount, bps) => Math.floor(amount * bps / BASIS);
