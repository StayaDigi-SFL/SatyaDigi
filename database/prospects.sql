-- Separate storage. Never import legacy Places rows.
-- SatyaDigi Grow Lead Discovery & Qualification Pipeline
CREATE TABLE IF NOT EXISTS direct_prospects (
  id SERIAL PRIMARY KEY,
  origin TEXT NOT NULL CHECK(origin IN ('enquiry','referral')),
  business_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  bucket TEXT NOT NULL CHECK (bucket IN ('unassessed','review','weak_seo','weak_email','clear')),
  recommended_offer TEXT NOT NULL DEFAULT '',
  evidence_json JSONB NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','contacted','promoted','ignored')),
  engagement_id BIGINT REFERENCES engagements(id),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_direct_prospects_geo ON direct_prospects (country, city, category);
CREATE INDEX IF NOT EXISTS idx_direct_prospects_bucket ON direct_prospects (bucket, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_direct_prospects_status ON direct_prospects (status, created_at DESC);
