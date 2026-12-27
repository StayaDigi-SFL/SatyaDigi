const { getDb } = require('./_db');
const { ensurePortalSchema } = require('./_portal-schema');
const { createLogger } = require('./_logger');
const {
  buildInviteUrl,
  createInviteToken,
  getBearerToken,
  hashInviteToken,
  hashPassword,
  sendInviteEmail,
  signPortalToken,
  verifyPassword,
  verifyPortalToken,
} = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const ok = (data) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true, ...data }) });
const fail = (message, code = 400) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify({ success: false, error: message }) });

function getSql() {
  return getDb('DSA_DATABASE_URL');
}

function fmtDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function statusMap(status) {
  switch (status) {
    case 'Scheduled':
      return 'scheduled';
    case 'Report Sent':
      return 'delivered';
    case 'Closed':
      return 'completed';
    default:
      return 'active';
  }
}

function normalizeRole(requesterRole, desiredRole) {
  if (!['viewer', 'admin'].includes(desiredRole)) return null;
  if (requesterRole === 'owner') return desiredRole;
  if (requesterRole === 'admin' && desiredRole === 'viewer') return desiredRole;
  if (requesterRole === 'admin' && desiredRole === 'admin') return desiredRole;
  return null;
}

async function getAuthedUser(event, sql) {
  const secret = process.env.CLIENT_PORTAL_JWT_SECRET;
  if (!secret) throw new Error('CLIENT_PORTAL_JWT_SECRET environment variable not set.');

  const token = getBearerToken(event);
  if (!token) return { error: fail('Missing bearer token.', 401) };

  const payload = verifyPortalToken(token, secret);
  if (!payload) return { error: fail('Invalid or expired session.', 401) };

  const rows = await sql`
    SELECT u.*, c.name AS client_name, c.org, c.phone, c.city, c.email AS client_email, c.retainer_next_due
    FROM dsa_portal_users u
    JOIN dsa_clients c ON c.id = u.client_id
    WHERE u.id = ${payload.uid}
      AND u.client_id = ${payload.cid}
    LIMIT 1
  `;
  const user = rows[0];
  if (!user || user.status !== 'active') return { error: fail('Account unavailable.', 403) };
  if ((user.token_version || 1) !== payload.ver) return { error: fail('Session expired. Please sign in again.', 401) };

  return {
    secret,
    payload,
    user,
  };
}

function formatPortalUser(row) {
  return {
    id: row.id,
    client_id: row.client_id,
    name: row.full_name,
    email: row.email,
    role: row.role,
    status: row.status,
    last_login_at: row.last_login_at,
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
  const log = createLogger('client-portal', event);

  try {
    const sql = getSql();
    await ensurePortalSchema(sql);

    const auth = await getAuthedUser(event, sql);
    if (auth.error) return auth.error;
    const { user, secret } = auth;

    if (event.httpMethod === 'GET') {
      const action = event.queryStringParameters?.action || 'bootstrap';
      if (action !== 'bootstrap') return fail('Unknown action.');

      const audits = await sql`
        SELECT id, audit_ref, package, status, audit_date, scheduled_date, report_sent_date, accounts_count, overall_risk, report_file_ref, dpdpa_check_done, dpdpa_notes
        FROM dsa_audits
        WHERE client_id = ${user.client_id}
        ORDER BY COALESCE(report_sent_date, audit_date, scheduled_date, created_at) DESC
      `;

      const findings = await sql`
        SELECT f.id, f.audit_id, f.platform, f.category, f.severity, f.finding, f.evidence, f.recommendation,
               f.remediated, f.remediation_notes, f.remediated_at
        FROM dsa_findings f
        JOIN dsa_audits a ON a.id = f.audit_id
        WHERE a.client_id = ${user.client_id}
        ORDER BY
          CASE f.severity
            WHEN 'Critical' THEN 1
            WHEN 'High' THEN 2
            WHEN 'Medium' THEN 3
            WHEN 'Low' THEN 4
            ELSE 5
          END,
          f.created_at DESC
      `;

      let portalUsers = [];
      if (user.role === 'owner' || user.role === 'admin') {
        portalUsers = await sql`
          SELECT id, client_id, full_name, email, role, status, last_login_at
          FROM dsa_portal_users
          WHERE client_id = ${user.client_id}
          ORDER BY CASE role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END, created_at ASC
        `;
      }

      const now = Date.now();
      const nextReview = user.retainer_next_due
        ? Math.max(0, Math.ceil((new Date(user.retainer_next_due).getTime() - now) / (1000 * 60 * 60 * 24)))
        : null;

      return ok({
        user: {
          id: user.id,
          name: user.full_name,
          email: user.email,
          role: user.role,
          status: user.status,
        },
        client: {
          id: user.client_id,
          name: user.client_name || user.full_name,
          org: user.org || '',
          email: user.client_email || user.email,
          phone: user.phone || '',
          city: user.city || '',
        },
        data: {
          audits: audits.map((row) => ({
            id: row.audit_ref || `aud_${row.id}`,
            db_id: row.id,
            name: row.audit_ref || `${row.package || 'Security'} Audit`,
            plan: row.package || 'Audit',
            status: statusMap(row.status),
            raw_status: row.status,
            date: fmtDate(row.report_sent_date || row.audit_date || row.scheduled_date),
            accounts: row.accounts_count || 0,
            risk: row.overall_risk,
            report_file_ref: row.report_file_ref || '',
            dpdpa_check_done: Boolean(row.dpdpa_check_done),
            dpdpa_notes: row.dpdpa_notes || '',
          })),
          findings: findings.map((row) => ({
            id: `fin_${row.id}`,
            db_id: row.id,
            audit_id: audits.find((audit) => audit.id === row.audit_id)?.audit_ref || `aud_${row.audit_id}`,
            title: row.finding,
            severity: String(row.severity || 'Low').toLowerCase(),
            account: row.platform || row.category || 'Platform',
            body: row.evidence || row.finding,
            recommendation: row.recommendation || 'No recommendation recorded yet.',
            status: row.remediated ? 'resolved' : 'open',
            comments: row.remediation_notes
              ? [{
                  author: 'SatyaDigi',
                  type: 'satyadigi',
                  text: row.remediation_notes,
                  time: fmtDate(row.remediated_at) || 'Resolved',
                }]
              : [],
          })),
          next_review: nextReview,
        },
        portal_users: portalUsers.map(formatPortalUser),
      });
    }

    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body || '{}');
      const action = body.action;

      if (action === 'change_password') {
        const currentPassword = String(body.current_password || '');
        const newPassword = String(body.new_password || '');
        if (!currentPassword || !newPassword) return fail('Current password and new password are required.');
        if (!verifyPassword(currentPassword, user.password_hash || '')) return fail('Current password is incorrect.', 401);
        if (newPassword.length < 10) return fail('New password must be at least 10 characters.');
        const passwordHash = hashPassword(newPassword);
        const nextVersion = (user.token_version || 1) + 1;
        await sql`
          UPDATE dsa_portal_users
          SET password_hash = ${passwordHash}, token_version = ${nextVersion}, updated_at = NOW()
          WHERE id = ${user.id}
        `;
        const token = signPortalToken(
          { uid: user.id, cid: user.client_id, role: user.role, ver: nextVersion },
          secret
        );
        return ok({ token });
      }

      if (!['owner', 'admin'].includes(user.role)) return fail('Insufficient permissions.', 403);

      if (action === 'request_finding_recheck') {
        const findingId = Number(body.finding_id);
        const note = String(body.note || 'Marked fixed by client — ready for SatyaDigi re-check.').trim().slice(0, 500);
        if (!findingId) return fail('Valid finding id is required.');

        const rows = await sql`
          SELECT f.id, f.remediation_notes
          FROM dsa_findings f
          JOIN dsa_audits a ON a.id = f.audit_id
          WHERE f.id = ${findingId} AND a.client_id = ${user.client_id}
          LIMIT 1
        `;
        if (!rows[0]) return fail('Finding not found.', 404);

        const stamp = new Date().toISOString().split('T')[0];
        const entry = `[Client Re-check Requested · ${stamp} · ${user.full_name}] ${note}`;
        const combined = rows[0].remediation_notes ? `${rows[0].remediation_notes}\n${entry}` : entry;
        await sql`
          UPDATE dsa_findings
          SET remediation_notes = ${combined}, updated_at = NOW()
          WHERE id = ${findingId}
        `;
        return ok({ remediation_notes: combined });
      }

      if (action === 'create_user') {
        const fullName = String(body.full_name || '').trim();
        const email = String(body.email || '').trim().toLowerCase();
        const desiredRole = normalizeRole(user.role, String(body.role || 'viewer'));
        if (!fullName || !email || !desiredRole) return fail('Full name, email, and a valid role are required.');

        const existing = await sql`SELECT id FROM dsa_portal_users WHERE LOWER(email) = ${email} LIMIT 1`;
        if (existing[0]) return fail('A portal user with this email already exists.');

        const inviteToken = createInviteToken();
        const inviteHash = hashInviteToken(inviteToken);
        const inviteUrl = buildInviteUrl(process.env.CLIENT_PORTAL_URL || '/client.html', inviteToken);
        const expiry = new Date(Date.now() + 1000 * 60 * 60 * 72).toISOString();

        const created = await sql`
          INSERT INTO dsa_portal_users (client_id, full_name, email, role, status, invite_token_hash, invite_expires_at)
          VALUES (${user.client_id}, ${fullName}, ${email}, ${desiredRole}, 'invited', ${inviteHash}, ${expiry})
          RETURNING id, client_id, full_name, email, role, status, last_login_at
        `;

        const emailSent = await sendInviteEmail({
          to: email,
          fullName,
          orgName: user.org || user.client_name,
          inviteUrl,
        });
        return ok({ user: formatPortalUser(created[0]), invite_url: inviteUrl, email_sent: emailSent });
      }

      if (action === 'update_user_role') {
        const targetId = Number(body.user_id);
        const desiredRole = normalizeRole(user.role, String(body.role || 'viewer'));
        if (!targetId || !desiredRole) return fail('Valid user and role are required.');

        const rows = await sql`
          SELECT id, client_id, role, status
          FROM dsa_portal_users
          WHERE id = ${targetId} AND client_id = ${user.client_id}
          LIMIT 1
        `;
        const target = rows[0];
        if (!target) return fail('Portal user not found.', 404);
        if (target.role === 'owner') return fail('Owner role can only be changed by SatyaDigi admin.', 403);

        await sql`
          UPDATE dsa_portal_users
          SET role = ${desiredRole}, updated_at = NOW()
          WHERE id = ${targetId}
        `;
        return ok({});
      }

      if (action === 'toggle_user_status') {
        const targetId = Number(body.user_id);
        const nextStatus = String(body.status || '');
        if (!targetId || !['active', 'disabled'].includes(nextStatus)) return fail('Valid user and status are required.');
        if (targetId === user.id) return fail('You cannot disable your own account.', 400);

        const rows = await sql`
          SELECT id, client_id, role
          FROM dsa_portal_users
          WHERE id = ${targetId} AND client_id = ${user.client_id}
          LIMIT 1
        `;
        const target = rows[0];
        if (!target) return fail('Portal user not found.', 404);
        if (target.role === 'owner') return fail('Owner account can only be changed by SatyaDigi admin.', 403);

        await sql`
          UPDATE dsa_portal_users
          SET status = ${nextStatus}, token_version = token_version + 1, updated_at = NOW()
          WHERE id = ${targetId}
        `;
        return ok({});
      }

      if (action === 'reset_user_invite') {
        const targetId = Number(body.user_id);
        if (!targetId) return fail('Portal user is required.');

        const rows = await sql`
          SELECT id, client_id, role, email
          FROM dsa_portal_users
          WHERE id = ${targetId} AND client_id = ${user.client_id}
          LIMIT 1
        `;
        const target = rows[0];
        if (!target) return fail('Portal user not found.', 404);
        if (target.role === 'owner' && user.role !== 'owner') return fail('Only owners can reset owner access.', 403);

        const inviteToken = createInviteToken();
        const inviteHash = hashInviteToken(inviteToken);
        const inviteUrl = buildInviteUrl(process.env.CLIENT_PORTAL_URL || '/client.html', inviteToken);
        const expiry = new Date(Date.now() + 1000 * 60 * 60 * 72).toISOString();

        await sql`
          UPDATE dsa_portal_users
          SET status = 'invited',
              password_hash = NULL,
              invite_token_hash = ${inviteHash},
              invite_expires_at = ${expiry},
              token_version = token_version + 1,
              updated_at = NOW()
          WHERE id = ${targetId}
        `;
        const emailSent = await sendInviteEmail({
          to: target.email,
          fullName: target.email,
          orgName: user.org || user.client_name,
          inviteUrl,
        });
        return ok({ invite_url: inviteUrl, email_sent: emailSent });
      }

      return fail('Unknown action.');
    }

    return fail('Method not allowed.', 405);
  } catch (error) {
    log.error('client-portal error', error);
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ success: false, error: 'Something went wrong. Please try again or contact info@satyadigi.com.', requestId: log.requestId }) };
  }
};
