const crypto = require('crypto');

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
}

function hashInviteToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createInviteToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function signPortalToken(payload, secret, expiresInSeconds = 60 * 60 * 12) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `${header}.${body}.${signature}`;
}

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAdminKey(event, area='commercial') {
  const expected = area==='forensics'?process.env.ADMIN_PASSWORD:process.env.COMMERCIAL_ADMIN_PASSWORD;
  if(area!=='forensics' && expected===process.env.ADMIN_PASSWORD)return false;
  const provided = event.headers?.['x-admin-key'] || event.headers?.['X-Admin-Key'];
  if (!expected || !provided) return false;
  return timingSafeStringEqual(String(provided), String(expected));
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function verifyPortalToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  if (!timingSafeStringEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(body));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function getBearerToken(event) {
  const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : null;
}

function buildInviteUrl(baseUrl, token) {
  const cleanBase = (baseUrl || '/client.html').replace(/\/$/, '');
  return `${cleanBase}?invite=${encodeURIComponent(token)}`;
}

async function sendInviteEmail({to,inviteUrl}) {
  return require('./_mail').send(to,'Your SatyaDigi portal invitation',
    'Activate your account using this private link within 72 hours. If you were not expecting an invitation, ignore this message.',inviteUrl);
}

module.exports = {
  buildInviteUrl,
  createInviteToken,
  escapeHtml,
  getBearerToken,
  hashInviteToken,
  hashPassword,
  sendInviteEmail,
  signPortalToken,
  verifyAdminKey,
  verifyPassword,
  verifyPortalToken,
};
