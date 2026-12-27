const { getDb } = require('./_db');
const { ensurePortalSchema } = require('./_portal-schema');
const { createLogger } = require('./_logger');
const { buildInviteUrl, createInviteToken, hashInviteToken, sendInviteEmail, verifyAdminKey } = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, x-admin-key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const ok = (data) => ({ statusCode: 200, headers: HEADERS, body: JSON.stringify(data) });
const err = (msg, code = 400) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify({ error: msg }) });

function getSql() {
  return getDb('DSA_DATABASE_URL');
}

function inviteExpiryIso(hours = 72) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
  const log = createLogger('dsa-portal', event);

  if (!verifyAdminKey(event)) {
    log.warn('Unauthorised request');
    return err('Unauthorised', 401);
  }

  try {
    const sql = getSql();
    await ensurePortalSchema(sql);

    const clientIP = event.headers['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';

    const logActivity = async (entityType, entityId, action, oldVal, newVal, description) => {
      try {
        await sql`
          INSERT INTO dsa_activity_log (entity_type, entity_id, action, old_value, new_value, description, ip_address)
          VALUES (${entityType}, ${entityId}, ${action}, ${oldVal}, ${newVal}, ${description}, ${clientIP})
        `;
      } catch {
        // Logging should not block the primary operation.
      }
    };
    if (event.httpMethod === 'GET') {
      const { action } = event.queryStringParameters || {};

      switch (action) {
        case 'dashboard': {
          const [dash] = await sql`SELECT * FROM v_dsa_dashboard`;
          return ok(dash || {});
        }

        case 'audits': {
          const rows = await sql`SELECT * FROM v_dsa_active_audits LIMIT 50`;
          return ok(rows);
        }

        case 'all_audits': {
          const rows = await sql`
            SELECT a.*, c.name AS client_name, c.org, c.email
            FROM dsa_audits a
            JOIN dsa_clients c ON c.id = a.client_id
            ORDER BY a.created_at DESC
            LIMIT 100
          `;
          return ok(rows);
        }

        case 'audit_detail': {
          const id = Number(event.queryStringParameters?.id);
          if (!id) return err('Audit id required.');
          const [audit] = await sql`
            SELECT a.*, c.name AS client_name, c.org, c.email, c.phone
            FROM dsa_audits a
            JOIN dsa_clients c ON c.id = a.client_id
            WHERE a.id = ${id}
          `;
          const findings = await sql`
            SELECT *
            FROM dsa_findings
            WHERE audit_id = ${id}
            ORDER BY
              CASE severity
                WHEN 'Critical' THEN 1
                WHEN 'High' THEN 2
                WHEN 'Medium' THEN 3
                WHEN 'Low' THEN 4
                ELSE 5
              END,
              platform
          `;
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
            FROM dsa_invoices i
            JOIN dsa_clients c ON c.id = i.client_id
            ORDER BY i.invoice_date DESC
            LIMIT 100
          `;
          return ok(rows);
        }

        case 'activity': {
          const rows = await sql`SELECT * FROM dsa_activity_log ORDER BY performed_at DESC LIMIT 100`;
          return ok(rows);
        }

        case 'client_portal_users': {
          const clientId = Number(event.queryStringParameters?.client_id);
          if (!clientId) return err('Client id required.');
          const rows = await sql`
            SELECT id, client_id, full_name, email, role, status, last_login_at, created_at
            FROM dsa_portal_users
            WHERE client_id = ${clientId}
            ORDER BY CASE role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END, created_at ASC
          `;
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
            VALUES (
              ${payload.name},
              ${payload.email},
              ${payload.phone || null},
              ${payload.org || null},
              ${payload.designation || null},
              ${payload.client_type || 'SME'},
              ${payload.city || null},
              ${payload.source || null},
              ${payload.notes || null},
              ${payload.dpdpa_consent || false}
            )
            RETURNING id, name
          `;
          await logActivity('client', client.id, 'created', null, payload.name, `DSA client created: ${payload.name}`);
          return ok({ success: true, client });
        }

        case 'create_audit': {
          const [audit] = await sql`
            INSERT INTO dsa_audits (client_id, audit_ref, package, fee_agreed_inr, platforms_in_scope, accounts_count, scope_notes, scheduled_date)
            VALUES (
              ${payload.client_id},
              '',
              ${payload.package || 'Business'},
              ${payload.fee_agreed_inr || null},
              ${payload.platforms_in_scope || []},
              ${payload.accounts_count || null},
              ${payload.scope_notes || null},
              ${payload.scheduled_date || null}
            )
            RETURNING id, audit_ref
          `;
          await sql`UPDATE dsa_clients SET total_audits = total_audits + 1, updated_at = NOW() WHERE id = ${payload.client_id}`;
          await logActivity('audit', audit.id, 'created', null, audit.audit_ref, `DSA audit created: ${audit.audit_ref}`);
          return ok({ success: true, audit });
        }

        case 'update_audit_status': {
          const [current] = await sql`SELECT status FROM dsa_audits WHERE id = ${payload.id}`;
          await sql`UPDATE dsa_audits SET status = ${payload.status}, updated_at = NOW() WHERE id = ${payload.id}`;
          if (payload.status === 'In Progress') await sql`UPDATE dsa_audits SET audit_date = NOW() WHERE id = ${payload.id}`;
          if (payload.status === 'Report Sent') {
            await sql`UPDATE dsa_audits SET report_sent_date = NOW(), report_delivered = true WHERE id = ${payload.id}`;
          }
          await logActivity('audit', payload.id, 'status_changed', current?.status || null, payload.status, `Audit status changed to ${payload.status}`);
          return ok({ success: true });
        }

        case 'add_finding': {
          const [finding] = await sql`
            INSERT INTO dsa_findings (audit_id, platform, category, severity, finding, evidence, recommendation, remediated_during_audit)
            VALUES (
              ${payload.audit_id},
              ${payload.platform},
              ${payload.category},
              ${payload.severity},
              ${payload.finding},
              ${payload.evidence || null},
              ${payload.recommendation || null},
              ${payload.remediated_during_audit || false}
            )
            RETURNING id
          `;
          await sql`
            UPDATE dsa_audits
            SET findings_count = findings_count + 1,
                critical_count = critical_count + (CASE WHEN ${payload.severity} = 'Critical' THEN 1 ELSE 0 END),
                high_count = high_count + (CASE WHEN ${payload.severity} = 'High' THEN 1 ELSE 0 END),
                medium_count = medium_count + (CASE WHEN ${payload.severity} = 'Medium' THEN 1 ELSE 0 END),
                low_count = low_count + (CASE WHEN ${payload.severity} = 'Low' THEN 1 ELSE 0 END),
                updated_at = NOW()
            WHERE id = ${payload.audit_id}
          `;
          await logActivity('audit', payload.audit_id, 'finding_added', null, payload.severity, `Finding added: ${payload.platform} — ${payload.severity}`);
          return ok({ success: true, finding });
        }

        case 'remediate_finding': {
          await sql`
            UPDATE dsa_findings
            SET remediated = true,
                remediated_at = NOW(),
                remediation_notes = ${payload.notes || null}
            WHERE id = ${payload.id}
          `;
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
          const refs = await sql`
            SELECT invoice_ref
            FROM dsa_invoices
            WHERE invoice_ref LIKE ${'SD-DSA-INV-' + yr + '-%'}
            ORDER BY id DESC
            LIMIT 1
          `;
          const seq = refs.length ? parseInt(refs[0].invoice_ref.split('-').pop(), 10) + 1 : 1;
          const invoiceRef = `SD-DSA-INV-${yr}-${String(seq).padStart(4, '0')}`;

          const [invoice] = await sql`
            INSERT INTO dsa_invoices (
              audit_id, client_id, invoice_ref, base_amount_inr, cgst_inr, sgst_inr, igst_inr, total_inr,
              supply_type, client_gstin, payment_status, line_item_desc
            )
            VALUES (
              ${payload.audit_id},
              ${payload.client_id},
              ${invoiceRef},
              ${base},
              ${cgst || null},
              ${sgst || null},
              ${igst || null},
              ${total},
              ${payload.supply_type || 'intra-state'},
              ${payload.client_gstin || null},
              'Unpaid',
              ${payload.line_item_desc || 'Digital Security Audit Services'}
            )
            RETURNING id, invoice_ref, total_inr
          `;
          await sql`UPDATE dsa_clients SET total_billed_inr = total_billed_inr + ${total}, updated_at = NOW() WHERE id = ${payload.client_id}`;
          await logActivity('invoice', invoice.id, 'created', null, invoiceRef, `Invoice created: ${invoiceRef} — ₹${total.toLocaleString('en-IN')}`);
          return ok({ success: true, invoice });
        }

        case 'mark_paid': {
          await sql`
            UPDATE dsa_invoices
            SET payment_status = 'Paid',
                payment_date = ${payload.payment_date || new Date().toISOString().split('T')[0]},
                payment_method = ${payload.payment_method || null}
            WHERE id = ${payload.id}
          `;
          await logActivity('invoice', payload.id, 'payment_received', 'Unpaid', 'Paid', `Invoice #${payload.id} marked as paid`);
          return ok({ success: true });
        }

        case 'create_retainer': {
          const nextDue = new Date();
          nextDue.setDate(nextDue.getDate() + 90);
          const nextDueDate = nextDue.toISOString().split('T')[0];
          const [retainer] = await sql`
            INSERT INTO dsa_retainers (client_id, initial_audit_id, fee_quarterly_inr, next_review_due)
            VALUES (${payload.client_id}, ${payload.audit_id}, ${payload.fee_quarterly_inr}, ${nextDueDate})
            RETURNING id
          `;
          await sql`
            UPDATE dsa_clients
            SET on_retainer = true,
                retainer_fee_qtr = ${payload.fee_quarterly_inr},
                retainer_started = NOW(),
                retainer_next_due = ${nextDueDate},
                updated_at = NOW()
            WHERE id = ${payload.client_id}
          `;
          await logActivity('retainer', retainer.id, 'created', null, payload.fee_quarterly_inr, `Retainer created for client ${payload.client_id}`);
          return ok({ success: true, retainer });
        }

        case 'complete_retainer_review': {
          const nextDue = new Date();
          nextDue.setDate(nextDue.getDate() + 90);
          const nextDueDate = nextDue.toISOString().split('T')[0];
          await sql`
            UPDATE dsa_retainers
            SET last_review_date = NOW(),
                next_review_due = ${nextDueDate},
                reviews_completed = reviews_completed + 1,
                updated_at = NOW()
            WHERE id = ${payload.id}
          `;
          await sql`UPDATE dsa_clients SET retainer_next_due = ${nextDueDate}, updated_at = NOW() WHERE id = ${payload.client_id}`;
          await logActivity('retainer', payload.id, 'review_completed', null, nextDueDate, 'Quarterly review completed. Next due in 90 days.');
          return ok({ success: true });
        }

        case 'update_dpdpa_check': {
          await sql`
            UPDATE dsa_audits
            SET dpdpa_check_done = ${payload.done},
                dpdpa_notes = ${payload.notes || null},
                updated_at = NOW()
            WHERE id = ${payload.id}
          `;
          await logActivity('audit', payload.id, 'dpdpa_updated', null, String(payload.done), 'DPDPA alignment check updated');
          return ok({ success: true });
        }

        case 'update_overall_risk': {
          await sql`UPDATE dsa_audits SET overall_risk = ${payload.risk}, updated_at = NOW() WHERE id = ${payload.id}`;
          await logActivity('audit', payload.id, 'risk_updated', null, payload.risk, `Overall risk set to ${payload.risk}`);
          return ok({ success: true });
        }

        case 'update_report_ref': {
          await sql`
            UPDATE dsa_audits
            SET report_file_ref = ${payload.ref},
                report_delivered = true,
                report_sent_date = NOW(),
                status = 'Report Sent',
                updated_at = NOW()
            WHERE id = ${payload.id}
          `;
          await logActivity('audit', payload.id, 'report_filed', null, payload.ref, `Report reference recorded: ${payload.ref}`);
          return ok({ success: true });
        }

        case 'update_client': {
          await sql`
            UPDATE dsa_clients
            SET name = ${payload.name},
                email = ${payload.email},
                phone = ${payload.phone || null},
                org = ${payload.org || null},
                city = ${payload.city || null},
                notes = ${payload.notes || null},
                updated_at = NOW()
            WHERE id = ${payload.id}
          `;
          await logActivity('client', payload.id, 'updated', null, payload.name, `Client updated: ${payload.name}`);
          return ok({ success: true });
        }

        case 'cancel_retainer': {
          await sql`
            UPDATE dsa_retainers
            SET active = false,
                cancelled_date = NOW(),
                cancel_reason = ${payload.reason},
                updated_at = NOW()
            WHERE id = ${payload.id}
          `;
          await sql`UPDATE dsa_clients SET on_retainer = false, updated_at = NOW() WHERE id = ${payload.client_id}`;
          await logActivity('retainer', payload.id, 'cancelled', 'active', 'cancelled', `Retainer cancelled. Reason: ${payload.reason}`);
          return ok({ success: true });
        }

        case 'update_retainer_decision': {
          await sql`
            UPDATE dsa_audits
            SET retainer_offered = true,
                retainer_accepted = ${payload.accepted},
                updated_at = NOW()
            WHERE id = ${payload.id}
          `;
          await logActivity('audit', payload.id, 'retainer_decision', null, String(payload.accepted), `Retainer ${payload.accepted ? 'accepted' : 'declined'} by client`);
          return ok({ success: true });
        }

        case 'update_hibp_finding': {
          await sql`
            UPDATE dsa_findings
            SET hibp_checked = true,
                hibp_breached = ${payload.breached},
                hibp_breach_count = ${payload.breach_count}
            WHERE id = ${payload.id}
          `;
          await logActivity('audit', payload.audit_id, 'hibp_checked', null, String(payload.breached), `HIBP check for finding #${payload.id}: ${payload.breached ? 'BREACHED' : 'clean'}`);
          return ok({ success: true });
        }

        case 'create_portal_user': {
          const clientId = Number(payload.client_id);
          const fullName = String(payload.full_name || '').trim();
          const email = String(payload.email || '').trim().toLowerCase();
          const role = String(payload.role || 'viewer');
          if (!clientId || !fullName || !email) return err('Client, full name, and email are required.');
          if (!['owner', 'admin', 'viewer'].includes(role)) return err('Invalid portal role.');

          const existing = await sql`SELECT id FROM dsa_portal_users WHERE LOWER(email) = ${email} LIMIT 1`;
          if (existing[0]) return err('A portal user with this email already exists.');

          const inviteToken = createInviteToken();
          const inviteHash = hashInviteToken(inviteToken);
          const inviteUrl = buildInviteUrl(process.env.CLIENT_PORTAL_URL || '/client.html', inviteToken);
          const expiry = inviteExpiryIso();

          const [user] = await sql`
            INSERT INTO dsa_portal_users (client_id, full_name, email, role, status, invite_token_hash, invite_expires_at)
            VALUES (${clientId}, ${fullName}, ${email}, ${role}, 'invited', ${inviteHash}, ${expiry})
            RETURNING id, client_id, full_name, email, role, status, last_login_at, created_at
          `;
          const [clientRow] = await sql`SELECT name, org FROM dsa_clients WHERE id = ${clientId} LIMIT 1`;
          const emailSent = await sendInviteEmail({
            to: email,
            fullName,
            orgName: clientRow?.org || clientRow?.name || '',
            inviteUrl,
          });
          await logActivity('portal_user', user.id, 'created', null, role, `Portal user created: ${email} (${role})`);
          return ok({ success: true, user, invite_url: inviteUrl, email_sent: emailSent });
        }

        case 'admin_reset_portal_user': {
          const userId = Number(payload.user_id);
          if (!userId) return err('Portal user required.');
          const [existing] = await sql`SELECT id, email FROM dsa_portal_users WHERE id = ${userId}`;
          if (!existing) return err('Portal user not found.', 404);

          const inviteToken = createInviteToken();
          const inviteHash = hashInviteToken(inviteToken);
          const inviteUrl = buildInviteUrl(process.env.CLIENT_PORTAL_URL || '/client.html', inviteToken);
          const expiry = inviteExpiryIso();

          await sql`
            UPDATE dsa_portal_users
            SET status = 'invited',
                password_hash = NULL,
                invite_token_hash = ${inviteHash},
                invite_expires_at = ${expiry},
                token_version = token_version + 1,
                updated_at = NOW()
            WHERE id = ${userId}
          `;
          const emailSent = await sendInviteEmail({
            to: existing.email,
            fullName: existing.email,
            inviteUrl,
          });
          await logActivity('portal_user', userId, 'invite_reset', null, 'invited', `Portal invite reset for ${existing.email}`);
          return ok({ success: true, invite_url: inviteUrl, email_sent: emailSent });
        }

        case 'admin_update_portal_user_role': {
          const userId = Number(payload.user_id);
          const role = String(payload.role || '');
          if (!userId || !['owner', 'admin', 'viewer'].includes(role)) return err('Valid portal user and role are required.');
          await sql`UPDATE dsa_portal_users SET role = ${role}, updated_at = NOW() WHERE id = ${userId}`;
          await logActivity('portal_user', userId, 'role_changed', null, role, `Portal role updated to ${role}`);
          return ok({ success: true });
        }

        case 'admin_toggle_portal_user_status': {
          const userId = Number(payload.user_id);
          const status = String(payload.status || '');
          if (!userId || !['invited', 'active', 'disabled'].includes(status)) return err('Valid portal user and status are required.');
          await sql`
            UPDATE dsa_portal_users
            SET status = ${status},
                token_version = token_version + 1,
                updated_at = NOW()
            WHERE id = ${userId}
          `;
          await logActivity('portal_user', userId, 'status_changed', null, status, `Portal user status changed to ${status}`);
          return ok({ success: true });
        }

        case 'run_dns_check': {
          const domain = String(payload.domain || '')
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//, '')
            .replace(/\/.*$/, '');
          if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
            return err('Please enter a valid domain name (e.g. example.com).');
          }
          async function doh(name, type) {
            const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
              headers: { Accept: 'application/dns-json' },
            });
            if (!r.ok) return [];
            const data = await r.json();
            return (data.Answer || []).map((a) => String(a.data || '').replace(/^"|"$/g, ''));
          }
          const [txtRecords, dmarcRecords, mxRecords] = await Promise.all([
            doh(domain, 'TXT'),
            doh(`_dmarc.${domain}`, 'TXT'),
            doh(domain, 'MX'),
          ]);
          const spf = txtRecords.find((t) => /v=spf1/i.test(t)) || null;
          const dmarc = dmarcRecords.find((t) => /v=dmarc1/i.test(t)) || null;
          const dmarcPolicy = dmarc ? (dmarc.match(/p=([a-z]+)/i)?.[1]?.toLowerCase() || 'none') : null;
          if (payload.audit_id) {
            await logActivity('audit', Number(payload.audit_id), 'dns_checked', null, domain, `Live DNS check for ${domain}: SPF=${spf ? 'present' : 'missing'}, DMARC=${dmarcPolicy || 'missing'}`);
          }
          return ok({
            success: true,
            domain,
            spf: { present: Boolean(spf), record: spf },
            dmarc: { present: Boolean(dmarc), policy: dmarcPolicy, record: dmarc },
            mx: mxRecords,
          });
        }

        default:
          return err('Unknown POST action');
      }
    }

    return err('Method not allowed', 405);
  } catch (e) {
    log.error('DSA portal error', e);
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Something went wrong. Check the function logs using the request ID.', requestId: log.requestId }) };
  }
};

exports.handler = require('./_guard').guardAdmin(exports.handler);
