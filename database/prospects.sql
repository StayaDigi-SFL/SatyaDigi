-- SatyaDigi Grow Lead Discovery & Qualification Pipeline
CREATE TABLE IF NOT EXISTS lead_prospects (
  id SERIAL PRIMARY KEY,
  place_id TEXT UNIQUE,
  business_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  google_maps_url TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  gbp_rating NUMERIC(3,2),
  gbp_reviews INT NOT NULL DEFAULT 0,
  bucket TEXT NOT NULL CHECK (bucket IN ('no_website','broken_site','weak_seo','weak_email','healthy')),
  opportunity_score INT NOT NULL DEFAULT 0,
  recommended_offer TEXT NOT NULL DEFAULT '',
  evidence_json JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','contacted','promoted','ignored')),
  engagement_id BIGINT REFERENCES engagements(id),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_prospects_geo ON lead_prospects (country, city, category);
CREATE INDEX IF NOT EXISTS idx_lead_prospects_bucket ON lead_prospects (bucket, opportunity_score DESC);
CREATE INDEX IF NOT EXISTS idx_lead_prospects_status ON lead_prospects (status, created_at DESC);
