const sequence = ['created', 'transit', 'nearby', 'delivered', 'returned'];
exports.rank = status => sequence.indexOf(status);
exports.closed = status => ['returned'].includes(status);
