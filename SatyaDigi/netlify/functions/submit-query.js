const { getDb } = require('./_db');
const { escapeHtml } = require('./_portal-auth');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' }, body: '' };
  }
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };

  const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Content-Type': 'application/json' };

  try {
    const data = JSON.parse(event.body || '{}');
    const { name, org, email, phone, clientType, service, urgency, description, website } = data;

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

    const result = await sql`
      INSERT INTO queries (contact_name, contact_org, contact_email, contact_phone, client_type, service, urgency, description, status, priority, source, created_at, updated_at)
      VALUES (${name}, ${org||null}, ${email}, ${phone||null}, ${clientType}, ${service}, ${urgency||null}, ${description}, 'new', 'normal', 'website', NOW(), NOW())
      RETURNING id, created_at`;

    const queryId = result[0].id;
    const createdAt = new Date(result[0].created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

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

    return { statusCode: 200, headers, body: JSON.stringify({ success: true, queryId }) };
  } catch (err) {
    console.error('Submit error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to submit query. Please email us at info@satyadigi.com' }) };
  }
};
