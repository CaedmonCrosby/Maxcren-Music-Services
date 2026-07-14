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

| Path | Status |
|------|--------|
| `netlify.toml` | Retired stub only |
| `netlify/edge-functions/` | Superseded by `functions/` |

Do not re-enable Netlify for this domain.

## Checklist after deploy

1. Custom domain `maxcren.com` on the Pages project  
2. HTTPS / HSTS active  
3. Visit `/dashboard` logged out → redirect to `/auth`  
4. `POST /api/delete-user` with valid session works from account settings  
5. `/supabase/*` and `/netlify/*` return 404  
6. Marketing pages and clean URLs (`/about`, `/FAQ`) resolve  
