-- ============================================================
-- SatyaDigi Grow — Phase 3: Client Portal Scans & Internal Leads
-- ============================================================

ALTER TABLE grow_scans
  ADD COLUMN IF NOT EXISTS lead_status TEXT NOT NULL DEFAULT 'New',
  ADD COLUMN IF NOT EXISTS follow_up_owner TEXT,
  ADD COLUMN IF NOT EXISTS lead_notes TEXT,
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_grow_scans_unlocked_by ON grow_scans(LOWER(unlocked_by), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_grow_scans_lead_status ON grow_scans(lead_status, created_at DESC);
