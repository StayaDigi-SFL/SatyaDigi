const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { identity } = require('./_report-owner');
const { upsertGrowUser } = require('./_grow-users');
const { VERSION, actionable, asArray, asObject } = require('./_assessment');

const HEADERS = {
  'Cache-Control': 'private, no-store',
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

const ALLOWED_TYPES = new Set([
  '', 'Local business', 'Professional services', 'E-commerce', 'B2B / Industrial', 'SaaS / Startup', 'Non-profit',
]);

function normalizeDomain(raw) {
  let d = String(raw || '').trim().toLowerCase();
  if (!d) return '';
  d = d.replace(/^https?:\/\//, '').split('/')[0].split('?')[0].split('#')[0].replace(/:\d+$/, '');
  return d;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, '');
  const log = createLogger('grow-account', event);

  try {
    const sql = getDb('DATABASE_URL');


    const userEmail = await identity(sql, event);
    if (!userEmail) return json(401, { error: 'Please sign in to manage your account.' });

    const records = require('./_account');
    if (event.httpMethod === 'GET' && event.queryStringParameters?.action === 'export')
      return json(200, { success: true, data: await records.exportData(sql, userEmail) });

    if (event.httpMethod === 'GET') {
      const account = await upsertGrowUser(sql, { email: userEmail });

      account.setup_completed=Boolean(account.full_name && account.org_name && account.primary_domain && account.business_type);
      const scans = await sql`
        SELECT DISTINCT ON (domain) domain, seo_score, email_score, summary_json, checks_json,
               count(*) OVER (PARTITION BY domain)::int AS scan_count, created_at
        FROM grow_scans
        WHERE LOWER(unlocked_by) = ${userEmail}
           OR (unlocked_by IS NULL AND LOWER(business_email) = ${userEmail})
        ORDER BY domain,created_at DESC
      `;

      const latestList=scans.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
      const trendDomain=account.primary_domain||latestList[0]?.domain||'';
      const history=trendDomain?await sql`SELECT id, domain, seo_score, email_score, summary_json,created_at
        FROM grow_scans WHERE domain=${trendDomain} AND
        (lower(unlocked_by)=${userEmail} OR (unlocked_by IS NULL AND lower(business_email)=${userEmail}))
        ORDER BY created_at DESC LIMIT 14`:[];
      function average(key){
        const scores=latestList.filter(row=>asObject(row.summary_json).version===VERSION).map(row=>row[key]).filter(Number.isFinite);
        return scores.length?Math.round(scores.reduce((total,n)=>total+n,0)/scores.length):null;
      }
      const avgSeo=average('seo_score');
      const avgEmail=average('email_score');
      const openFindings = latestList.reduce(
        (sum, s) => sum + asArray(s.checks_json).filter(actionable).length,
        0
      );

      let monitoredCount = 0;
      try {
        const monitors = await sql`SELECT COUNT(*)::int AS cnt FROM grow_monitor WHERE approved_at IS NOT NULL AND LOWER(owner_email) = ${userEmail}`;
        monitoredCount = monitors[0]?.cnt || 0;
      } catch (_) {
        monitoredCount = 0;
      }

      const version=VERSION;
      const trend=history.filter(s=>{
        const meta=asObject(s.summary_json);
        return version && meta.version===version && Number.isFinite(meta.overall);
      }).reverse().map(s=>({id:s.id,domain:s.domain,overall:asObject(s.summary_json).overall,
        seoScore:s.seo_score,emailScore:s.email_score,date:s.created_at}));

      return json(200, {
        success: true,
        account,
        metrics: {
          totalScans: scans.reduce((n,row)=>n+row.scan_count,0),
          domainsTracked: latestList.length,
          monitoredCount,
          avgSeo,
          avgEmail,
          openFindings,
        },
        trend,trendDomain,
        journey: await records.journey(sql, userEmail, account.created_at),
        deletion: await records.openDeletion(sql, userEmail),
      });
    }

    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body || '{}');
      if (body.action === 'request_deletion')
        return json(200, { success: true, deletion: await records.requestDeletion(sql, userEmail) });
      if (body.action === 'cancel_deletion') {
        await records.cancelDeletion(sql, userEmail);
        return json(200, { success: true, deletion: null });
      }
      const fullName = String(body.fullName || '').trim().slice(0, 120);
      const orgName = String(body.orgName || '').trim().slice(0, 140);
      const primaryDomain = normalizeDomain(body.primaryDomain);
      const businessType = ALLOWED_TYPES.has(String(body.businessType || ''))
        ? String(body.businessType || '')
        : '';
      if(primaryDomain && (primaryDomain.length>253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(primaryDomain)))
        return json(400,{error:'Enter a valid website domain, such as example.com.'});
      if(body.businessType && !businessType)return json(400,{error:'Select a listed business category.'});
      const complete=Boolean(fullName && orgName && primaryDomain && businessType);
      const weeklyDigest = Boolean(body.weeklyDigest);
      const securityAlerts = body.securityAlerts === undefined ? true : Boolean(body.securityAlerts);

      const before = await upsertGrowUser(sql, { email: userEmail, fullName });

      const rows = await sql`
        UPDATE grow_users
        SET full_name = ${fullName},
            org_name = ${orgName},
            primary_domain = ${primaryDomain},
            business_type = ${businessType},
            weekly_digest = ${weeklyDigest},
            security_alerts = ${securityAlerts},
            setup_completed = ${complete},
            updated_at = NOW()
        WHERE LOWER(email) = ${userEmail}
        RETURNING id, email, full_name, org_name, primary_domain, business_type,
                  weekly_digest, security_alerts, auth_provider, setup_completed,
                  last_login_at, created_at, updated_at
      `;

      // Record each change of an email choice, with the wording shown.
      for (const [purpose, was, now] of [['alerts', before.security_alerts, securityAlerts], ['digest', before.weekly_digest, weeklyDigest]])
        if (Boolean(was) !== now)
          await records.recordConsent(sql, { email: userEmail, purpose, granted: now, source: 'account settings' });

      log.info('Updated Grow account setup', { email: userEmail, primaryDomain });
      return json(200, { success: true, account: rows[0] });
    }

    return json(405, { error: 'Method not allowed' });
  } catch (err) {
    log.error('grow-account error', err);
    return json(500, { error: 'Unable to load or save account settings.', requestId: log.requestId });
  }
};
