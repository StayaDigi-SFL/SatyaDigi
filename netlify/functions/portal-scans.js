const {actionable,comparison,present,asArray,asObject}=require('./_assessment');
const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { verifyAdminKey } = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json', 'Cache-Control':'no-store',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

const ALLOWED_STATUSES = ['New', 'Report opened', 'Contacted', 'Consultation booked', 'Converted', 'Not a fit'];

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
          SELECT (SELECT engagement_id FROM engagement_scans WHERE scan_id=grow_scans.id) AS engagement_id, id, domain, business_email, business_type, seo_score, email_score,
                 readiness_label, findings_json, summary_json, unlocked_by,
                 lead_status, follow_up_owner, lead_notes, last_activity_at, created_at, client_plan,
                 (SELECT CASE WHEN m.approved_at IS NOT NULL THEN 'Active' WHEN m.verified_at IS NOT NULL THEN 'Verified' ELSE 'Pending' END
                   FROM grow_monitor m WHERE m.domain=grow_scans.domain AND m.owner_email=lower(grow_scans.unlocked_by)) AS monitoring
          FROM grow_scans
          ORDER BY created_at DESC
          LIMIT 150
        `;
        return json(200, { success: true, leads: rows });
      }

      if (event.httpMethod === 'POST') {
        const body = JSON.parse(event.body || '{}');
        if(body.action==='publish_plan'){
          const plan=String(body.plan||'').trim();
          if(plan.length>5000)return json(400,{error:'Limit the plan to 5,000 characters.'});
          const [row]=await sql`UPDATE grow_scans SET client_plan=${plan||null},last_activity_at=NOW()
            WHERE id=${String(body.id||'')} AND unlocked_by IS NOT NULL AND lead_status='Converted' RETURNING id`;
          return row ? json(200,{success:true}) : json(409,{error:'A converted, signed-in client is required.'});
        }
        if (body.action === 'update_lead') {
          const id = String(body.id || '').trim();
          if (!id) return json(400, { error: 'Scan ID required.' });
          const status = ALLOWED_STATUSES.includes(body.lead_status) ? body.lead_status : 'New';
          const owner = body.follow_up_owner ? String(body.follow_up_owner).trim().slice(0, 80) : null;
          const notes = body.lead_notes ? String(body.lead_notes).trim().slice(0, 2000) : null;

          await sql`
            UPDATE grow_scans
            SET lead_status = CASE WHEN EXISTS(SELECT FROM engagement_scans WHERE scan_id=grow_scans.id)
                  AND (lead_status='Converted' OR ${status}='Converted') THEN lead_status ELSE ${status} END,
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

    const userEmail=await require('./_report-owner').identity(sql,event);
    if(!userEmail)return json(401,{error:'Sign in to view your assessments.'});
    const scans = await sql`
      SELECT id, domain, business_type, seo_score, email_score, readiness_label,
             findings_json, checks_json, summary_json, created_at
      FROM grow_scans
      WHERE LOWER(unlocked_by) = ${userEmail}
         OR (unlocked_by IS NULL AND LOWER(business_email) = ${userEmail})
      ORDER BY created_at DESC
      LIMIT 60
    `;

    // Group by domain to compute deltas and open vs resolved findings
    const byDomain = new Map();
    for (const s of scans) {
      if (!byDomain.has(s.domain)) byDomain.set(s.domain, []);
      byDomain.get(s.domain).push(s);
    }

    const monitors=await sql`SELECT domain,notice,next_run,verified_at,approved_at FROM grow_monitor WHERE owner_email=${userEmail}`;
    const domains = [];
    for (const [domain, list] of byDomain.entries()) {
      const latest = list[0];
      const prev = list[1] || null;
      const diff=comparison(prev,latest);
      const seoDelta=diff?.previous!=null?latest.seo_score-prev.seo_score:null;
      const emailDelta=diff?.previous!=null?latest.email_score-prev.email_score:null;
      const latestSummary=asObject(latest.summary_json);
      const openFindings=asArray(latest.checks_json).filter(actionable).map(c=>present(c,!latestSummary.version));
      const resolvedFindings=diff?.resolved||[];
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
        resolvedCount: diff ? resolvedFindings.length : null,
        openFindings: openFindings.slice(0, 6),
        resolvedFindings,
        monitor:monitors.find(m=>m.domain===domain),
        summary:latest.summary_json,
        history: list.map((h) => ({
          id: h.id, overall:h.summary_json.overall,version:h.summary_json.version,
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
    return json(500, { error: 'Could not load your scans. Please try again.', requestId: log.requestId });
  }
};

exports.handler = require('./_guard').guardAdmin(exports.handler);
