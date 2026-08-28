# Supabase Edge Functions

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
