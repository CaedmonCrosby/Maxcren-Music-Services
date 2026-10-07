# Supabase Edge Functions

## notify-new-submission
Purpose: Triggered when a new service request is submitted. Sends email notifications to admin using Resend API.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY (get from https://resend.com)
- ADMIN_EMAIL (your email address)
- FROM_EMAIL (recommended: Maxcren <no-reply@maxcren.com>)

Deploy:
1. supabase functions deploy notify-new-submission
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... ADMIN_EMAIL=you@example.com FROM_EMAIL='Maxcren <no-reply@maxcren.com>'

## notify-service-update
Purpose: Triggered when an admin changes a service request status. It records notification events and optionally calls an external webhook for email delivery.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY
- FROM_EMAIL (recommended: Maxcren <no-reply@maxcren.com>)
- NOTIFY_WEBHOOK_URL (optional alternative delivery path)

Deploy:
1. supabase functions deploy notify-service-update
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... FROM_EMAIL='Maxcren <no-reply@maxcren.com>'

## send-password-reset-email
Purpose: Generates a Supabase recovery link server-side and delivers the password reset email through Resend instead of relying on Supabase Auth SMTP.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY
- FROM_EMAIL (recommended: Maxcren <no-reply@maxcren.com>)

Optional secrets:
- SITE_URL

Deploy:
1. supabase functions deploy send-password-reset-email
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... FROM_EMAIL='Maxcren <no-reply@maxcren.com>' SITE_URL=https://maxcren.com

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

## resend-webhook (newsletter opt-out sync)
Purpose: Verifies the Svix signature on every Resend webhook, then handles inbound mail (`email.received`), opens (`email.opened`), and newsletter opt-outs. When someone clicks the hosted unsubscribe link (`{{{RESEND_UNSUBSCRIBE_URL}}}`) in a newsletter broadcast, Resend sends `contact.updated` with `unsubscribed: true` and this function turns off both lists for that email (`subscribed` and `articles`, case-insensitive). Opting out of one Resend topic turns off only that list. The sync only records opt-outs; it never re-subscribes anyone.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_WEBHOOK_SECRET (signing secret `whsec_...` from the Resend webhook)

Optional secrets:
- RESEND_NEWSLETTER_TOPIC_ID, RESEND_ARTICLES_TOPIC_ID (override the default topic IDs `cbe75873-5348-47f9-9f87-9f56d819a3aa` and `05b31605-16db-4a41-8cff-163b9caf846b`)
- RESEND_API_KEY, ADMIN_EMAIL, FROM_EMAIL, SITE_URL (inbound mail features)

Deploy:
1. Run supabase/add_newsletter_unsubscribe_sync.sql in the SQL editor, after supabase/add_article_subscriptions.sql (adds `unsubscribed_at` and `unsubscribe_source`; the function still works without it).
2. supabase functions deploy resend-webhook --no-verify-jwt
3. In Resend → Webhooks, on the endpoint `https://dqrrtrndszmeyggxvxfj.supabase.co/functions/v1/resend-webhook`, add the events `contact.updated` and `contact.topics.updated`.
4. supabase secrets set RESEND_WEBHOOK_SECRET=whsec_...

Every newsletter broadcast must include, in its footer, the unsubscribe link and the mailing address shown on the site (`MAILING_ADDRESS` in js/site-chrome.js):

```html
<p>Maxcren Music Services · [MY MAILING ADDRESS]</p>
<p><a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe</a></p>
```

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
