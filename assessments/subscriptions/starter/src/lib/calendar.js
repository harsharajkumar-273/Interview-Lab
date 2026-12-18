const MS = 86400000;
exports.day = iso => Date.parse(iso + 'T00:00:00Z') / MS;
exports.date = days => new Date(days * MS).toISOString().slice(0, 10);
exports.utc = (year, month, d) => Date.UTC(year, month, d) / MS;
