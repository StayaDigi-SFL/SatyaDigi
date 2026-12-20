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

async function sendInviteEmail({ to, fullName, orgName, inviteUrl }) {
  if (!process.env.RESEND_API_KEY || !to || !inviteUrl) return false;
  const absoluteUrl = inviteUrl.startsWith('http')
    ? inviteUrl
    : `${(process.env.URL || 'https://satyadigi.com').replace(/\/$/, '')}${inviteUrl.startsWith('/') ? '' : '/'}${inviteUrl}`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'SatyaDigi Client Portal <alerts@satyadigi.com>',
        to: [to],
        subject: `Your SatyaDigi Client Portal Invite${orgName ? ` — ${orgName}` : ''}`,
        html: `<div style="font-family:Georgia,serif;max-width:600px;background:#1a1a1a;color:#ffffff;padding:36px;border:1px solid #333;"><h2 style="letter-spacing:4px;margin-top:0;">SATYADIGI FORENSICS</h2><p>Hello ${escapeHtml(fullName || 'Client')},</p><p>You have been invited to access the SatyaDigi Digital Security Audit Client Portal${orgName ? ` for <strong>${escapeHtml(orgName)}</strong>` : ''}.</p><p style="margin:28px 0;"><a href="${escapeHtml(absoluteUrl)}" style="background:#8FC7FF;color:#1a1a1a;padding:12px 24px;text-decoration:none;font-family:monospace;font-size:13px;letter-spacing:1px;">ACTIVATE PORTAL ACCESS</a></p><p style="color:#aaa;font-size:13px;">This invite link expires in 72 hours. If you need assistance, reply to info@satyadigi.com.</p></div>`,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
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
