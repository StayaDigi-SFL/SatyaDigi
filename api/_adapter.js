/**
 * Adapts a Netlify Function handler `(event, context) => { statusCode, headers, body }`
 * to a Vercel Serverless Node.js handler `(req, res) => void`.
 */
async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function wrap(netlifyHandler) {
  return async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'https://satyadigi.com');
      const queryStringParameters = {};
      for (const [k, v] of url.searchParams.entries()) {
        queryStringParameters[k] = v;
      }

      const headers = {};
      for (const [k, v] of Object.entries(req.headers || {})) {
        headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
      }

      // Never trust a Netlify identity supplied by a visitor to the Vercel route.
      delete headers['x-nf-client-connection-ip'];
      const ip = headers['x-vercel-forwarded-for'];
      if (typeof ip === 'string' && require('node:net').isIP(ip)) {
        headers['x-nf-client-connection-ip'] = ip;
      }

      const body = ['GET', 'HEAD'].includes(req.method) ? '' : await readRawBody(req);

      const event = {
        httpMethod: req.method || 'GET',
        path: url.pathname,
        rawUrl: url.href,
        rawQuery: url.search.replace(/^\?/, ''),
        queryStringParameters,
        headers,
        body,
        isBase64Encoded: false,
      };

      const result = await netlifyHandler(event, {});
      const statusCode = (result && result.statusCode) || 200;

      if (result && result.headers) {
        for (const [k, v] of Object.entries(result.headers)) {
          if (v !== undefined) res.setHeader(k, String(v));
        }
      }
      if (result && result.multiValueHeaders) {
        for (const [k, vals] of Object.entries(result.multiValueHeaders)) {
          if (Array.isArray(vals)) res.setHeader(k, vals.map(String));
        }
      }

      res.statusCode = statusCode;
      if (result && result.isBase64Encoded && result.body) {
        res.end(Buffer.from(result.body, 'base64'));
      } else {
        res.end(result && result.body !== undefined ? result.body : '');
      }
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Internal function error' }));
    }
  };
}

module.exports = wrap;
