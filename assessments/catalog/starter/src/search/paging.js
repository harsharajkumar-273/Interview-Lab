exports.compare = (a, b) => a.cents - b.cents;

exports.windowFor = (page, size) => {
  const start = page - 1;
  return [start, start + size];
};
