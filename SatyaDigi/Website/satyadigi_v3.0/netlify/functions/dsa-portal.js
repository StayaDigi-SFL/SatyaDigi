const { neon } = require('@neondatabase/serverless');

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json'
};

const ok  = (data) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(data) });
const err = (msg, code=400) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify({ error: msg }) });

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };

  const adminKey = event.headers['x-admin-key'];
  if (adminKey !== process.env.ADMIN_PASSWORD) return err('Unauthorised', 401);

  // Connect to DSA database — requires DSA_DATABASE_URL env var (satyadigi_dsa)
  const dsaUrl = process.env.DSA_DATABASE_URL;
  if (!dsaUrl) {
    return err('DSA_DATABASE_URL environment variable not set. Add it in Netlify → Site Settings → Environment Variables.', 500);
  }
  const sql = neon(dsaUrl);

  const clientIP = event.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';

  const logActivity = async (entity_type, entity_id, action, old_val, new_val, description) => {
    try {
      await sql`INSERT INTO dsa_activity_log (entity_type, entity_id, action, old_value, new_value, description, ip_address)
        VALUES (${entity_type}, ${entity_id}, ${action}, ${old_val}, ${new_val}, ${description}, ${clientIP})`;
    } catch(e) { /* non-fatal */ }
  };

  try {
    if (event.httpMethod === 'GET') {
      const { action } = event.queryStringParameters || {};

      switch (action) {

        case 'dashboard': {
          const [dash] = await sql`SELECT * FROM v_dsa_dashboard`;
          return ok(dash);
        }

        case 'audits': {
          const rows = await sql`SELECT * FROM v_dsa_active_audits LIMIT 50`;
          return ok(rows);
        }

        case 'all_audits': {
          const rows = await sql`
            SELECT a.*, c.name AS client_name, c.org, c.email
            FROM dsa_audits a JOIN dsa_clients c ON c.id = a.client_id
            ORDER BY a.created_at DESC LIMIT 100`;
          return ok(rows);
        }

        case 'audit_detail': {
          const { id } = event.queryStringParameters;
          const [audit] = await sql`
            SELECT a.*, c.name AS client_name, c.org, c.email, c.phone
            FROM dsa_audits a JOIN dsa_clients c ON c.id = a.client_id
            WHERE a.id = ${id}`;
          const findings = await sql`SELECT * FROM dsa_findings WHERE audit_id = ${id} ORDER BY severity DESC, platform`;
          return ok({ audit, findings });
        }

        case 'clients': {
          const rows = await sql`SELECT * FROM dsa_clients ORDER BY created_at DESC LIMIT 100`;
          return ok(rows);
        }

        case 'retainers': {
          const rows = await sql`SELECT * FROM v_dsa_retainers_due`;
          return ok(rows);
        }

        case 'invoices': {
          const rows = await sql`
            SELECT i.*, c.name AS client_name, c.org
            FROM dsa_invoices i JOIN dsa_clients c ON c.id = i.client_id
            ORDER BY i.invoice_date DESC LIMIT 100`;
          return ok(rows);
        }

        case 'activity': {
          const rows = await sql`SELECT * FROM dsa_activity_log ORDER BY performed_at DESC LIMIT 100`;
          return ok(rows);
        }

        default:
          return err('Unknown GET action');
      }
    }

    if (event.httpMethod === 'POST') {
      const { action, ...payload } = JSON.parse(event.body || '{}');

      switch (action) {

        case 'create_client': {
          const [client] = await sql`
            INSERT INTO dsa_clients (name, email, phone, org, designation, client_type, city, source, notes, dpdpa_consent)
            VALUES (${payload.name}, ${payload.email}, ${payload.phone}, ${payload.org},
                    ${payload.designation}, ${payload.client_type || 'SME'}, ${payload.city},
                    ${payload.source}, ${payload.notes}, ${payload.dpdpa_consent || false})
            RETURNING id, name`;
          await logActivity('client', client.id, 'created', null, payload.name, `DSA client created: ${payload.name}`);
          return ok({ success: true, client });
        }

        case 'create_audit': {
          const [audit] = await sql`
            INSERT INTO dsa_audits (client_id, audit_ref, package, fee_agreed_inr, platforms_in_scope, accounts_count, scope_notes, scheduled_date)
            VALUES (${payload.client_id}, '', ${payload.package || 'Business'},
                    ${payload.fee_agreed_inr}, ${payload.platforms_in_scope},
                    ${payload.accounts_count}, ${payload.scope_notes}, ${payload.scheduled_date})
            RETURNING id, audit_ref`;
          // Update client total_audits
          await sql`UPDATE dsa_clients SET total_audits = total_audits + 1, updated_at = NOW() WHERE id = ${payload.client_id}`;
          await logActivity('audit', audit.id, 'created', null, audit.audit_ref, `DSA audit created: ${audit.audit_ref}`);
          return ok({ success: true, audit });
        }

        case 'update_audit_status': {
          const [a] = await sql`SELECT status FROM dsa_audits WHERE id = ${payload.id}`;
          await sql`UPDATE dsa_audits SET status = ${payload.status}, updated_at = NOW() WHERE id = ${payload.id}`;
          if (payload.status === 'In Progress') await sql`UPDATE dsa_audits SET audit_date = NOW() WHERE id = ${payload.id}`;
          if (payload.status === 'Report Sent') await sql`UPDATE dsa_audits SET report_sent_date = NOW(), report_delivered = true WHERE id = ${payload.id}`;
          await logActivity('audit', payload.id, 'status_changed', a?.status, payload.status, `Audit status changed to ${payload.status}`);
          return ok({ success: true });
        }

        case 'add_finding': {
          const [finding] = await sql`
            INSERT INTO dsa_findings (audit_id, platform, category, severity, finding, evidence, recommendation, remediated_during_audit)
            VALUES (${payload.audit_id}, ${payload.platform}, ${payload.category}, ${payload.severity},
                    ${payload.finding}, ${payload.evidence}, ${payload.recommendation},
                    ${payload.remediated_during_audit || false})
            RETURNING id`;
          // Update audit finding counts
          await sql`UPDATE dsa_audits SET
            findings_count = findings_count + 1,
            critical_count = critical_count + (CASE WHEN ${payload.severity} = 'Critical' THEN 1 ELSE 0 END),
            high_count = high_count + (CASE WHEN ${payload.severity} = 'High' THEN 1 ELSE 0 END),
            medium_count = medium_count + (CASE WHEN ${payload.severity} = 'Medium' THEN 1 ELSE 0 END),
            low_count = low_count + (CASE WHEN ${payload.severity} = 'Low' THEN 1 ELSE 0 END),
            updated_at = NOW()
            WHERE id = ${payload.audit_id}`;
          await logActivity('audit', payload.audit_id, 'finding_added', null, payload.severity, `Finding added: ${payload.platform} — ${payload.severity}`);
          return ok({ success: true, finding });
        }

        case 'remediate_finding': {
          await sql`UPDATE dsa_findings SET remediated = true, remediated_at = NOW(),
            remediation_notes = ${payload.notes} WHERE id = ${payload.id}`;
          await logActivity('audit', payload.audit_id, 'finding_remediated', 'open', 'resolved', `Finding #${payload.id} marked as remediated`);
          return ok({ success: true });
        }

        case 'create_invoice': {
          const isIntraState = (payload.supply_type || 'intra-state') === 'intra-state';
          const base = parseFloat(payload.base_amount_inr);
          const cgst = isIntraState ? base * 0.09 : 0;
          const sgst = isIntraState ? base * 0.09 : 0;
          const igst = !isIntraState ? base * 0.18 : 0;
          const total = base + cgst + sgst + igst;
          const yr = new Date().getFullYear();

          // Generate invoice ref
          const refs = await sql`SELECT invoice_ref FROM dsa_invoices WHERE invoice_ref LIKE ${'SD-DSA-INV-' + yr + '-%'} ORDER BY id DESC LIMIT 1`;
          const seq = refs.length ? parseInt(refs[0].invoice_ref.split('-').pop()) + 1 : 1;
          const invoice_ref = \`SD-DSA-INV-\${yr}-\${String(seq).padStart(4,'0')}\`;

          const [inv] = await sql\`INSERT INTO dsa_invoices (audit_id, client_id, invoice_ref, base_amount_inr, cgst_inr, sgst_inr, igst_inr, total_inr, supply_type, client_gstin, payment_status, line_item_desc)
            VALUES (\${payload.audit_id}, \${payload.client_id}, \${invoice_ref}, \${base}, \${cgst || null}, \${sgst || null}, \${igst || null}, \${total}, \${payload.supply_type || 'intra-state'}, \${payload.client_gstin}, 'Unpaid', \${payload.line_item_desc || 'Digital Security Audit Services'})
            RETURNING id, invoice_ref, total_inr\`;
          // Update client total billed
          await sql\`UPDATE dsa_clients SET total_billed_inr = total_billed_inr + \${total}, updated_at = NOW() WHERE id = \${payload.client_id}\`;
          await logActivity('invoice', inv.id, 'created', null, invoice_ref, \`Invoice created: \${invoice_ref} — ₹\${total.toLocaleString('en-IN')}\`);
          return ok({ success: true, invoice: inv });
        }

        case 'mark_paid': {
          await sql\`UPDATE dsa_invoices SET payment_status = 'Paid', payment_date = \${payload.payment_date || new Date().toISOString().split('T')[0]}, payment_method = \${payload.payment_method} WHERE id = \${payload.id}\`;
          await logActivity('invoice', payload.id, 'payment_received', 'Unpaid', 'Paid', \`Invoice #\${payload.id} marked as paid\`);
          return ok({ success: true });
        }

        case 'create_retainer': {
          const next_due = new Date();
          next_due.setDate(next_due.getDate() + 90);
          const [ret] = await sql\`INSERT INTO dsa_retainers (client_id, initial_audit_id, fee_quarterly_inr, next_review_due)
            VALUES (\${payload.client_id}, \${payload.audit_id}, \${payload.fee_quarterly_inr}, \${next_due.toISOString().split('T')[0]})
            RETURNING id\`;
          await sql\`UPDATE dsa_clients SET on_retainer = true, retainer_fee_qtr = \${payload.fee_quarterly_inr}, retainer_started = NOW(), retainer_next_due = \${next_due.toISOString().split('T')[0]}, updated_at = NOW() WHERE id = \${payload.client_id}\`;
          await logActivity('retainer', ret.id, 'created', null, payload.fee_quarterly_inr, \`Retainer created for client \${payload.client_id}\`);
          return ok({ success: true, retainer: ret });
        }

        case 'complete_retainer_review': {
          const next_due = new Date();
          next_due.setDate(next_due.getDate() + 90);
          await sql\`UPDATE dsa_retainers SET last_review_date = NOW(), next_review_due = \${next_due.toISOString().split('T')[0]}, reviews_completed = reviews_completed + 1, updated_at = NOW() WHERE id = \${payload.id}\`;
          await sql\`UPDATE dsa_clients SET retainer_next_due = \${next_due.toISOString().split('T')[0]}, updated_at = NOW() WHERE id = \${payload.client_id}\`;
          await logActivity('retainer', payload.id, 'review_completed', null, next_due.toISOString(), 'Quarterly review completed. Next due in 90 days.');
          return ok({ success: true });
        }

        case 'update_dpdpa_check': {
          await sql\`UPDATE dsa_audits SET dpdpa_check_done = \${payload.done}, dpdpa_notes = \${payload.notes}, updated_at = NOW() WHERE id = \${payload.id}\`;
          await logActivity('audit', payload.id, 'dpdpa_updated', null, payload.done, 'DPDPA alignment check updated');
          return ok({ success: true });
        }

        case 'update_overall_risk': {
          await sql`UPDATE dsa_audits SET overall_risk=${payload.risk}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity('audit', payload.id, 'risk_updated', null, payload.risk, `Overall risk set to ${payload.risk}`);
          return ok({ success: true });
        }

        case 'update_report_ref': {
          await sql`UPDATE dsa_audits SET report_file_ref=${payload.ref}, report_delivered=true, report_sent_date=NOW(), status='Report Sent', updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity('audit', payload.id, 'report_filed', null, payload.ref, `Report reference recorded: ${payload.ref}`);
          return ok({ success: true });
        }

        case 'update_client': {
          await sql`UPDATE dsa_clients SET name=${payload.name}, email=${payload.email}, phone=${payload.phone}, org=${payload.org}, city=${payload.city}, notes=${payload.notes}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity('client', payload.id, 'updated', null, payload.name, `Client updated: ${payload.name}`);
          return ok({ success: true });
        }

        case 'cancel_retainer': {
          await sql`UPDATE dsa_retainers SET active=false, cancelled_date=NOW(), cancel_reason=${payload.reason}, updated_at=NOW() WHERE id=${payload.id}`;
          await sql`UPDATE dsa_clients SET on_retainer=false, updated_at=NOW() WHERE id=${payload.client_id}`;
          await logActivity('retainer', payload.id, 'cancelled', 'active', 'cancelled', `Retainer cancelled. Reason: ${payload.reason}`);
          return ok({ success: true });
        }

        case 'update_retainer_decision': {
          await sql`UPDATE dsa_audits SET retainer_offered=true, retainer_accepted=${payload.accepted}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity('audit', payload.id, 'retainer_decision', null, String(payload.accepted), `Retainer ${payload.accepted ? 'accepted' : 'declined'} by client`);
          return ok({ success: true });
        }

        case 'update_hibp_finding': {
          await sql`UPDATE dsa_findings SET hibp_checked=true, hibp_breached=${payload.breached}, hibp_breach_count=${payload.breach_count} WHERE id=${payload.id}`;
          await logActivity('audit', payload.audit_id, 'hibp_checked', null, String(payload.breached), `HIBP check for finding #${payload.id}: ${payload.breached ? 'BREACHED' : 'clean'}`);
          return ok({ success: true });
        }

                default:
          return err('Unknown POST action');
      }
    }

    return err('Method not allowed', 405);

  } catch (e) {
    console.error('DSA portal error:', e);
    return err(e.message || 'Internal error', 500);
  }
};
