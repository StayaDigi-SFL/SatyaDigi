const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { getBearerToken, verifyAdminKey, verifyPortalToken } = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

const ALLOWED_STATUSES = ['New', 'Report opened', 'Contacted', 'Consultation booked', 'Converted', 'Not a fit'];

function recommendServices(checks) {
  const recs = new Set();
  for (const c of checks || []) {
    if (c.status === 'pass') continue;
    if (c.category === 'email_security') recs.add('Digital Security Audit ($149)');
    else if (c.id === 'https' || c.id === 'viewport' || c.id === 'speed') recs.add('Secure Launch Website (from $499)');
    else recs.add('Grow + Protect SEO/AEO/GEO ($199+/mo)');
  }
  return [...recs];
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, '');
  const log = createLogger('portal-scans', event);

  try {
    const sql = getDb('DATABASE_URL');
    const qs = event.queryStringParameters || {};

    // ── ADMIN OPS ENDPOINTS (x-admin-key) ─────────────────────────────────
    if (qs.scope === 'leads' || event.httpMethod === 'POST') {
      if (!verifyAdminKey(event)) return json(401, { error: 'Unauthorised' });

      if (event.httpMethod === 'GET') {
        const rows = await sql`
          SELECT id, domain, business_email, business_type, seo_score, email_score,
                 readiness_label, findings_json, summary_json, unlocked_by,
                 lead_status, follow_up_owner, lead_notes, last_activity_at, created_at
          FROM grow_scans
          ORDER BY created_at DESC
          LIMIT 150
        `;
        return json(200, { success: true, leads: rows });
      }

      if (event.httpMethod === 'POST') {
        const body = JSON.parse(event.body || '{}');
        if (body.action === 'update_lead') {
          const id = String(body.id || '').trim();
          if (!id) return json(400, { error: 'Scan ID required.' });
          const status = ALLOWED_STATUSES.includes(body.lead_status) ? body.lead_status : 'New';
          const owner = body.follow_up_owner ? String(body.follow_up_owner).trim().slice(0, 80) : null;
          const notes = body.lead_notes ? String(body.lead_notes).trim().slice(0, 2000) : null;

          await sql`
            UPDATE grow_scans
            SET lead_status = ${status},
                follow_up_owner = ${owner},
                lead_notes = ${notes},
                last_activity_at = NOW()
            WHERE id = ${id}
          `;
          log.info('Updated grow lead', { id, status });
          return json(200, { success: true });
        }
        return json(400, { error: 'Unknown action.' });
      }
    }

    // ── CLIENT PORTAL ENDPOINT (Bearer JWT, strictly scoped to email) ─────
    if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });

    const secret = process.env.CLIENT_PORTAL_JWT_SECRET;
    if (!secret) return json(500, { error: 'Session secret not configured.' });

    const bearer = getBearerToken(event);
    const payload = bearer ? verifyPortalToken(bearer, secret) : null;
    if (!payload) return json(401, { error: 'Please sign in to view your Grow Scans.' });

    let userEmail = payload.email ? String(payload.email).trim().toLowerCase() : null;
    if (!userEmail && payload.uid) {
      const uRows = await sql`SELECT email FROM dsa_portal_users WHERE id = ${payload.uid} LIMIT 1`;
      userEmail = uRows[0]?.email ? String(uRows[0].email).trim().toLowerCase() : null;
    }
    if (!userEmail) return json(401, { error: 'Unable to resolve signed-in account.' });

    const scans = await sql`
      SELECT id, domain, business_type, seo_score, email_score, readiness_label,
             findings_json, checks_json, summary_json, created_at
      FROM grow_scans
      WHERE LOWER(unlocked_by) = ${userEmail}
         OR LOWER(business_email) = ${userEmail}
      ORDER BY created_at DESC
      LIMIT 60
    `;

    // Group by domain to compute deltas and open vs resolved findings
    const byDomain = new Map();
    for (const s of scans) {
      if (!byDomain.has(s.domain)) byDomain.set(s.domain, []);
      byDomain.get(s.domain).push(s);
    }

    const domains = [];
    for (const [domain, list] of byDomain.entries()) {
      const latest = list[0];
      const prev = list[1] || null;
      const seoDelta = prev ? latest.seo_score - prev.seo_score : null;
      const emailDelta = prev ? latest.email_score - prev.email_score : null;

      const latestChecks = Array.isArray(latest.checks_json) ? latest.checks_json : [];
      const prevChecks = prev && Array.isArray(prev.checks_json) ? prev.checks_json : [];
      const prevFailedIds = new Set(prevChecks.filter((c) => c.status !== 'pass').map((c) => c.id));

      const openFindings = latestChecks.filter((c) => c.status !== 'pass');
      const resolvedFindings = latestChecks.filter((c) => c.status === 'pass' && prevFailedIds.has(c.id));

      domains.push({
        domain,
        latestScanId: latest.id,
        seoScore: latest.seo_score,
        emailScore: latest.email_score,
        seoDelta,
        emailDelta,
        readinessLabel: latest.readiness_label,
        lastScannedAt: latest.created_at,
        historyCount: list.length,
        openCount: openFindings.length,
        resolvedCount: resolvedFindings.length,
        openFindings: openFindings.slice(0, 6),
        resolvedFindings,
        recommendedServices: recommendServices(latestChecks),
        history: list.map((h) => ({
          id: h.id,
          seoScore: h.seo_score,
          emailScore: h.email_score,
          readinessLabel: h.readiness_label,
          createdAt: h.created_at,
        })),
      });
    }

    log.info('Loaded client portal grow scans', { userEmail, domainCount: domains.length });
    return json(200, { success: true, email: userEmail, domains });
  } catch (err) {
    log.error('portal-scans error', err);
    return json(500, { error: err.message || 'Internal error', requestId: log.requestId });
  }
};
