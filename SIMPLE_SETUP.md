# Simple Setup Guide

This version keeps all example values generic. Do not paste real API keys or private secrets into the repository.

## 1. Get your Supabase project details

1. Sign in at https://supabase.com.
2. Open your project.
3. Go to Settings -> API.
4. Copy:
   - `Project URL`
   - `anon/public key`

## 2. Create local runtime config

Create `env.js` in the project root if you want local defaults during development:

```javascript
window.SUPABASE_URL = "https://your-project-ref.supabase.co";
window.SUPABASE_ANON_KEY = "your-public-anon-key";
window.AUTH_REDIRECT_URL = "http://localhost:3000/auth";
window.STRIPE_PUBLISHABLE_KEY = "pk_test_your_publishable_key";
```

Then load it before `js/supabase-env.js` on pages that use Supabase:

```html
<script src="env.js"></script>
<script src="js/supabase-env.js"></script>
```

## 3. Test auth locally

1. Start the site with `node server.js`.
2. Open `http://localhost:3000`.
3. Try sign-up, login, password reset, and dashboard access.
4. Check the browser console if something fails.

## 4. Configure server-side secrets

For email notifications and admin-only server actions, set secrets in Supabase instead of committing them to the repo.

With the Supabase CLI:

```bash
supabase secrets set RESEND_API_KEY=your-resend-api-key

### Resend inbound webhook (receiving email)

1. Deploy / ensure function `resend-webhook` is live (`verify_jwt` off).
2. In Resend → **Webhooks** → **Add webhook**:
   - **Endpoint URL:** `https://dqrrtrndszmeyggxvxfj.supabase.co/functions/v1/resend-webhook`
   - **Events:** `email.received`, `email.opened`, `contact.updated` (newsletter unsubscribe sync; add `contact.topics.updated` if newsletters use a Resend topic)
3. Copy the webhook **signing secret** (`whsec_…`) into Supabase:
   ```bash
   supabase secrets set RESEND_WEBHOOK_SECRET=whsec_your_secret
   ```
4. Domain receiving: enable inbound / MX for a **subdomain** if possible (e.g. `inbound.maxcren.com`) so root mail is not hijacked.
5. Inbound mail appears in **Admin → Inbox** (and still as a notification). Reply from Inbox as `support@maxcren.com`. Optionally also emails `ADMIN_EMAIL` if set.
supabase secrets set ADMIN_EMAIL=you@example.com
supabase secrets set FROM_EMAIL='Maxcren Music Services <no-reply@maxcren.com>'
supabase secrets set SUPABASE_URL=https://your-project-ref.supabase.co
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
supabase secrets set STRIPE_SECRET_KEY=sk_test_your_secret_key
supabase secrets set SITE_URL=https://maxcren.com
```

If you do not use the CLI, add the same values in the Supabase dashboard under Edge Functions -> Environment variables.

## 5. Deploy the functions

```bash
supabase functions deploy notify-new-submission
supabase functions deploy notify-service-update
supabase functions deploy send-password-reset-email
supabase functions deploy get-service-payment-session
supabase functions deploy cancel-service-payment-draft
supabase functions deploy cleanup-payment-drafts
supabase functions deploy create-subscription-intent
supabase functions deploy get-subscription-status
supabase functions deploy create-billing-portal-session
supabase functions deploy create-copyright-checkout
supabase functions deploy submit-copyright
supabase functions deploy create-mixing-checkout
supabase functions deploy submit-mixing
```

## 6. Run the database changes

Apply the SQL files in `supabase/` through the Supabase SQL editor or with your normal migration flow.

For the referral and redeemable-credit flow specifically, make sure you run both:

- `supabase/add_referral_migration.sql`
- `supabase/complete_referral_system_migration.sql`

Also make sure `og-image-rect.png` is present at the repository root so branded emails can load `https://maxcren.com/og-image-rect.png`.

## 7. Troubleshooting

- If you see `Missing Supabase configuration`, make sure `env.js` is loaded before `js/supabase-env.js`.
- If login works but private pages redirect, confirm the redirect URL and session cookies are working on your local host.
- If the payment form does not appear, confirm `STRIPE_PUBLISHABLE_KEY` exists in `env.js` or your host runtime config and that `js.stripe.com` is allowed by your deployed CSP.
- If forgot-password or signup emails do not arrive, configure Supabase Dashboard -> Authentication -> SMTP Settings. Those auth emails are not sent by the Resend-based Edge Functions in this repo.
- If you want forgot-password to use the repo-controlled email path instead, deploy `send-password-reset-email` and set `RESEND_API_KEY`, `FROM_EMAIL`, and `SITE_URL` in Supabase Edge Function secrets.
- If you want auth emails to come from `no-reply@maxcren.com`, verify the domain with your SMTP provider and publish SPF, DKIM, and DMARC records.
- If Supabase returns `Email address not authorized`, you are still on the default test mailer and need custom SMTP for production recipients.
- If notification emails do not send, verify `RESEND_API_KEY`, `FROM_EMAIL`, and that the sender domain for `no-reply@maxcren.com` is verified with your email provider. Then redeploy `notify-new-submission` and `notify-service-update` and check the Supabase function logs.
- If the top email image does not render, confirm `og-image-rect.png` is deployed at the site root and reachable over HTTPS at `https://maxcren.com/og-image-rect.png`.
- If the sender avatar next to `no-reply@maxcren.com` does not appear in inboxes, that is controlled by your email provider and DNS alignment, not just repo code. Verify SPF, DKIM, DMARC, and BIMI or the provider’s sender-branding setup.
- If referral credits do not show up or redeem, rerun `supabase/complete_referral_system_migration.sql`, redeploy `get-service-payment-session`, `submit-mixing`, `submit-copyright`, `cancel-service-payment-draft`, and `cleanup-payment-drafts`, then test again with a fresh pending-payment draft.
- If admin access fails, confirm the user has `role = 'admin'` in `public.app_roles`.
