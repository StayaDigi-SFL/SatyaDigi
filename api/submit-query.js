const wrap = require("./_adapter");
module.exports = wrap(require("../netlify/functions/submit-query").handler);
