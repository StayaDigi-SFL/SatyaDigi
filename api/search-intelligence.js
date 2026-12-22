const wrap = require("./_adapter");
module.exports = wrap(require("../netlify/functions/search-intelligence").handler);
