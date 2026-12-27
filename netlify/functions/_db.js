const postgresModule = require('postgres');
const postgres = typeof postgresModule === 'function' ? postgresModule : postgresModule.default;

const connections = new Map();

// Distinct database names and roles are required even on one Neon branch.
function separated(env = process.env) {
  try {
    const [a,b] = [env.DATABASE_URL,env.DSA_DATABASE_URL].map(value => new URL(value));
    return [a,b].every(u => ['postgres:', 'postgresql:'].includes(u.protocol) &&
      u.hostname && u.username && u.pathname.length > 1 && !u.searchParams.has('user') && !u.searchParams.has('dbname')) &&
      decodeURIComponent(a.username) !== decodeURIComponent(b.username) &&
      decodeURIComponent(a.pathname) !== decodeURIComponent(b.pathname);
  } catch { return false; }
}
function getDb(envVar = 'DATABASE_URL') {
  // One shared database is allowed only when the owner says so. Forensic records then
  // have no database-level protection from the commercial functions.
  if (envVar === 'DSA_DATABASE_URL' && !separated() && process.env.SD_SHARED_DATABASE !== 'yes') {
    throw new Error('Restricted database requires a separate database and role.');
  }
  const effectiveVar = envVar;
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

module.exports = { getDb, separated };
