exports.validate = ({ lines, taxBps = 0 }) => {
  if (!Array.isArray(lines) || !lines.length) return 'EMPTY_BASKET';
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) return 'BAD_QUANTITY';
    if (!Number.isInteger(line.unitCents) || line.unitCents < 0) return 'BAD_PRICE';
  }
  if (!Number.isInteger(taxBps) || taxBps < 0) return 'BAD_RATE';
};
