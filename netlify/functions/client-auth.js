const { getDb } = require('./_db');
const { ensurePortalSchema } = require('./_portal-schema');
const { createLogger } = require('./_logger');
const {
  buildInviteUrl,
  createInviteToken,
  hashInviteToken,
  hashPassword,
  signPortalToken,
  verifyAdminKey,
  verifyPassword,
} = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

const ok = (data) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(data) });
const fail = (message, code = 400) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify({ success: false, error: message }) });

function getSql() {
  return getDb('DSA_DATABASE_URL');
}

function formatUser(row) {
  return {
    id: row.id,
    client_id: row.client_id,
    name: row.full_name,
    email: row.email,
    role: row.role,
    status: row.status,
  };
}

function formatClient(row) {
  return {
    id: row.client_id,
    name: row.client_name || row.full_name,
    org: row.org || '',
    email: row.client_email || row.email,
    phone: row.phone || '',
    city: row.city || '',
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
  if (event.httpMethod !== 'POST') return fail('Method not allowed', 405);
  const log = createLogger('client-auth', event);

  const secret = process.env.CLIENT_PORTAL_JWT_SECRET;
  if (!secret) return fail('CLIENT_PORTAL_JWT_SECRET environment variable not set.', 500);

  try {
    const sql = getSql();
    await ensurePortalSchema(sql);

    const body = JSON.parse(event.body || '{}');
    const action = body.action || 'login';
    const clientIP = event.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';

    if (action === 'login') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) return fail('Email and password are required.');

      const guard = require('./_guard');
      let attempt;
      try {
        attempt = await guard.reserve([['login:' + guard.visitor(event), 10]]);
      } catch { return { ...guard.unavailable(), headers: { ...HEADERS, 'Retry-After': '60' } }; }
      if (!attempt.allowed) return fail('Too many attempts. Please wait 15 minutes and try again.', 429);

      const rows = await sql`
        SELECT u.*, c.name AS client_name, c.org, c.phone, c.city, c.email AS client_email
        FROM dsa_portal_users u
        JOIN dsa_clients c ON c.id = u.client_id
        WHERE LOWER(u.email) = ${email}
        LIMIT 1
      `;
      const user = rows[0];
      if (!user) return fail('Invalid credentials.', 401);
      if (user.status === 'disabled') return fail('This account has been disabled. Please contact SatyaDigi.', 403);
      if (!user.password_hash) return fail('This account has not been activated yet. Please use your invite link.', 403);
      if (!verifyPassword(password, user.password_hash)) return fail('Invalid credentials.', 401);
      await attempt.release();

      await sql`
        UPDATE dsa_portal_users
        SET last_login_at = NOW(), last_login_ip = ${clientIP}, updated_at = NOW()
        WHERE id = ${user.id}
      `;

      const token = signPortalToken(
        { uid: user.id, cid: user.client_id, role: user.role, ver: user.token_version || 1 },
        secret
      );
      return ok({ success: true, token, user: formatUser(user), client: formatClient(user) });
    }

    if (action === 'validate_invite') {
      const token = String(body.token || '');
      if (!token) return fail('Invite token is required.');
      const tokenHash = hashInviteToken(token);
      const rows = await sql`
        SELECT u.id, u.full_name, u.email, u.role, u.client_id, c.name AS client_name, c.org
        FROM dsa_portal_users u
        JOIN dsa_clients c ON c.id = u.client_id
        WHERE u.invite_token_hash = ${tokenHash}
          AND u.status = 'invited'
          AND u.invite_expires_at > NOW()
        LIMIT 1
      `;
      const invite = rows[0];
      if (!invite) return fail('This invite link is invalid or has expired.', 404);
      return ok({
        success: true,
        invite: {
          name: invite.full_name,
          email: invite.email,
          role: invite.role,
          client_name: invite.client_name,
          org: invite.org || '',
        },
      });
    }

    if (action === 'activate') {
      const token = String(body.token || '');
      const password = String(body.password || '');
      if (!token || !password) return fail('Invite token and password are required.');
      if (password.length < 10) return fail('Password must be at least 10 characters.');

      const tokenHash = hashInviteToken(token);
      const rows = await sql`
        SELECT u.*, c.name AS client_name, c.org, c.phone, c.city, c.email AS client_email
        FROM dsa_portal_users u
        JOIN dsa_clients c ON c.id = u.client_id
        WHERE u.invite_token_hash = ${tokenHash}
          AND u.status = 'invited'
          AND u.invite_expires_at > NOW()
        LIMIT 1
      `;
      const user = rows[0];
      if (!user) return fail('This invite link is invalid or has expired.', 404);

      const passwordHash = hashPassword(password);
      const nextVersion = (user.token_version || 1) + 1;
      await sql`
        UPDATE dsa_portal_users
        SET password_hash = ${passwordHash},
            status = 'active',
            invite_token_hash = NULL,
            invite_expires_at = NULL,
            token_version = ${nextVersion},
            last_login_at = NOW(),
            last_login_ip = ${clientIP},
            updated_at = NOW()
        WHERE id = ${user.id}
      `;

      const authToken = signPortalToken(
        { uid: user.id, cid: user.client_id, role: user.role, ver: nextVersion },
        secret
      );
      return ok({ success: true, token: authToken, user: formatUser(user), client: formatClient(user) });
    }

    if (action === 'seed_owner_invite') {
      if (!verifyAdminKey(event)) return fail('Unauthorised', 401);

      const clientId = Number(body.client_id);
      const fullName = String(body.full_name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      if (!clientId || !fullName || !email) return fail('Client, full name, and email are required.');

      const existing = await sql`SELECT id FROM dsa_portal_users WHERE LOWER(email) = ${email} LIMIT 1`;
      if (existing[0]) return fail('A portal user with this email already exists.');

      const inviteToken = createInviteToken();
      const inviteUrl = buildInviteUrl(process.env.CLIENT_PORTAL_URL || '/client.html', inviteToken);
      const inviteHash = hashInviteToken(inviteToken);
      const expiry = new Date(Date.now() + 1000 * 60 * 60 * 72).toISOString();

      const created = await sql`
        INSERT INTO dsa_portal_users (client_id, full_name, email, role, status, invite_token_hash, invite_expires_at)
        VALUES (${clientId}, ${fullName}, ${email}, 'owner', 'invited', ${inviteHash}, ${expiry})
        RETURNING id, client_id, full_name, email, role, status
      `;

      return ok({
        success: true,
        user: formatUser(created[0]),
        invite_url: inviteUrl,
        email_sent: await require('./_portal-auth').sendInviteEmail({to:email,inviteUrl}),
      });
    }

    return fail('Unknown action.');
  } catch (error) {
    log.error('client-auth error', error);
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ success: false, error: 'Something went wrong. Please try again or contact info@satyadigi.com.', requestId: log.requestId }) };
  }
};

exports.handler = require('./_guard').guardAdmin(exports.handler);
