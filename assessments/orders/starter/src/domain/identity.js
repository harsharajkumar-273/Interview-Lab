exports.scope = ({ shop, key }) => key;

exports.matches = (receipt, request) =>
  receipt.order === request.order;
