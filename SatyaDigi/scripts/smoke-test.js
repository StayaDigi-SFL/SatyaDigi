#!/usr/bin/env node
/**
 * Phase 0 Smoke Tests for SatyaDigi site & portal functions.
 * Usage:
 *   BASE_URL=https://satyadigi.com node scripts/smoke-test.js
 *   ADMIN_PASSWORD=... BASE_URL=https://satyadigi.com node scripts/smoke-test.js
 */
const BASE = (process.env.BASE_URL || 'https://satyadigi.com').replace(/\/$/, '');
const ADMIN_KEY = process.env.ADMIN_PASSWORD || '';

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}: ${err.message}`);
    failed++;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

(async () => {
  for (const p of ['/', '/grow', '/grow/scan', '/contact', '/dsa', '/client.html', '/sd-ops-8f4k2m/dsa.html']) {
    await check(`GET ${p} -> 200`, async () => {
      const r = await fetch(`${BASE}${p}`);
      assert(r.status === 200, `Expected 200, got ${r.status}`);
    });
  }

  await check('submit-query missing fields -> 400', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/submit-query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Smoke' }),
    });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await check('submit-query honeypot -> 200 queryId=0', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/submit-query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bot', email: 'bot@example.com', clientType: 'SME', service: 'Grow', description: 'Test', website: 'spam' }),
    });
    const d = await r.json();
    assert(r.status === 200 && d.success === true && d.queryId === 0, `Unexpected response: ${JSON.stringify(d)}`);
  });

  await check('dsa-portal unauthenticated -> 401', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/dsa-portal?action=dashboard`, {
      headers: { 'x-admin-key': 'invalid-smoke-key' },
    });
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  if (ADMIN_KEY) {
    await check('dsa-portal authenticated dashboard -> 200', async () => {
      const r = await fetch(`${BASE}/.netlify/functions/dsa-portal?action=dashboard`, {
        headers: { 'x-admin-key': ADMIN_KEY },
      });
      const d = await r.json().catch(() => ({}));
      assert(r.status === 200, `Expected 200, got ${r.status} (${d.error || 'unknown'})`);
    });

    await check('dsa-portal authenticated clients -> 200', async () => {
      const r = await fetch(`${BASE}/.netlify/functions/dsa-portal?action=clients`, {
        headers: { 'x-admin-key': ADMIN_KEY },
      });
      const d = await r.json().catch(() => ({}));
      assert(r.status === 200 && Array.isArray(d), `Expected 200 array, got ${r.status} (${d.error || 'unknown'})`);
    });
  } else {
    console.log('SKIP  dsa-portal authenticated checks (set ADMIN_PASSWORD env to run)');
  }

  await check('client-auth empty login -> 400 (or 500 if secret unset)', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/client-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login', email: '', password: '' }),
    });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await check('client-portal unauthenticated -> 401', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/client-portal?action=overview`);
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  await check('site-scan blocks localhost SSRF -> 400', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/site-scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: 'http://127.0.0.1:8080' }),
    });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await check('public-config -> 200', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/public-config`);
    assert(r.status === 200, `Expected 200, got ${r.status}`);
  });

  await check('auth-request-link invalid email -> 400', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/auth-request-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert(r.status === 400, `Expected 400, got ${r.status}`);
  });

  await check('report-unlock unauthenticated -> 401', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/report-unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scanId: 'scan_test' }),
    });
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  await check('portal-scans unauthenticated -> 401', async () => {
    const r = await fetch(`${BASE}/.netlify/functions/portal-scans`);
    assert(r.status === 401, `Expected 401, got ${r.status}`);
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
