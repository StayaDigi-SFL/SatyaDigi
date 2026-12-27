let schemaReady = null;

async function ensureGrowUsersSchema(sql) {
  // Provisioned runtime roles have no DDL privileges.
  if (process.env.SD_SCHEMA_MANAGED === 'yes') {
    await sql`SELECT 1 FROM grow_users LIMIT 0`;
    return;
  }
  if (!schemaReady) {
    schemaReady = (async () => {
      await sql`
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
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_grow_users_email ON grow_users (LOWER(email))`;
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

async function upsertGrowUser(sql, { email, fullName = '', authProvider = null }) {
  await ensureGrowUsersSchema(sql);
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(fullName || '').trim().slice(0, 120);
  const provider = ['magic_link','google'].includes(authProvider) ? authProvider : 'portal';
  if (!authProvider) {
    const [existing]=await sql`SELECT * FROM grow_users WHERE email=${cleanEmail}`;
    if(existing)return existing;
  }
  const rows = await sql`
    INSERT INTO grow_users (email, full_name, auth_provider, last_login_at)
    VALUES (${cleanEmail}, ${cleanName}, ${provider}, NOW())
    ON CONFLICT (email) DO UPDATE SET
      full_name = CASE WHEN COALESCE(grow_users.full_name, '') = '' THEN EXCLUDED.full_name ELSE grow_users.full_name END,
      auth_provider = EXCLUDED.auth_provider,
      last_login_at = NOW(),
      updated_at = NOW()
    RETURNING id, email, full_name, org_name, primary_domain, business_type,
              weekly_digest, security_alerts, auth_provider, setup_completed,
              last_login_at, created_at, updated_at, (xmax = 0) AS is_new
  `;
  const {is_new: isNew, ...user} = rows[0];
  // Welcome only someone who signed themselves in; invited clients get an invitation instead.
  if (isNew && provider !== 'portal') {
    await require('./_account').recordConsent(sql, { email: cleanEmail, purpose: 'terms',
      source: provider === 'google' ? 'google sign-in' : 'email sign-in link' });
    await require('./_emails').deliver(cleanEmail, 'welcome');
  }
  return user;
}

module.exports = { ensureGrowUsersSchema, upsertGrowUser };
