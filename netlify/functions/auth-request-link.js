const crypto = require('crypto');
const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { escapeHtml, signPortalToken } = require('./_portal-auth');
const { upsertGrowUser } = require('./_grow-users');

const HEADERS = {
  'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, '');
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

  const log = createLogger('auth-request-link', event);

  try {
    const body = JSON.parse(event.body || '{}');
    const sql = getDb('DATABASE_URL');

    if(body.action==='workspace-login'){
      const secret=process.env.CLIENT_PORTAL_JWT_SECRET;
      if(!secret)return json(500,{error:'Session secret not configured.'});
      const hash=crypto.createHash('sha256').update(String(body.token||'')).digest('hex');
      const [link]=await sql`UPDATE grow_auth_tokens SET used_at=NOW()
        WHERE token_hash=${hash} AND scan_id IS NULL AND used_at IS NULL AND expires_at>NOW() RETURNING email`;
      if(!link)return json(401,{error:'Link expired or already used. Request a new link.'});
      await upsertGrowUser(sql,{email:link.email,authProvider:'magic_link'});
      return json(200,{portalToken:signPortalToken({type:'grow_user',email:link.email},secret,604800)});
    }

    // Mode 1: Google Sign-In ID token verification
    if (body.action === 'google') {
      const credential = String(body.credential || '').trim();
      const scanId = body.scanId ? String(body.scanId).trim() : null;
      if (!credential) return json(400, { error: 'Google credential is required.' });
      if (!process.env.GOOGLE_CLIENT_ID) return json(503, { error: 'Google Sign-In is not configured yet.' });
      const secret = process.env.CLIENT_PORTAL_JWT_SECRET;
      if (!secret) return json(500, { error: 'Session secret not configured.' });

      const gRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
      const gData = await gRes.json();
      if (!gRes.ok || gData.aud !== process.env.GOOGLE_CLIENT_ID || String(gData.email_verified) !== 'true') {
        log.warn('Invalid Google ID token');
        return json(401, { error: 'Invalid or unverified Google sign-in token.' });
      }

      const email = String(gData.email).trim().toLowerCase();
      const user = await upsertGrowUser(sql, { email, fullName: gData.name || '', authProvider: 'google' });
      const portalToken = signPortalToken({ type: 'grow_user', email, name: user.full_name || gData.name || email }, secret, 60 * 60 * 24 * 7);
      log.info('Google sign-in verified', { email, scanId });
      return json(200, { success: true, email, name: user.full_name || '', setupCompleted: Boolean(user.setup_completed), portalToken });
    }

    // Mode 2: Passwordless Magic Link
    const email = String(body.email || '').trim().toLowerCase();
    const scanId = body.scanId ? String(body.scanId).trim() : null;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json(400, { error: 'Please enter a valid business email address.' });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    await sql`
      INSERT INTO grow_auth_tokens (token_hash, email, scan_id, expires_at)
      VALUES (${tokenHash}, ${email}, ${scanId}, ${expiresAt})
    `;

    const baseUrl = (process.env.URL || 'https://satyadigi.com').replace(/\/$/, '');
    const magicUrl = !scanId ? `${baseUrl}/client.html#access=${rawToken}` : `${baseUrl}/grow/scan?scanId=${encodeURIComponent(scanId || '')}&token=${encodeURIComponent(rawToken)}`;

    const emailSent = false;

    log.info('Magic link generated', { email, scanId, emailSent });
    return json(200, {
      success: true,
      emailSent,
      message: 'Verification email is not configured. Use Google Sign-In or contact info@satyadigi.com.',
    });
  } catch (err) {
    log.error('auth-request-link error', err);
    return json(500, { error: err.message || 'Unable to process sign-in request.', requestId: log.requestId });
  }
};
