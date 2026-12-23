const postgresModule = require('postgres');
const postgres = typeof postgresModule === 'function' ? postgresModule : postgresModule.default;

const connections = new Map();

/**
 * Return a cached postgres.js tagged-template client for the given env var.
 * Configured for serverless functions (short idle timeout, SSL required).
 */
function getDb(envVar = 'DATABASE_URL') {
  const effectiveVar = (envVar === 'DSA_DATABASE_URL' && !process.env.DSA_DATABASE_URL && process.env.DATABASE_URL)
    ? 'DATABASE_URL'
    : envVar;
  const url = process.env[effectiveVar];
  if (!url) {
    throw new Error(`${envVar} environment variable not set.`);
  }
  if (!connections.has(effectiveVar)) {
    const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
    const client = postgres(url, {
      ssl: isLocal ? false : 'require',
      max: 1,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false, // Required for Supabase Transaction Pooler (port 6543)
    });
    connections.set(effectiveVar, client);
  }
  return connections.get(effectiveVar);
}

module.exports = { getDb };
