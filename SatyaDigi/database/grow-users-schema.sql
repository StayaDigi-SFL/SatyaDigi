-- SatyaDigi Grow User Accounts & Workspace Setup
CREATE TABLE IF NOT EXISTS grow_users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT DEFAULT '',
  org_name TEXT DEFAULT '',
  primary_domain TEXT DEFAULT '',
  business_type TEXT DEFAULT '',
  weekly_digest BOOLEAN NOT NULL DEFAULT FALSE,
  security_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  auth_provider TEXT NOT NULL DEFAULT 'google',
  setup_completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grow_users_email ON grow_users (LOWER(email));
