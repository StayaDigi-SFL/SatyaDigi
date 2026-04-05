# SatyaDigi — Netlify + Neon DB Setup Guide

## File Structure
```
satyadigi/
├── index.html                        ← Main website (all 5 pages)
├── admin/
│   └── index.html                    ← Admin dashboard (password protected)
├── netlify/
│   └── functions/
│       ├── submit-query.js           ← Handles form submissions → DB + email
│       └── admin-queries.js          ← Fetches/updates queries for admin
├── netlify.toml                      ← Netlify build config
├── package.json                      ← Dependencies
└── README.md                         ← This file
```

---

## Step 1 — Set Up Neon Database

1. In Netlify dashboard → go to your site → **Integrations**
2. Find **Neon** → click **Enable**
3. Neon creates a Postgres database automatically
4. Go to **Site configuration → Environment variables**
5. You'll see `DATABASE_URL` already added — this is your Neon connection string

---

## Step 2 — Set Environment Variables in Netlify

Go to: **Netlify Dashboard → Your Site → Site Configuration → Environment Variables**

Add these variables:

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | (auto-added by Neon) | Neon connection string |
| `ADMIN_PASSWORD` | Choose a strong password | Used to log into /admin |
| `RESEND_API_KEY` | From resend.com | For email notifications |

### Setting up Resend (free email service):
1. Go to **resend.com** → create free account
2. Go to **API Keys** → Create API Key
3. Add your domain `satyadigi.com` under **Domains**
4. Verify the domain (add DNS records in Netlify DNS)
5. Copy the API key → paste into `RESEND_API_KEY` in Netlify

---

## Step 3 — Deploy to Netlify

### Option A — Drag & Drop (simplest)
1. Zip the entire `satyadigi/` folder
2. Go to Netlify → your site → **Deploys**
3. Drag the zip file onto the deploy area
4. Done — Netlify installs dependencies automatically

### Option B — GitHub (recommended for updates)
1. Push this folder to a GitHub repository
2. In Netlify → **Link to Git** → select your repo
3. Build command: (leave empty)
4. Publish directory: `.`
5. Every push to GitHub auto-deploys

---

## Step 4 — Access Admin Dashboard

Visit: `https://satyadigi.com/admin`

- Enter the `ADMIN_PASSWORD` you set in environment variables
- View all queries, filter by status, search by name/email/service
- Click any query to see full details and update status (New → In Progress → Resolved)

---

## Step 5 — Test the Setup

1. Go to `satyadigi.com` → Contact page
2. Fill in the form and submit
3. Check your Neon database — a new row should appear in the `queries` table
4. Check `info@satyadigi.com` — you should receive an email notification
5. Go to `/admin` → the query should appear in the dashboard

---

## Database Schema (auto-created on first submission)

```sql
CREATE TABLE queries (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  org         TEXT,
  email       TEXT NOT NULL,
  phone       TEXT,
  client_type TEXT NOT NULL,
  service     TEXT NOT NULL,
  urgency     TEXT,
  description TEXT NOT NULL,
  status      TEXT DEFAULT 'new',   -- new | in_progress | resolved
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
```

---

## Support
For any setup issues: info@satyadigi.com
