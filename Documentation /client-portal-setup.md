# Client Portal Setup

## Netlify Environment Variables

Set these in Netlify for the DSA site:

- `DSA_DATABASE_URL`
  Neon/Postgres connection string for the DSA database.
- `ADMIN_PASSWORD`
  Shared admin password already used by `admin/dsa.html`.
- `CLIENT_PORTAL_JWT_SECRET`
  Long random secret used to sign client portal sessions.
- `CLIENT_PORTAL_URL`
  Public invite URL base, for example `https://satyadigi.com/client.html`.

## Database

Run:

- [`database/dsa-client-portal.sql`](/Users/princesharma/Documents/Codex/satyadigi/database/dsa-client-portal.sql)

The Netlify functions also call `ensurePortalSchema()` on startup, so missing portal-user tables will be created automatically if the connected database user has DDL permissions.

## Operational Flow

1. SatyaDigi creates a DSA client in `admin/dsa.html`.
2. SatyaDigi opens `Portal Users` for that client.
3. SatyaDigi creates the first portal user, usually with the `owner` role.
4. The admin portal returns an invite link.
5. The client opens the invite link, sets a password, and activates access.
6. Once signed in, that user can only access data for their own `client_id`.
7. Client `owner` or `admin` users can invite additional `admin` or `viewer` users from the client portal team view.

## Role Model

- `owner`
  Highest client-side role. Intended for the primary organisation owner.
- `admin`
  Can manage non-owner team members for the same client.
- `viewer`
  Read-only portal access.

## Functions Added

- `netlify/functions/client-auth.js`
  Login and invite activation.
- `netlify/functions/client-portal.js`
  Client-scoped data access and team management.
- `netlify/functions/dsa-portal.js`
  Admin-side portal-user management.
