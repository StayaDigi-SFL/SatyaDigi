const wrap = require("./_adapter");
module.exports = wrap(require("../netlify/functions/auth-request-link").handler);
