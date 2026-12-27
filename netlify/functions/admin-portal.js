const { getDb } = require('./_db');
const { verifyAdminKey } = require('./_portal-auth');

const HEADERS = {
  'Access-Control-Allow-Origin': require("./_origin").origin() || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, x-admin-key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };

  if (!verifyAdminKey(event,'forensics')) {
    return { statusCode: 401, headers: HEADERS, body: JSON.stringify({ error: 'Unauthorised' }) };
  }

  let sql;
  try { sql = getDb('DSA_DATABASE_URL'); }
  catch { return {statusCode:503, headers:HEADERS, body:JSON.stringify({error:'Restricted workspace unavailable'})}; }

  // ── Extract request context for audit logging ──────────
  const clientIP = event.headers['x-forwarded-for']?.split(',')[0]?.trim()
    || event.headers['x-real-ip']
    || event.requestContext?.http?.sourceIp
    || 'unknown';
  const userAgent = event.headers['user-agent'] || 'unknown';
  const sessionId = event.headers['x-admin-key']
    ? require('crypto').createHash('sha256').update(event.headers['x-admin-key'] + clientIP).digest('hex').substring(0, 16)
    : 'unknown';

  try {
    // ── POST actions ──────────────────────────────────────
    if (event.httpMethod === 'POST') {
      const { action, ...payload } = JSON.parse(event.body || '{}');

      switch (action) {

        case 'update_query_status': {
          await sql`UPDATE queries SET status=${payload.status}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'query', payload.id, 'status_changed', null, payload.status, `Query status changed to ${payload.status}`);
          return ok({ success: true });
        }

        case 'update_case_status': {
          await sql`UPDATE cases SET status=${payload.status}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', payload.id, 'status_changed', null, payload.status, `Case milestone updated to ${payload.status}`);
          return ok({ success: true });
        }

        case 'update_nda': {
          await sql`UPDATE cases SET nda_signed=${payload.nda_signed}, nda_date=${payload.nda_date}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', payload.id, 'updated', null, 'nda_signed', `NDA signed and recorded. Date: ${payload.nda_date}`);
          return ok({ success: true });
        }

        case 'log_checklist': {
          // Dedicated checklist audit log entry
          const summary = payload.summary || '';
          const skipped = payload.skipped || '';
          const reason = payload.override_reason || '';
          let desc = `Milestone checklist completed for ${payload.milestone}. ${summary}`;
          if (skipped) desc += ` Skipped items: ${skipped}.`;
          if (reason) desc += ` Override reason: ${reason}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', payload.case_id, 'status_changed', payload.from_status, payload.to_status, desc);
          return ok({ success: true });
        }

        case 'update_case_priority': {
          await sql`UPDATE cases SET priority=${payload.priority}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', payload.id, 'updated', null, payload.priority, `Case priority set to ${payload.priority}`);
          return ok({ success: true });
        }

        case 'update_payment': {
          const updates = { payment_status: payload.payment_status, updated_at: 'NOW()' };
          if (payload.fee_paid !== null) {
            await sql`UPDATE cases SET payment_status=${payload.payment_status}, fee_paid=${payload.fee_paid}, updated_at=NOW() WHERE id=${payload.id}`;
          } else {
            const c = await sql`SELECT fee_agreed FROM cases WHERE id=${payload.id}`;
            await sql`UPDATE cases SET payment_status=${payload.payment_status}, fee_paid=${c[0]?.fee_agreed||0}, updated_at=NOW() WHERE id=${payload.id}`;
          }
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', payload.id, 'payment_received', null, payload.payment_status, `Payment status updated to ${payload.payment_status}`);
          return ok({ success: true });
        }

        case 'update_followup': {
          await sql`UPDATE queries SET follow_up_date=${payload.follow_up_date||null}, updated_at=NOW() WHERE id=${payload.id}`;
          return ok({ success: true });
        }

        case 'update_est_value': {
          await sql`UPDATE queries SET estimated_value=${payload.estimated_value||null}, updated_at=NOW() WHERE id=${payload.id}`;
          return ok({ success: true });
        }

        case 'add_note': {
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, payload.entity_type, payload.entity_id, 'note_added', null, null, payload.description);
          return ok({ success: true });
        }

        case 'add_task': {
          await sql`
            INSERT INTO tasks (case_id, title, task_type, due_date, status, created_at, updated_at)
            VALUES (${payload.case_id}, ${payload.title}, ${payload.task_type||'general'}, ${payload.due_date||null}, 'pending', NOW(), NOW())`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', payload.case_id, 'note_added', null, null, `Task added: ${payload.title}`);
          return ok({ success: true });
        }

        case 'complete_task': {
          await sql`UPDATE tasks SET status='completed', completed_at=NOW(), updated_at=NOW() WHERE id=${payload.id}`;
          return ok({ success: true });
        }

        case 'convert_to_case': {
          const q = await sql`SELECT * FROM queries WHERE id=${payload.query_id} LIMIT 1`;
          if (!q.length) return ok({ error: 'Query not found' });
          const query = q[0];

          // Upsert client
          let clientId;
          const existing = await sql`SELECT id FROM clients WHERE email=${query.contact_email} LIMIT 1`;
          if (existing.length) {
            clientId = existing[0].id;
            await sql`UPDATE clients SET total_cases=total_cases+1, updated_at=NOW() WHERE id=${clientId}`;
          } else {
            const newClient = await sql`
              INSERT INTO clients (name, email, org, client_type, dpdpa_consent, dpdpa_consent_date, created_at, updated_at)
              VALUES (${query.contact_name}, ${query.contact_email}, ${query.contact_org||null}, ${query.client_type}, true, NOW(), NOW(), NOW())
              RETURNING id`;
            clientId = newClient[0].id;
          }

          // Create case
          const newCase = await sql`
            INSERT INTO cases (query_id, client_id, case_title, service, case_type, status, priority, start_date, created_at, updated_at)
            VALUES (${query.id}, ${clientId}, ${query.service + ' — ' + query.contact_name}, ${query.service}, 'civil', 'intake', ${query.urgency?.includes('Emergency') ? 'critical' : 'normal'}, CURRENT_DATE, NOW(), NOW())
            RETURNING id, case_ref`;
          const caseRef = newCase[0].case_ref;

          await sql`UPDATE queries SET status='converted', converted_at=NOW(), client_id=${clientId}, updated_at=NOW() WHERE id=${payload.query_id}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'query', payload.query_id, 'status_changed', 'qualified', 'converted', `Converted to case ${caseRef}`);
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', newCase[0].id, 'created', null, 'intake', `Case ${caseRef} created from query #${payload.query_id}`);
          return ok({ success: true, case_ref: caseRef });
        }

        case 'create_case': {
          let clientId;
          const existing = await sql`SELECT id FROM clients WHERE email=${payload.client_email} LIMIT 1`;
          if (existing.length) {
            clientId = existing[0].id;
            await sql`UPDATE clients SET total_cases=total_cases+1, updated_at=NOW() WHERE id=${clientId}`;
          } else {
            const newClient = await sql`
              INSERT INTO clients (name, email, org, client_type, dpdpa_consent, dpdpa_consent_date, created_at, updated_at)
              VALUES (${payload.client_name}, ${payload.client_email}, ${payload.client_org||null}, 'Individual', true, NOW(), NOW(), NOW())
              RETURNING id`;
            clientId = newClient[0].id;
          }

          const newCase = await sql`
            INSERT INTO cases (client_id, case_title, service, case_type, status, priority, fee_agreed, deadline_date, internal_notes, start_date, created_at, updated_at)
            VALUES (${clientId}, ${payload.case_title}, ${payload.service}, 'civil', 'intake', ${payload.priority||'normal'}, ${payload.fee_agreed||null}, ${payload.deadline_date||null}, ${payload.internal_notes||null}, CURRENT_DATE, NOW(), NOW())
            RETURNING id, case_ref`;

          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'case', newCase[0].id, 'created', null, 'intake', `Case ${newCase[0].case_ref} created manually`);
          return ok({ success: true, case_ref: newCase[0].case_ref });
        }

        case 'update_report_status': {
          const tsField = payload.status === 'approved' ? ', approved_at=NOW()' : payload.status === 'delivered' ? ', delivered_at=NOW()' : '';
          await sql`UPDATE forensic_reports SET status=${payload.status}, updated_at=NOW() WHERE id=${payload.id}`;
          await logActivity(sql, {ip:clientIP, ua:userAgent, sid:sessionId}, 'report', payload.id, 'status_changed', null, payload.status, `Report status changed to ${payload.status}`);
          return ok({ success: true });
        }

        case 'get_case_exhibits': {
          const rows = await sql`
            SELECT e.*, c.case_ref FROM exhibits e
            JOIN cases c ON e.case_id=c.id
            WHERE e.case_id=${payload.case_id} ORDER BY e.received_at DESC`;
          return ok({ items: rows });
        }

        case 'get_case_tasks': {
          const rows = await sql`
            SELECT t.*, tm.name as assigned_name FROM tasks t
            LEFT JOIN team tm ON t.assigned_to=tm.id
            WHERE t.case_id=${payload.case_id} ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC`;
          return ok({ items: rows });
        }

        case 'get_notes': {
          const rows = await sql`
            SELECT a.*, tm.name as performed_by_name FROM activity_log a
            LEFT JOIN team tm ON a.performed_by=tm.id
            WHERE a.entity_type=${payload.entity_type} AND a.entity_id=${payload.entity_id}
            AND a.action IN ('note_added','created','status_changed','payment_received','document_uploaded')
            ORDER BY a.performed_at DESC LIMIT 30`;
          return ok({ items: rows });
        }

        case 'get_case_docs': {
          const rows = await sql`
            SELECT * FROM documents WHERE case_id=${payload.case_id} ORDER BY created_at DESC`;
          return ok({ items: rows });
        }

        case 'get_coc': {
          const rows = await sql`
            SELECT coc.*, tm.name as performed_by_name FROM chain_of_custody coc
            LEFT JOIN team tm ON coc.performed_by=tm.id
            WHERE coc.exhibit_id=${payload.exhibit_id} ORDER BY coc.performed_at ASC`;
          return ok({ items: rows });
        }

        default:
          return ok({ error: `Unknown action: ${action}` });
      }
    }

    // ── GET requests ──────────────────────────────────────
    const { type, filter, search, page } = event.queryStringParameters || {};
    const limit = 50;
    const offset = ((parseInt(page)||1) - 1) * limit;
    const s = `%${search||''}%`;

    switch (type) {

      case 'dashboard': {
        // Stats
        let stats = {};
        try {
          const v = await sql`SELECT * FROM v_dashboard LIMIT 1`;
          stats = v[0] || {};
        } catch(e) {
          // View may not exist yet — fallback
          const r = await sql`
            SELECT
              (SELECT COUNT(*) FROM queries WHERE status='new') AS new_queries,
              (SELECT COUNT(*) FROM queries WHERE urgency LIKE 'Emergency%' AND status='new') AS emergency_queries,
              (SELECT COUNT(*) FROM cases WHERE status NOT IN ('closed','withdrawn')) AS active_cases,
              (SELECT COUNT(*) FROM cases WHERE deadline_date<=CURRENT_DATE+3 AND status NOT IN ('closed','delivered','withdrawn')) AS cases_due_soon,
              0 AS exhibits_pending,
              0 AS overdue_tasks,
              0 AS overdue_invoices,
              (SELECT COALESCE(SUM(fee_paid),0) FROM cases) AS total_revenue_inr,
              0 AS outstanding_inr`;
          stats = r[0] || {};
        }

        // Recent queries
        const recentQ = await sql`
          SELECT id,contact_name,contact_email,service,status,urgency,created_at
          FROM queries ORDER BY created_at DESC LIMIT 5`;

        // Recent cases
        const recentC = await sql`
          SELECT c.id,c.case_ref,c.case_title,c.service,c.status,c.priority,c.deadline_date,
            cl.name AS client_name, cl.org AS client_org
          FROM cases c LEFT JOIN clients cl ON c.client_id=cl.id
          WHERE c.status NOT IN ('closed','withdrawn')
          ORDER BY c.created_at DESC LIMIT 5`;

        return ok({ stats, recent_queries: recentQ, recent_cases: recentC });
      }

      case 'queries': {
        let rows;
        if (filter !== 'all' && search) {
          rows = await sql`SELECT * FROM queries WHERE status=${filter} AND (contact_name ILIKE ${s} OR contact_email ILIKE ${s} OR service ILIKE ${s}) ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`;
        } else if (filter !== 'all') {
          rows = await sql`SELECT * FROM queries WHERE status=${filter} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`;
        } else if (search) {
          rows = await sql`SELECT * FROM queries WHERE contact_name ILIKE ${s} OR contact_email ILIKE ${s} OR service ILIKE ${s} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`;
        } else {
          rows = await sql`SELECT * FROM queries ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`;
        }
        return ok({ items: rows });
      }

      case 'cases': {
        let rows;
        const baseQ = filter !== 'all'
          ? sql`SELECT c.*,cl.name AS client_name,cl.org AS client_org,cl.client_type,t.name AS assigned_to_name FROM cases c LEFT JOIN clients cl ON c.client_id=cl.id LEFT JOIN team t ON c.assigned_to=t.id WHERE c.status=${filter} ORDER BY CASE c.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 ELSE 3 END, c.deadline_date ASC NULLS LAST LIMIT ${limit} OFFSET ${offset}`
          : sql`SELECT c.*,cl.name AS client_name,cl.org AS client_org,cl.client_type,t.name AS assigned_to_name FROM cases c LEFT JOIN clients cl ON c.client_id=cl.id LEFT JOIN team t ON c.assigned_to=t.id ORDER BY CASE c.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 ELSE 3 END, c.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
        rows = await baseQ;
        return ok({ items: rows });
      }

      case 'exhibits': {
        let rows;
        try {
          if (filter === 'all') {
            rows = await sql`SELECT e.*,c.case_ref,c.case_title FROM exhibits e LEFT JOIN cases c ON e.case_id=c.id ORDER BY e.received_at DESC LIMIT ${limit} OFFSET ${offset}`;
          } else if (filter === 'pending') {
            rows = await sql`SELECT e.*,c.case_ref,c.case_title FROM exhibits e LEFT JOIN cases c ON e.case_id=c.id WHERE e.acquisition_status='pending' ORDER BY e.received_at DESC LIMIT ${limit} OFFSET ${offset}`;
          } else if (filter === 'returned') {
            rows = await sql`SELECT e.*,c.case_ref,c.case_title FROM exhibits e LEFT JOIN cases c ON e.case_id=c.id WHERE e.return_status='returned' ORDER BY e.received_at DESC LIMIT ${limit} OFFSET ${offset}`;
          } else {
            rows = await sql`SELECT e.*,c.case_ref,c.case_title FROM exhibits e LEFT JOIN cases c ON e.case_id=c.id WHERE e.acquisition_status=${filter} ORDER BY e.received_at DESC LIMIT ${limit} OFFSET ${offset}`;
          }
        } catch(e) {
          rows = [];
        }
        return ok({ items: rows });
      }

      case 'tasks': {
        let rows;
        try {
          if (filter === 'all') {
            rows = await sql`SELECT t.*,c.case_ref,tm.name AS assigned_name FROM tasks t LEFT JOIN cases c ON t.case_id=c.id LEFT JOIN team tm ON t.assigned_to=tm.id ORDER BY t.due_date ASC NULLS LAST, t.created_at DESC LIMIT ${limit}`;
          } else {
            rows = await sql`SELECT t.*,c.case_ref,tm.name AS assigned_name FROM tasks t LEFT JOIN cases c ON t.case_id=c.id LEFT JOIN team tm ON t.assigned_to=tm.id WHERE t.status=${filter} ORDER BY t.due_date ASC NULLS LAST LIMIT ${limit}`;
          }
        } catch(e) { rows = []; }
        return ok({ items: rows });
      }

      case 'invoices': {
        let rows;
        try {
          if (filter === 'all') {
            rows = await sql`SELECT i.*,cl.name AS client_name FROM invoices i LEFT JOIN clients cl ON i.client_id=cl.id ORDER BY i.invoice_date DESC LIMIT ${limit}`;
          } else {
            rows = await sql`SELECT i.*,cl.name AS client_name FROM invoices i LEFT JOIN clients cl ON i.client_id=cl.id WHERE i.payment_status=${filter} ORDER BY i.invoice_date DESC LIMIT ${limit}`;
          }
        } catch(e) { rows = []; }
        return ok({ items: rows });
      }

      case 'clients': {
        let rows;
        if (search) {
          rows = await sql`SELECT * FROM clients WHERE name ILIKE ${s} OR email ILIKE ${s} OR org ILIKE ${s} ORDER BY created_at DESC LIMIT ${limit}`;
        } else {
          rows = await sql`SELECT * FROM clients ORDER BY total_cases DESC, created_at DESC LIMIT ${limit}`;
        }
        return ok({ items: rows });
      }

      case 'reports': {
        let rows;
        try {
          if (filter === 'all') {
            rows = await sql`SELECT r.*,c.case_ref FROM forensic_reports r LEFT JOIN cases c ON r.case_id=c.id ORDER BY r.created_at DESC LIMIT ${limit}`;
          } else {
            rows = await sql`SELECT r.*,c.case_ref FROM forensic_reports r LEFT JOIN cases c ON r.case_id=c.id WHERE r.status=${filter} ORDER BY r.created_at DESC LIMIT ${limit}`;
          }
        } catch(e) { rows = []; }
        return ok({ items: rows });
      }

      case 'activity': {
        const rows = await sql`
          SELECT a.*,tm.name AS performed_by_name FROM activity_log a
          LEFT JOIN team tm ON a.performed_by=tm.id
          ORDER BY a.performed_at DESC LIMIT 100`;
        return ok({ items: rows });
      }

      default:
        return ok({ error: 'Unknown type' });
    }

  } catch (err) {
    console.error('Admin portal error:', err);
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'Something went wrong. Check the function logs.' }) };
  }
};

function ok(data) {
  return { statusCode: 200, headers: HEADERS, body: JSON.stringify(data) };
}

async function logActivity(sql, ctx, entityType, entityId, action, oldValue, newValue, description) {
  try {
    const ip = ctx?.ip || 'unknown';
    const ua = ctx?.ua || 'unknown';
    const sid = ctx?.sid || null;
    await sql`
      INSERT INTO activity_log (entity_type, entity_id, action, old_value, new_value, description, ip_address, user_agent, session_id, performed_at)
      VALUES (${entityType}, ${entityId}, ${action}, ${oldValue||null}, ${newValue||null}, ${description}, ${ip}, ${ua}, ${sid}, NOW())`;
  } catch(e) { /* non-blocking */ }
}

exports.handler = require('./_guard').guardAdmin(exports.handler,'forensics');
