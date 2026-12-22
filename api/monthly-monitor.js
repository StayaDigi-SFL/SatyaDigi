const { timingSafeEqual } = require('node:crypto');
const wrap = require('./_adapter');
const monitor = require('../netlify/functions/monthly-monitor');

// Netlify invokes the scheduled function internally. Vercel invokes this public route.
module.exports = wrap(async event => {
  const deny = statusCode => ({ statusCode, headers: { 'Cache-Control': 'no-store' }, body: '{}' });
  if (event.httpMethod !== 'GET') return deny(405);
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim()) return deny(503);
  const expected = Buffer.from('Bearer ' + secret);
  const actual = Buffer.from(event.headers.authorization || '');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return deny(401);
  const result = await monitor.handler();
  return { ...result, headers: { 'Cache-Control': 'no-store' } };
});
