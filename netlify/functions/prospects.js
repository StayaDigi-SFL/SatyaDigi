const dns = require('dns').promises;
const { safeFetchText, certificateProblem, connectionProblem } = require('./_scan-network');
const { pageSignals } = require('./_scan-page');
const emailPolicy = require('../../assets/email-policy');
const { getDb } = require('./_db');
const { createLogger } = require('./_logger');
const { verifyAdminKey } = require('./_portal-auth');

const HEADERS = {
  'Cache-Control': 'private, no-store',
  'Access-Control-Allow-Origin': process.env.URL || 'https://satyadigi.com',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-admin-key',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
};

const json = (code, body) => ({ statusCode: code, headers: HEADERS, body: JSON.stringify(body) });

const SOCIAL_ONLY_HOSTS = new Set([
  'facebook.com', 'www.facebook.com', 'm.facebook.com',
  'instagram.com', 'www.instagram.com',
  'wa.me', 'api.whatsapp.com', 'linktr.ee',
  'linkedin.com', 'www.linkedin.com', 'youtube.com', 'www.youtube.com',
]);

function extractDomain(rawUrl) {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    return u.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isSocialOnly(rawUrl) {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`).hostname.toLowerCase();
    return SOCIAL_ONLY_HOSTS.has(host);
  } catch {
    return false;
  }
}

// [] means the record is confirmed absent. null means the lookup gave no answer.
async function safeDns(fn) {
  let timer;
  try {
    return await Promise.race([
      fn(),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('DNS timeout')), 2500); }),
    ]);
  } catch (err) {
    return ['ENODATA', 'ENOTFOUND'].includes(err.code) ? [] : null;
  } finally {
    clearTimeout(timer);
  }
}

// Returns null when no conclusion can be drawn, so nothing false is recorded about a business.
async function qualifyWebsite(websiteUrl, rating, reviews) {
  const domain = extractDomain(websiteUrl);
  const evidence = [];
  const boost = Math.min(20, Math.floor((Number(reviews) || 0) / 5)) + ((Number(rating) || 0) >= 4.0 ? 5 : 0);

  if (!websiteUrl || !domain || isSocialOnly(websiteUrl)) {
    evidence.push(websiteUrl ? `Uses social-only link (${domain})` : 'No website listed on Google Business Profile');
    return {
      domain,
      bucket: 'no_website',
      opportunityScore: Math.min(99, 75 + boost),
      recommendedOffer: 'Website & Business Launch',
      evidence,
    };
  }

  // The address comes from a third-party listing, so it goes through the guarded scanner transport.
  let page;
  try {
    const target = /^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`;
    page = await safeFetchText(target, undefined, { timeout: 4500 });
  } catch (err) {
    if (certificateProblem(err)) evidence.push('Security certificate could not be verified');
    else if (connectionProblem(err) || err.code === 'ENOTFOUND') evidence.push('Site did not respond to the check');
    else return null;
    return {
      domain,
      bucket: 'broken_site',
      opportunityScore: Math.min(98, 72 + boost),
      recommendedOffer: 'Website & Business Launch',
      evidence,
    };
  }
  const status = page.status;
  const finalHttps = page.finalUrl.startsWith('https://');
  // Bot protection and rate limits say nothing about the health of the site.
  if ([401, 403, 429, 503].includes(status)) return null;

  if (status >= 400 || !finalHttps) {
    if (status >= 400) evidence.push(`HTTP error status ${status}`);
    if (!finalHttps) evidence.push('No HTTPS / SSL redirect');
    return {
      domain,
      bucket: 'broken_site',
      opportunityScore: Math.min(96, 68 + boost),
      recommendedOffer: status >= 400 ? 'Website & Business Launch' : 'One-time technical support',
      evidence,
    };
  }

  const signals = pageSignals(page.text, page);
  const hasViewport = signals.viewport;
  const seoGaps = [];
  if (!hasViewport) seoGaps.push('Not mobile-friendly (missing viewport)');
  if (signals.title.length < 5) seoGaps.push('Missing page title');
  if (signals.desc.length < 20) seoGaps.push('Missing meta description');
  if (!signals.h1Count) seoGaps.push('No H1 heading in the initial page');
  if (!signals.ld.count) seoGaps.push('No JSON-LD schema');

  const [mx, txt, dmarc] = await Promise.all([
    safeDns(() => dns.resolveMx(domain)),
    safeDns(() => dns.resolveTxt(domain)),
    safeDns(() => dns.resolveTxt(`_dmarc.${domain}`)),
  ]);
  const missingRecord = (records, check) => records !== null && check(records.map((r) => r.join(''))).status === 'fail';

  const emailGaps = [];
  if (mx && !mx.length) emailGaps.push('No MX mail route');
  if (missingRecord(txt, emailPolicy.spf)) emailGaps.push('SPF missing or invalid');
  if (missingRecord(dmarc, emailPolicy.dmarc)) emailGaps.push('DMARC missing or invalid at this domain');
  const unchecked = [mx, txt, dmarc].includes(null);

  if (!hasViewport || seoGaps.length >= 3) {
    evidence.push(...seoGaps.slice(0, 3), ...emailGaps.slice(0, 1));
    return {
      domain,
      bucket: 'weak_seo',
      opportunityScore: Math.min(92, 55 + seoGaps.length * 5 + boost),
      recommendedOffer: !hasViewport ? 'Website & Business Launch' : 'SEO & AI visibility',
      evidence,
    };
  }

  if (emailGaps.length >= 2) {
    evidence.push(...emailGaps);
    return {
      domain,
      bucket: 'weak_email',
      opportunityScore: Math.min(86, 48 + emailGaps.length * 6 + boost),
      recommendedOffer: 'Email & domain security',
      evidence,
    };
  }

  evidence.push(...seoGaps, ...emailGaps);
  if (unchecked) evidence.push('Some email records could not be checked');
  if (!evidence.length) evidence.push('HTTPS, mobile viewport, SEO basics & email records detected');
  return {
    domain,
    bucket: 'healthy',
    opportunityScore: Math.max(10, 20 + seoGaps.length * 5 + emailGaps.length * 5),
    recommendedOffer: 'SEO & AI visibility',
    evidence,
  };
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return json(200, '');
  if (!verifyAdminKey(event)) return json(401, { error: 'Unauthorised' });

  const log = createLogger('prospects', event);

  try {
    const sql = getDb('DATABASE_URL');

    if (event.httpMethod === 'GET') {
      const q = event.queryStringParameters || {};
      const country = String(q.country || '').trim();
      const city = String(q.city || '').trim();
      const category = String(q.category || '').trim();
      const bucket = String(q.bucket || '').trim();
      const status = String(q.status || '').trim();
      const minReviews = Math.max(0, parseInt(q.minReviews, 10) || 0);
      const search = '%' + String(q.search || '').trim().slice(0, 80) + '%';
      const offset = Math.min(100000, Math.max(0, parseInt(q.offset, 10) || 0));

      const rows = await sql`
        SELECT *
        FROM lead_prospects
        WHERE (${country} = '' OR LOWER(country) = LOWER(${country}))
          AND (${city} = '' OR LOWER(city) = LOWER(${city}))
          AND (${category} = '' OR LOWER(category) = LOWER(${category}))
          AND (${bucket} = '' OR bucket = ${bucket})
          AND (${status} = '' OR status = ${status})
          AND gbp_reviews >= ${minReviews}
          AND (${search} = '%%' OR concat_ws(' ', business_name, domain, phone, city, country, category, address) ILIKE ${search})
        ORDER BY opportunity_score DESC, gbp_reviews DESC, created_at DESC
        LIMIT 51 OFFSET ${offset}
      `;

      const [facetsRow] = await sql`
        SELECT
          ARRAY(SELECT DISTINCT country FROM lead_prospects WHERE country <> '' ORDER BY country) AS countries,
          ARRAY(SELECT DISTINCT city FROM lead_prospects WHERE city <> '' ORDER BY city) AS cities,
          ARRAY(SELECT DISTINCT category FROM lead_prospects WHERE category <> '' ORDER BY category) AS categories
      `;

      const countRows = await sql`
        SELECT bucket, COUNT(*)::int AS cnt
        FROM lead_prospects
        GROUP BY bucket
      `;
      const counts = {};
      for (const c of countRows) counts[c.bucket] = c.cnt;

      return json(200, {
        success: true,
        items: rows.slice(0, 50),
        more: rows.length > 50,
        facets: facetsRow || { countries: [], cities: [], categories: [] },
        counts,
      });
    }

    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body || '{}');
      const action = String(body.action || '').trim();

      if (action === 'discover') {
        const apiKey = process.env.GOOGLE_PLACES_API_KEY;
        if (!apiKey) {
          return json(503, { error: 'GOOGLE_PLACES_API_KEY is not configured in Netlify environment variables.' });
        }

        const category = String(body.category || '').trim().slice(0, 80);
        const city = String(body.city || '').trim().slice(0, 80);
        const country = String(body.country || '').trim().slice(0, 80);
        const minReviews = Math.max(0, parseInt(body.minReviews, 10) || 0);
        const limit = Math.min(20, Math.max(1, parseInt(body.limit, 10) || 15));

        if (!category || !city || !country) {
          return json(400, { error: 'Business category, city, and country are required.' });
        }

        const textQuery = `${category} in ${city}, ${country}`;
        const placesRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask': [
              'places.id',
              'places.displayName',
              'places.formattedAddress',
              'places.nationalPhoneNumber',
              'places.internationalPhoneNumber',
              'places.websiteUri',
              'places.googleMapsUri',
              'places.rating',
              'places.userRatingCount',
            ].join(','),
          },
          body: JSON.stringify({ textQuery, maxResultCount: limit }),
        });

        const placesData = await placesRes.json();
        if (!placesRes.ok) {
          log.warn('Google Places API error', { status: placesRes.status, error: placesData?.error?.message });
          return json(502, { error: placesData?.error?.message || 'Google Places search failed.' });
        }

        const rawPlaces = Array.isArray(placesData.places) ? placesData.places : [];
        const filtered = rawPlaces.filter((p) => (Number(p.userRatingCount) || 0) >= minReviews);

        const qualified = await mapPool(filtered, 5, async (p) => {
          const name = String(p.displayName?.text || 'Unknown Business').trim().slice(0, 160);
          const websiteUrl = String(p.websiteUri || '').trim();
          const rating = p.rating != null ? Number(p.rating) : null;
          const reviews = Number(p.userRatingCount) || 0;
          const phone = String(p.internationalPhoneNumber || p.nationalPhoneNumber || '').trim();
          const address = String(p.formattedAddress || '').trim();
          const mapsUrl = String(p.googleMapsUri || '').trim();
          const qResult = await qualifyWebsite(websiteUrl, rating, reviews);
          if (!qResult) return null;

          await sql`
            INSERT INTO lead_prospects (
              place_id, business_name, category, city, country, address, phone,
              google_maps_url, website_url, domain, gbp_rating, gbp_reviews,
              bucket, opportunity_score, recommended_offer, evidence_json
            ) VALUES (
              ${p.id}, ${name}, ${category}, ${city}, ${country}, ${address}, ${phone},
              ${mapsUrl}, ${websiteUrl}, ${qResult.domain}, ${rating}, ${reviews},
              ${qResult.bucket}, ${qResult.opportunityScore}, ${qResult.recommendedOffer},
              ${JSON.stringify(qResult.evidence)}::jsonb
            )
            ON CONFLICT (place_id) DO UPDATE SET
              business_name = EXCLUDED.business_name,
              address = EXCLUDED.address,
              phone = CASE WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone ELSE lead_prospects.phone END,
              website_url = EXCLUDED.website_url,
              domain = EXCLUDED.domain,
              gbp_rating = EXCLUDED.gbp_rating,
              gbp_reviews = EXCLUDED.gbp_reviews,
              bucket = EXCLUDED.bucket,
              opportunity_score = EXCLUDED.opportunity_score,
              recommended_offer = EXCLUDED.recommended_offer,
              evidence_json = EXCLUDED.evidence_json,
              updated_at = NOW()
          `;
          return { placeId: p.id, name, bucket: qResult.bucket, score: qResult.opportunityScore };
        });

        const summary = qualified.filter(Boolean);
        const skipped = qualified.length - summary.length;
        log.info('Google Places discovery completed', { textQuery, found: rawPlaces.length, saved: summary.length, skipped });
        return json(200, {
          success: true,
          found: rawPlaces.length,
          saved: summary.length,
          skipped,
          summary,
        });
      }

      if (action === 'status') {
        const id = parseInt(body.id, 10);
        const status = String(body.status || '').trim();
        const notes = String(body.notes || '').trim().slice(0, 1000);
        if (!id || !['new', 'reviewed', 'contacted', 'ignored'].includes(status)) {
          return json(400, { error: 'Valid prospect ID and status are required.' });
        }
        await sql`
          UPDATE lead_prospects
          SET status = ${status}, notes = ${notes}, updated_at = NOW()
          WHERE id = ${id}
        `;
        return json(200, { success: true });
      }

      if (action === 'promote') {
        const id = parseInt(body.id, 10);
        if (!id) return json(400, { error: 'Prospect ID is required.' });
        const [p] = await sql`SELECT * FROM lead_prospects WHERE id = ${id} LIMIT 1`;
        if (!p) return json(404, { error: 'Prospect not found.' });
        if (p.engagement_id) return json(200, { success: true, engagementId: p.engagement_id });

        const rawEmail = String(body.email || '').trim().toLowerCase();
        if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
          return json(400, { error: 'Enter a valid email address or leave it blank.' });
        }
        // Never guess an address: whoever signs in with it would own this engagement. .invalid cannot receive mail.
        const email = rawEmail || `prospect-${p.id}@pending.satyadigi.invalid`;
        const evidenceList = Array.isArray(p.evidence_json) ? p.evidence_json : [];
        const brief = `${p.category} in ${p.city}, ${p.country} · ${p.gbp_rating || '—'}★ (${p.gbp_reviews} reviews). Findings: ${evidenceList.join('; ')}`;

        const [eng] = await sql`
          INSERT INTO engagements (source, email, name, organisation, phone, domain, service, brief)
          VALUES ('Prospects', ${email}, ${p.business_name}, ${p.business_name}, ${p.phone || null}, ${p.domain || null}, ${p.recommended_offer || 'Website & Business Launch'}, ${brief})
          RETURNING id
        `;
        await sql`
          INSERT INTO engagement_events (engagement_id, stage, actor, detail, internal)
          VALUES (${eng.id}, 'Lead', 'Google Places Pipeline', ${brief}, true)
        `;
        await sql`
          UPDATE lead_prospects
          SET status = 'promoted', engagement_id = ${eng.id}, updated_at = NOW()
          WHERE id = ${id}
        `;
        return json(200, { success: true, engagementId: eng.id });
      }

      return json(400, { error: 'Unknown action.' });
    }

    return json(405, { error: 'Method not allowed' });
  } catch (err) {
    log.error('prospects error', err);
    return json(500, { error: err.message || 'Prospects operation failed.', requestId: log.requestId });
  }
};

exports.qualifyWebsite = qualifyWebsite;
