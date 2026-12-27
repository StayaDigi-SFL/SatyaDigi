const crypto = require('crypto');
const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { signPortalToken } = require('./_portal-auth');

const { present, comparison, asArray, asObject } = require('./_assessment');
const { upsertGrowUser } = require('./_grow-users');
const HEADERS = {
  'Cache-Control':'private, no-store',
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

function report(scan) {
  const summary=asObject(scan.summary_json);
  const checks=asArray(scan.checks_json);
  return {success:true, scanId:scan.id, domain:scan.domain,
    seoScore:scan.seo_score,emailScore:scan.email_score,readinessLabel:scan.readiness_label,
    scannedAt:scan.created_at,summary,
    checks:checks.map(c=>present(c,!summary.version))};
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
          AND lower(s.unlocked_by)=lower(r.owner_email) AND r.expires_at > NOW()
        LIMIT 1
      `;
      if (!rows.length) return json(404, { error: 'This shared report link is invalid or has expired.' });
      const scan = rows[0];
      return json(200,{...report(scan),shareExpiresAt:scan.expires_at});
    }
    if(body.verify) {
      const [row]=await sql`SELECT domain, created_at, summary_json FROM grow_scans
        WHERE summary_json->>'reference'=${String(body.verify).trim().toUpperCase()} AND unlocked_by IS NOT NULL LIMIT 1`;
      if(!row)return json(404,{error:'No issued assessment matches that reference.'});
      const vSummary = asObject(row.summary_json);
      return json(200,{success:true,domain:row.domain,date:row.created_at,version:vSummary.version,score:vSummary.overall});
    }

    const scanId=String(body.scanId||'').trim();
    if(!scanId)return json(400,{error:'Scan ID required.'});
    let userEmail,portalToken;
    if(body.token){
      const hash=crypto.createHash('sha256').update(String(body.token).trim()).digest('hex');
      const [tok]=await sql`UPDATE grow_auth_tokens SET used_at=NOW()
        WHERE token_hash=${hash} AND scan_id=${scanId} AND used_at IS NULL AND expires_at>NOW() RETURNING email`;
      if(!tok)return json(401,{error:'Invalid or expired sign-in link.'});
      userEmail=tok.email.toLowerCase();
      await upsertGrowUser(sql, { email: userEmail, fullName: '', authProvider: 'magic_link' });
      portalToken=signPortalToken({type:'grow_user',email:userEmail},secret,604800);
    }else{
      userEmail=await require('./_report-owner').identity(sql,event);
      if(!userEmail)return json(401,{error:'Please sign in again.'});
    }
    if(!body.revoke && !body.createShare){
      const claimed=await sql`UPDATE grow_scans SET unlocked_by=${userEmail}, business_email=COALESCE(business_email,${userEmail})
        WHERE id=${scanId} AND unlocked_by IS NULL AND (business_email IS NULL OR lower(business_email)=${userEmail})
        RETURNING domain`;
      // One email per website, so repeat scans do not fill the inbox.
      if(claimed?.length){
        const [earlier]=await sql`SELECT 1 FROM grow_scans
          WHERE lower(unlocked_by)=${userEmail} AND domain=${claimed[0].domain} AND id<>${scanId} LIMIT 1`;
        if(!earlier)await require('./_emails').deliver(userEmail,'reportReady',{scanId});
      }
    }
    const [scan]=await sql`SELECT * FROM grow_scans WHERE id=${scanId} AND lower(unlocked_by)=${userEmail}`;
    if(!scan)return json(403,{error:'Use the email associated with this report.'});
    if(body.revoke){
      await sql`DELETE FROM grow_reports WHERE scan_id=${scanId}`;
      return json(200,{success:true});
    }
    const [prior]=await sql`SELECT created_at,summary_json,checks_json FROM grow_scans
      WHERE lower(unlocked_by)=${userEmail} AND domain=${scan.domain} AND created_at<${scan.created_at}
      ORDER BY created_at DESC LIMIT 1`;
    let shareUrl = null;
    if (body.createShare) {
      const newShareId = crypto.randomBytes(12).toString('hex');
      const exp = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      await sql`
        INSERT INTO grow_reports (share_id, scan_id, owner_email, expires_at)
        VALUES (${newShareId}, ${scan.id}, ${userEmail}, ${exp})
      `;
      const base = (require("./_origin").origin() || 'https://satyadigi.com').replace(/\/$/, '');
      shareUrl = `${base}/grow/scan?share=${newShareId}`;
    }

    // Only the authenticated owner gets personalisation. Shared reports return above.
    const account=await upsertGrowUser(sql,{email:userEmail});
    const preparedFor=account.full_name?.trim() || account.org_name?.trim() || userEmail;
    log.info('Full report unlocked', { scanId });
    return json(200,{...report(scan),preparedFor,clientPlan:scan.lead_status==='Converted'?scan.client_plan:null,email:userEmail,portalToken,shareUrl,newBaseline:Boolean(prior && asObject(prior.summary_json).version!==asObject(scan.summary_json).version),comparison:comparison(prior,scan)});
  } catch (err) {
    log.error('report-unlock error', err);
    return json(500, { error: 'Unable to unlock report.', requestId: log.requestId });
  }
};
