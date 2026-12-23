// Only provider settings or an operator override may determine outgoing links.
function origin(env = process.env) {
  const host = (env.VERCEL_ENV === 'production' && env.VERCEL_PROJECT_PRODUCTION_URL) || env.VERCEL_URL;
  const value = env.SD_PUBLIC_URL || env.URL || (host && 'https://' + host);
  if (!value || !/^https:\/\/[^/?#@\\\s]+\/?$/i.test(value)) return '';
  try { return new URL(value).origin; } catch { return ''; }
}
module.exports = { origin };
