# Cloudflare Pages deployment (maxcren.com)

Production host is **Cloudflare Pages** (migrated from Netlify).

## Project layout for Pages

| Path | Role |
|------|------|
| Repository root | Static publish directory (HTML, CSS, JS, audio) |
| `functions/` | Cloudflare Pages Functions |
| `functions/_middleware.js` | Auth UX guard for portal routes |
| `functions/api/delete-user.js` | Account deletion API (`POST /api/delete-user`) |
| `_redirects` | Clean URLs + block sensitive paths |
| `_headers` | Security headers + cache policy |
| `wrangler.jsonc` | Pages project name / compat flags |

Supabase Edge Functions under `supabase/functions/` are **not** deployed by Pages. Deploy those with the Supabase CLI.

## Build settings (Cloudflare dashboard)

- **Build command:** `npm install && npm run build`
- **Build output directory:** `/` (repository root)
- **Root directory:** `/` (repo root)
- **Node version:** 18+ (or current LTS)

`npm run build` runs `scripts/build-articles.js` to regenerate article HTML from `content/`.

## Environment variables (Pages)

Set these in **Cloudflare Pages → Settings → Environment variables** (Production + Preview as needed):

### Required for account deletion API

| Variable | Purpose |
|----------|---------|
| `SUPABASE_URL` | e.g. `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` | Public anon key (password re-auth) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role (admin delete only; never expose client-side) |

### Client runtime (static)

Browser config remains in `env.js` / host injection:

- `SUPABASE_URL` / `SUPABASE_ANON_KEY` (or via `env.js`)
- `STRIPE_PUBLISHABLE_KEY`
- `AUTH_REDIRECT_URL` → `https://maxcren.com/auth`

Private Stripe/Resend secrets stay in **Supabase Edge Function secrets**, not Pages (unless you add more Pages Functions that need them).

## Auth guard behavior

Middleware protects:

- `/admin`, `/dashboard`, `/account-settings`, `/payment` (with or without `.html`)

If `sb-access-token` cookie is missing or JWT is expired → **302** to `/auth?next=…`.

Client-side `requireAuth()` remains the authoritative session check for data access.

## Local preview

```bash
# Static only (no Functions)
node server.js

# Pages + Functions (requires Wrangler)
npx wrangler pages dev . --compatibility-date=2026-05-16
```

For delete-user locally, pass secrets:

```bash
npx wrangler pages dev . --binding SUPABASE_URL=... --binding SUPABASE_ANON_KEY=... --binding SUPABASE_SERVICE_ROLE_KEY=...
```

Or use a `.dev.vars` file (never commit).

## Retired Netlify pieces

`netlify.toml` and `netlify/` have been removed. Cloudflare Pages uses `_redirects`, `_headers`, and `functions/`. The `/netlify/*` rule still returns 404 so that old path cannot be served.

Do not re-enable Netlify for this domain.

## Custom domains (SEO-critical)

**Canonical host is apex only:** `https://maxcren.com` (no `www`).

| Check | Expected |
|-------|----------|
| `https://maxcren.com/…` | **200** (or single 301 to the clean URL, then 200) |
| `https://www.maxcren.com/…` | **301 →** `https://maxcren.com/…` (never 522 / timeout) |

If `www` returns **522** (connection timed out), Google can report **Redirect error** / failed fetches for any URL it tries under `www`, and indexing of public pages stalls even when apex works.

### Fix www in the Cloudflare dashboard

1. **Pages** → project `maxcrenmusicservices` → **Custom domains**
2. Add **`www.maxcren.com`** (same project as apex). DNS should be proxied (orange cloud).
3. Prefer one of:
   - Pages domain setting: redirect `www` → `maxcren.com`, **or**
   - Zone **Redirect Rule**: `Hostname equals www.maxcren.com` → `https://maxcren.com${uri}` (301)
4. Confirm: `curl -sI https://www.maxcren.com/articles/` shows `301` with `Location: https://maxcren.com/articles/` (or similar), then `200` on apex.

Repo middleware also 301s `www` → apex **after** `www` is attached to the Pages project (Functions never run if the host is not mapped).

### Sitemap / GSC hygiene

- Sitemap lists **final** URLs only (e.g. `/faq` not `/FAQ`, `/articles/` not `/articles`).
- After deploy: GSC → **Sitemaps** → resubmit `https://maxcren.com/sitemap.xml`
- Use **URL Inspection** on `https://maxcren.com/articles/` and `https://maxcren.com/terms-of-service` → **Request indexing** once live fetch is 200.

## Checklist after deploy

1. Custom domain `maxcren.com` on the Pages projec
2. Custom domain `www.maxcren.com` attached **and** 301 to apex (see above)
3. HTTPS / HSTS active
4. Visit `/dashboard` logged out → redirect to `/auth`
5. `POST /api/delete-user` with valid session works from account settings
6. `/supabase/*` and `/netlify/*` return 404
7. Marketing pages and clean URLs (`/about`, `/faq`, `/articles/`, `/terms-of-service`) resolve with **200**
