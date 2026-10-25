# Supabase Edge Functions

## Shared code: redeploy every importer

When a file in `_shared/` changes, redeploy every function that imports it. A deploy bundles its own copy of `_shared/`, so functions you skip keep running the old code.

Find the importers (from the repo root):

```sh
rg -l '_shared/stripe-subscriptions\.ts' supabase/functions --glob '*/index.ts'
```

Swap in the changed file's name. No `_shared` file imports another `_shared` file today, so direct importers are the full list; check with `rg 'from "\./' supabase/functions/_shared` if that changes. Some functions also keep a local copy (for example `create-copyright-checkout/rate-limit.ts`), so update those as well.

## notify-new-submission
Purpose: Triggered when a new service request is submitted. Sends email notifications to admin using Resend API.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY (get from https://resend.com)
- ADMIN_EMAIL (your email address)
- FROM_EMAIL (recommended: Maxcren Music Services <no-reply@maxcren.com>)

Deploy:
1. supabase functions deploy notify-new-submission
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... ADMIN_EMAIL=you@example.com FROM_EMAIL='Maxcren Music Services <no-reply@maxcren.com>'

## notify-service-update
Purpose: Triggered when an admin changes a service request status. It records notification events and optionally calls an external webhook for email delivery.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY
- FROM_EMAIL (recommended: Maxcren Music Services <no-reply@maxcren.com>)
- NOTIFY_WEBHOOK_URL (optional alternative delivery path)

Deploy:
1. supabase functions deploy notify-service-update
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... FROM_EMAIL='Maxcren Music Services <no-reply@maxcren.com>'

## send-password-reset-email
Purpose: Generates a Supabase recovery link server-side and delivers the password reset email through Resend instead of relying on Supabase Auth SMTP.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY
- FROM_EMAIL (recommended: Maxcren Music Services <no-reply@maxcren.com>)

Optional secrets:
- SITE_URL

Deploy:
1. supabase functions deploy send-password-reset-email
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... FROM_EMAIL='Maxcren Music Services <no-reply@maxcren.com>' SITE_URL=https://maxcren.com

## submit-feedback
Purpose: Accepts public or authenticated issue and idea submissions from the site feedback buttons and one-click error reports, then stores them in public.feedback_submissions.

**Important:** This function must be deployed with `--no-verify-jwt` so that unauthenticated users (e.g. visitors on the payment page who are not yet logged in) can submit error reports. Without this flag Supabase's gateway rejects requests that have no Bearer token before the function code runs, and the browser receives a CORS-less 401 which surfaces as "NetworkError when attempting to fetch resource."

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY

Deploy:
1. Run supabase/add_feedback_submissions.sql in the SQL editor.
2. supabase functions deploy submit-feedback --no-verify-jwt
3. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...

## create-subscription-intent
Purpose: Creates a Stripe Checkout Session for authenticated subscription sign-up and returns the hosted checkout URL.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy create-subscription-intent
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## get-subscription-status
Purpose: Reads the authenticated user's current Stripe subscription and payment-method snapshot for the account settings page.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy get-subscription-status
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## create-billing-portal-session
Purpose: Creates a Stripe Billing Portal session for the authenticated user so they can manage subscription status and payment methods.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Optional secrets:
- SITE_URL
- STRIPE_BILLING_PORTAL_CONFIGURATION_ID

Deploy:
1. supabase functions deploy create-billing-portal-session
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## create-copyright-checkout
Purpose: Creates a Stripe PaymentIntent for an authenticated copyright request draft that is waiting for payment in the on-page payment form.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy create-copyright-checkout
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## submit-copyright
Purpose: Verifies a successful Stripe PaymentIntent, finalizes a pending copyright draft, and triggers the admin notification.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy submit-copyright
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## create-mixing-checkout
Purpose: Creates a Stripe PaymentIntent for a fixed-price mixing/mastering request draft that is waiting for payment in the on-page payment form.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy create-mixing-checkout
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## submit-mixing
Purpose: Verifies a successful Stripe PaymentIntent, finalizes a pending paid mixing/mastering draft, and triggers the admin notification.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy submit-mixing
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## email-subscribe
Purpose: Signups for the "New articles" and "Newsletter" email lists, with double opt-in. Used by the footer form, the "Get new articles by email" boxes, `/subscribe-confirm`, and Account settings → Communications.

- Signed-out signups (or a different / unverified address) get a pending row and one confirmation email from `Maxcren <no-reply@maxcren.com>`. Nothing is turned on until the link is used.
- Signed-in users whose verified account email matches are subscribed right away.
- Confirmed lists are mirrored to Resend: contact in the General segment, topic "New articles" (`05b31605-16db-4a41-8cff-163b9caf846b`) and/or "Newsletter" (`cbe75873-5348-47f9-9f87-9f56d819a3aa`).
- It sends no email other than the confirmation email. New-article broadcasts are not built; see `emails/new-article.html`.

Required secrets (already set for other functions):
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY

Optional secrets (the IDs above are the defaults): RESEND_ARTICLES_TOPIC_ID, RESEND_NEWSLETTER_TOPIC_ID, RESEND_GENERAL_SEGMENT_ID

Deploy:
1. Run supabase/add_article_subscriptions.sql.
2. supabase functions deploy email-subscribe --no-verify-jwt
3. Once the new signup forms are live, run supabase/retire_anonymous_newsletter_rpc.sql (revokes subscribe_newsletter_anonymous and set_newsletter_subscription).

## grok-chat
Purpose: Information-only Q&A for `/copyright` and `/mixing-mastering`. The widget posts questions here. The function adds the system prompt, enforces rate limits, and streams the answer from the xAI chat completions API. It does not take orders, bookings, or payments.

The model id lives in one constant in `supabase/functions/grok-chat/index.ts`.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- GROK_API_KEY (xAI key; set in Supabase by Caedmon. Never put it in the repo or the browser.)

Rate limits use the existing `claim_edge_rate_limit` function (`supabase/add_edge_rate_limits.sql`). Anonymous visitors are limited by a hash of their IP (10 per 10 minutes, 30 per 24 hours). Signed-in visitors are limited by user id (25 per 10 minutes, 80 per 24 hours). A 429 response includes `retry_after` seconds and a wait message.

Deploy:
1. supabase functions deploy grok-chat --no-verify-jwt
2. Caedmon sets the secret: supabase secrets set GROK_API_KEY=...
