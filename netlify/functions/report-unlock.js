const crypto = require('crypto');
const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { getBearerToken, signPortalToken, verifyPortalToken } = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

function enrichChecks(checks) {
  return (checks || []).map((c) => {
    const priority = c.status === 'fail' ? 'High' : c.status === 'warn' ? (c.maxPoints >= 15 ? 'High' : 'Medium') : 'Passed';
    const effort = c.category === 'email_security' ? '15–30 min (DNS)' : '20–60 min (Web)';
    return { ...c, priority, effort };
  });
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, '');

  const log = createLogger('report-unlock', event);

  try {
    const sql = getDb('DATABASE_URL');
    const secret = process.env.CLIENT_PORTAL_JWT_SECRET;
    if (!secret) return json(500, { error: 'Session secret not configured.' });

    const body = event.httpMethod === 'POST' ? JSON.parse(event.body || '{}') : (event.queryStringParameters || {});
    const shareId = body.share ? String(body.share).trim() : null;

    // Path A: Shared link with expiry
    if (shareId) {
      const rows = await sql`
        SELECT s.*, r.expires_at
        FROM grow_reports r
        JOIN grow_scans s ON s.id = r.scan_id
        WHERE r.share_id = ${shareId}
          AND r.expires_at > NOW()
        LIMIT 1
      `;
      if (!rows.length) return json(404, { error: 'This shared report link is invalid or has expired.' });
      const scan = rows[0];
      return json(200, {
        success: true,
        scanId: scan.id,
        domain: scan.domain,
        seoScore: scan.seo_score,
        emailScore: scan.email_score,
        readinessLabel: scan.readiness_label,
        checks: enrichChecks(scan.checks_json),
        summary: scan.summary_json,
        scannedAt: scan.created_at,
        shareExpiresAt: scan.expires_at,
      });
    }

    let userEmail = null;
    let portalToken = null;
    let scanId = body.scanId ? String(body.scanId).trim() : null;

    // Path B: Magic-link token verification
    if (body.token) {
      const tokenHash = crypto.createHash('sha256').update(String(body.token).trim()).digest('hex');
      const tokRows = await sql`
        SELECT * FROM grow_auth_tokens
        WHERE token_hash = ${tokenHash}
          AND used_at IS NULL
          AND expires_at > NOW()
        LIMIT 1
      `;
      if (!tokRows.length) return json(401, { error: 'Verification link is invalid or expired. Please request a new link.' });

      const tok = tokRows[0];
      userEmail = tok.email.toLowerCase();
      scanId = scanId || tok.scan_id;

      await sql`UPDATE grow_auth_tokens SET used_at = NOW() WHERE token_hash = ${tokenHash}`;
      if (scanId) {
        await sql`
          UPDATE grow_scans
          SET unlocked_by = ${userEmail},
              business_email = COALESCE(business_email, ${userEmail})
          WHERE id = ${scanId}
        `;
      }
      portalToken = signPortalToken({ type: 'grow_user', email: userEmail }, secret, 60 * 60 * 24 * 7);
    } else {
      // Path C: Existing Bearer JWT session
      const bearer = getBearerToken(event);
      const payload = bearer ? verifyPortalToken(bearer, secret) : null;
      if (!payload || !payload.email) return json(401, { error: 'Please sign in to unlock the full report.' });
      userEmail = payload.email.toLowerCase();
      if (scanId) {
        await sql`
          UPDATE grow_scans
          SET unlocked_by = COALESCE(unlocked_by, ${userEmail})
          WHERE id = ${scanId}
        `;
      }
    }

    if (!scanId) return json(400, { error: 'Scan ID is required.' });

    const scans = await sql`SELECT * FROM grow_scans WHERE id = ${scanId} LIMIT 1`;
    if (!scans.length) return json(404, { error: 'Scan not found.' });
    const scan = scans[0];

    let shareUrl = null;
    if (body.createShare) {
      const newShareId = crypto.randomBytes(12).toString('hex');
      const exp = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      await sql`
        INSERT INTO grow_reports (share_id, scan_id, owner_email, expires_at)
        VALUES (${newShareId}, ${scan.id}, ${userEmail}, ${exp})
      `;
      const base = (process.env.URL || 'https://satyadigi.com').replace(/\/$/, '');
      shareUrl = `${base}/grow/scan?share=${newShareId}`;
    }

    log.info('Full report unlocked', { scanId, userEmail });
    return json(200, {
      success: true,
      email: userEmail,
      portalToken,
      scanId: scan.id,
      domain: scan.domain,
      seoScore: scan.seo_score,
      emailScore: scan.email_score,
      readinessLabel: scan.readiness_label,
      checks: enrichChecks(scan.checks_json),
      summary: scan.summary_json,
      scannedAt: scan.created_at,
      shareUrl,
    });
  } catch (err) {
    log.error('report-unlock error', err);
    return json(500, { error: err.message || 'Unable to unlock report.', requestId: log.requestId });
  }
};
