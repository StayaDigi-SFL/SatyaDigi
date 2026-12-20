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
    let { name, org, email, phone, clientType, service, urgency, description, website, source, city, designation, plan, platformsList } = data;

    // Honeypot spam trap: silently succeed if bot filled hidden field
    if (website && String(website).trim().length > 0) {
      return { statusCode: 200, headers, body: JSON.stringify({ success: true, queryId: 0 }) };
    }

    if (!name || !email || !clientType || !service || !description)
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing required fields' }) };

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()))
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Please provide a valid email address' }) };

    if (String(description).length > 5000 || String(name).length > 200)
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Input exceeds maximum allowed length' }) };

    if (!process.env.DATABASE_URL)
      return { statusCode: 500, headers, body: JSON.stringify({ error: 'Database not configured' }) };

    const sql = getDb('DATABASE_URL');
    const audit=source==='dsa-page' && service.startsWith('Digital Security Audit — ');
    const commercial=audit || /^(Grow — |Secure — |Technical review — Scan findings)/.test(service);
    if(data.reportId&&!commercial)return {statusCode:400,headers,body:JSON.stringify({error:'Reports can only be linked to Grow or Secure requests.'})};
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

    if (process.env.RESEND_API_KEY) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'SatyaDigi Alerts <alerts@satyadigi.com>',
            to: ['info@satyadigi.com'],
            subject: `[SatyaDigi] New Query #${queryId} — ${String(service).slice(0, 80)}`,
            html: `<div style="font-family:Georgia,serif;max-width:600px;background:#1e1e1e;color:#faf6ee;padding:40px;"><h2 style="letter-spacing:4px;">SATYADIGI</h2><p style="color:#888">New Enquiry #${queryId} · ${escapeHtml(createdAt)} IST</p><p><b>Name:</b> ${escapeHtml(name)}<br/>${org?`<b>Org:</b> ${escapeHtml(org)}<br/>`:''}  <b>Email:</b> ${escapeHtml(email)}<br/>${phone?`<b>Phone:</b> ${escapeHtml(phone)}<br/>`:''}  <b>Type:</b> ${escapeHtml(clientType)}<br/>  <b>Service:</b> ${escapeHtml(service)}<br/>  <b>Urgency:</b> ${escapeHtml(urgency||'Not specified')}</p><p><b>Description:</b><br/>${escapeHtml(description).replace(/\n/g, '<br/>')}</p></div>`
          })
        });
      } catch(e) { console.error('Email failed:', e); }
    }

    return { statusCode: 200, headers, body: JSON.stringify({ success: true, queryId, requestId: log.requestId }) };
  } catch (err) {
    if(err instanceof require('./_engagements').Problem)return {statusCode:err.status,headers,body:JSON.stringify({error:err.message})};
    log.error('Submit query failed', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to submit query. Please email us at info@satyadigi.com', requestId: log.requestId }) };
  }
};
