const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { escapeHtml } = require('./_portal-auth');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' }, body: '' };
  }
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  const log = createLogger('submit-query', event);

  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json' };

  try {
    const data = JSON.parse(event.body || '{}');
    let { name, org, email, phone, clientType, service, urgency, description, website, source, city, designation, plan, platformsList, consent } = data;

    // Honeypot spam trap: silently succeed if bot filled hidden field
    if (website && String(website).trim().length > 0) {
      return { statusCode: 200, headers, body: JSON.stringify({ success: true, queryId: 0 }) };
    }

    if (!name || !email || !clientType || !service || !description)
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing required fields' }) };

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()))
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Please provide a valid email address' }) };

    if (consent !== true)
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Please tick the box so we may reply to you.' }) };

    if (String(description).length > 5000 || String(name).length > 200)
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Input exceeds maximum allowed length' }) };

    // Spam limit. If the counter is unreachable, accept the enquiry rather than lose it.
    try {
      const guard = require('./_guard');
      if (!(await guard.reserve([['enquiry:' + guard.visitor(event), 5]])).allowed)
        return { statusCode: 429, headers, body: JSON.stringify({ error: 'Too many messages. Please wait 15 minutes or email us at info@satyadigi.com' }) };
    } catch { log.warn('Enquiry accepted without a spam limit: counter unavailable'); }

    const audit=source==='dsa-page' && service.startsWith('Digital Security Audit — ');
    const commercial=audit || /^(Grow — |Secure — |Technical review — Scan findings)/.test(service);
    if(data.reportId&&!commercial)return {statusCode:400,headers,body:JSON.stringify({error:'Reports can only be linked to Grow or Secure requests.'})};
    const sql = getDb(commercial ? 'DATABASE_URL' : 'DSA_DATABASE_URL');
    const result=commercial ? [await require('./_engagements').enquiry(sql,event,data)] : await sql`
      INSERT INTO queries (contact_name, contact_org, contact_email, contact_phone, client_type, service, urgency, description, status, priority, source, created_at, updated_at)
      VALUES (${name}, ${org||null}, ${email}, ${phone||null}, ${clientType}, ${service}, ${urgency||null}, ${description}, 'new', 'normal', 'website', NOW(), NOW())
      RETURNING id, created_at`;
    const queryId=commercial?'SD-'+result[0].id:result[0].id;
    const createdAt = new Date(result[0].created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    // Dual-log DSA landing page enquiries directly into dsa_clients & dsa_audits
    if (audit && process.env.DSA_DATABASE_URL) {
      try {
        const dsaSql = getDb('DSA_DATABASE_URL');
        const cleanEmail = String(email).trim().toLowerCase();
        const existingClient = await dsaSql`SELECT id FROM dsa_clients WHERE LOWER(email) = ${cleanEmail} LIMIT 1`;
        let dsaClientId = existingClient[0]?.id;
        if (!dsaClientId) {
          const [createdClient] = await dsaSql`
            INSERT INTO dsa_clients (name, email, phone, org, designation, client_type, city, source, dpdpa_consent)
            VALUES (${name}, ${cleanEmail}, ${phone || null}, ${org || null}, ${designation || null}, ${clientType || 'SME'}, ${city || null}, 'dsa-page', true)
            RETURNING id
          `;
          dsaClientId = createdClient.id;
        }
        const pkgName = String(plan || 'Business').slice(0, 60);
        const scopePlatforms = Array.isArray(platformsList) ? platformsList.slice(0, 20) : [];
        const [createdAudit] = await dsaSql`
          INSERT INTO dsa_audits (client_id, audit_ref, package, status, platforms_in_scope, scope_notes)
          VALUES (${dsaClientId}, '', ${pkgName}, 'Scheduled', ${scopePlatforms}, ${String(description).slice(0, 2000)})
          RETURNING id, audit_ref
        `;
        await dsaSql`UPDATE dsa_clients SET total_audits = total_audits + 1, updated_at = NOW() WHERE id = ${dsaClientId}`;
        await dsaSql`
          INSERT INTO dsa_activity_log (entity_type, entity_id, action, new_value, description)
          VALUES ('audit', ${createdAudit.id}, 'created', ${createdAudit.audit_ref}, ${`DSA enquiry #${queryId} auto-logged as ${createdAudit.audit_ref}`})
        `;
      } catch (dsaErr) {
        console.error('DSA dual-log failed:', dsaErr);
      }
    }

    // Forensic enquiries stay in the restricted database, so only commercial ones are recorded here.
    if (commercial) await require('./_account').recordConsent(sql, { email, purpose: 'enquiry', source: 'contact form' });
    const emails = require('./_emails');
    await Promise.all([
      emails.deliver(String(email).trim(), 'enquiryReceived', { ref: queryId }),
      emails.deliver(emails.alertAddress(), 'enquiryAlert', { ref: queryId, area: commercial ? 'Grow or Secure' : 'Forensics' }),
    ]);

    return { statusCode: 200, headers, body: JSON.stringify({ success: true, queryId, requestId: log.requestId }) };
  } catch (err) {
    if(err instanceof require('./_engagements').Problem)return {statusCode:err.status,headers,body:JSON.stringify({error:err.message})};
    log.error('Submit query failed', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to submit query. Please email us at info@satyadigi.com', requestId: log.requestId }) };
  }
};
