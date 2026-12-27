async function ensurePortalSchema(sql) {
  // Provisioned runtime roles have no DDL privileges.
  if (process.env.SD_SCHEMA_MANAGED === 'yes') {
    await sql`SELECT 1 FROM dsa_portal_users LIMIT 0`;
    return;
  }
  await sql`
    CREATE TABLE IF NOT EXISTS dsa_portal_users (
      id BIGSERIAL PRIMARY KEY,
      client_id BIGINT NOT NULL REFERENCES dsa_clients(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'viewer',
      status TEXT NOT NULL DEFAULT 'invited',
      password_hash TEXT,
      invite_token_hash TEXT,
      invite_expires_at TIMESTAMPTZ,
      last_login_at TIMESTAMPTZ,
      last_login_ip TEXT,
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT dsa_portal_users_role_check CHECK (role IN ('owner', 'admin', 'viewer')),
      CONSTRAINT dsa_portal_users_status_check CHECK (status IN ('invited', 'active', 'disabled'))
    )
  `;

  await sql`CREATE INDEX IF NOT EXISTS idx_dsa_portal_users_client_id ON dsa_portal_users(client_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_dsa_portal_users_email ON dsa_portal_users(email)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_dsa_portal_users_status ON dsa_portal_users(status)`;
}

module.exports = { ensurePortalSchema };
