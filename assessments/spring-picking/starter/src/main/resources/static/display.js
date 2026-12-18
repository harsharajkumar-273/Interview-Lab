function display(bin) {
  if (bin.onHand <= bin.reorderPoint) return 'Low';
  if (bin.onHand === 0) return 'Empty';
  return 'Ready';
}
