const net=require('node:net');
const crypto=require('node:crypto');
function rateIdentity(headers) {
  // Netlify's connection header only. Never accept a caller's forwarding chain.
  const ip = headers?.['x-nf-client-connection-ip'];
  if (typeof ip !== 'string' || ip.includes('%') || !net.isIP(ip)) return null;
  if (net.isIPv4(ip)) return ip;
  const canonical = new URL('http://['+ip+']/').hostname.slice(1,-1);
  if (canonical.startsWith('::ffff:')) {
    const n = parseInt(canonical.split(':').slice(-2).map(x=>x.padStart(4,'0')).join(''),16);
    return [n>>>24,n>>>16&255,n>>>8&255,n&255].join('.');
  }
  // One connection usually holds a whole /64, so the allowance belongs to the block.
  const [head, tail] = canonical.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(8-left.length-right.length).fill('0'), ...right];
  return groups.slice(0,4).join(':') + '::/64';
}

async function checkRateLimit(sql, key, limit, windowMinutes) {
  const keyHash = crypto.createHash('sha256').update(key).digest('hex');
  const rows = await sql`
    INSERT INTO grow_rate_limits (key_hash, window_start, hit_count)
    VALUES (${keyHash}, NOW(), 1)
    ON CONFLICT (key_hash) DO UPDATE
    SET hit_count = CASE
          WHEN grow_rate_limits.window_start < NOW() - (${windowMinutes} * INTERVAL '1 minute') THEN 1
          ELSE grow_rate_limits.hit_count + 1
        END,
        window_start = CASE
          WHEN grow_rate_limits.window_start < NOW() - (${windowMinutes} * INTERVAL '1 minute') THEN NOW()
          ELSE grow_rate_limits.window_start
        END
    RETURNING hit_count
  `;
  const count = rows[0]?.hit_count;
  if (!Number.isSafeInteger(count) || count < 1) throw Error('Invalid limit response');
  return count <= limit;
}

async function releaseRateLimit(sql, key) {
  const keyHash = crypto.createHash('sha256').update(key).digest('hex');
  await sql`UPDATE grow_rate_limits SET hit_count = GREATEST(hit_count - 1, 0) WHERE key_hash = ${keyHash}`;
}

module.exports={rateIdentity,checkRateLimit,releaseRateLimit};
