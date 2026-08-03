# Maxcren Music Services

Static marketing site and customer portal for Maxcren Music Services.

**Product rule:** prefer **clarity over cleverness** in all user-facing copy and UI. See [AGENTS.md](AGENTS.md).

## Stack

- Static HTML, CSS, and vanilla JavaScript
- Supabase for auth, database, storage, and Edge Functions (API / email / Stripe)
- **Cloudflare Pages** for hosting, `_redirects` / `_headers`, and Pages Functions

## Local development

1. Create runtime config from [.env.example](.env.example) or provide the same values through your host's environment injection.
2. If you need local runtime defaults, create `env.js` in the project root and load it before `js/supabase-env.js`.
3. Start the local preview server:

   ```bash
   node server.js
   ```

   If Node is not available, you can use a static fallback such as:

   ```bash
   python -m http.server 3000
   ```

   The fallback server does not apply Cloudflare Pages redirects or Functions, so use explicit `.html` routes locally for protected or system pages such as `/dashboard.html`, `/account-settings.html`, and `/auth.html` when needed.

4. Open `http://localhost:3000`.

5. Optional — full Pages + Functions locally:

   ```bash
   npm run pages:dev
   ```

## Project layout

- `index.html`, `about.html`, `copyright.html`, `mixing-mastering.html`, `FAQ.html`, `jobs.html`, and policy pages are the public site.
- `auth.html`, `dashboard.html`, `admin.html`, and `account-settings.html` are authenticated or system pages.
- `js/` contains the browser-side logic for auth, dashboard actions, navigation state, and form handling.
- `functions/` contains Cloudflare Pages Functions (`_middleware.js` auth UX guard, `/api/delete-user`).
- `_redirects` and `_headers` configure clean URLs, security headers, and blocked paths on Pages.
- `supabase/` contains SQL setup scripts, migrations, and Supabase Edge Functions (not served by Pages).
- `netlify/` is **retired** (see `netlify/README.md`).

## Deployment

See **[CLOUDFLARE.md](CLOUDFLARE.md)** for build settings, environment variables, and post-deploy checks.

Summary:

- **Host:** Cloudflare Pages (publish = repo root)
- **Build:** `npm install && npm run build`
- **Push to `main`** triggers a Pages deployment
- **Supabase Edge Functions** deploy separately via Supabase CLI

Browser runtime config should expose `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `AUTH_REDIRECT_URL`, and `STRIPE_PUBLISHABLE_KEY`.

Server-side secrets for Supabase Edge Functions include `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `ADMIN_EMAIL`, `FROM_EMAIL=Maxcren Music Services <no-reply@maxcren.com>`, and `STRIPE_SECRET_KEY`. Pages also needs Supabase URL + anon + service role for `/api/delete-user` only.

Public anon keys can live in client-side runtime config. Private service-role keys and third-party API keys must never be committed.

## Maintenance checklist

- Keep private or system pages out of `sitemap.xml` and marked `noindex`.
- Update canonical URLs and Open Graph metadata when you add or rename public pages.
- Review `CLOUDFLARE.md`, `SUPABASE_SETUP.md`, and `supabase/functions/README.md` whenever the deployment workflow changes.
