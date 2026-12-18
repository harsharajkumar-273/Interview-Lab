exports.MAX_ATTEMPTS = 3;
exports.success = status => status >= 200 && status < 300;
exports.transient = status => (status >= 500 && status < 600);
