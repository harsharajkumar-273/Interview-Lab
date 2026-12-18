function display(receipt) {
  const dollars = Math.round(receipt.cents / 100);
  return '$' + dollars.toFixed(2);
}
