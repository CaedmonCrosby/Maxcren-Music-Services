# Supabase Edge Functions

## notify-new-submission
Purpose: Triggered when a new service request is submitted. Sends email notifications to admin using Resend API.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY (get from https://resend.com)
- ADMIN_EMAIL (your email address)
- FROM_EMAIL (recommended: Maxcren Music Services <noreply@maxcren.com>)

Deploy:
1. supabase functions deploy notify-new-submission
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... ADMIN_EMAIL=you@example.com FROM_EMAIL='Maxcren Music Services <noreply@maxcren.com>'

## notify-service-update
Purpose: Triggered when an admin changes a service request status. It records notification events and optionally calls an external webhook for email delivery.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY
- FROM_EMAIL (recommended: Maxcren Music Services <noreply@maxcren.com>)
- NOTIFY_WEBHOOK_URL (optional alternative delivery path)

Deploy:
1. supabase functions deploy notify-service-update
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... FROM_EMAIL='Maxcren Music Services <noreply@maxcren.com>'

## create-subscription-intent
Purpose: Creates a pending subscription record for authenticated users. This is the endpoint scaffold for Stripe or other providers.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY

Deploy:
1. supabase functions deploy create-subscription-intent
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...

## create-copyright-checkout
Purpose: Creates a Stripe Checkout session for an authenticated copyright request draft that is waiting for payment.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY
- SITE_URL

Deploy:
1. supabase functions deploy create-copyright-checkout
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=... SITE_URL=https://your-site.example

## submit-copyright
Purpose: Verifies a successful Stripe Checkout session, finalizes a pending copyright draft, and triggers the admin notification.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy submit-copyright
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...

## create-mixing-checkout
Purpose: Creates a Stripe Checkout session for a fixed-price mixing/mastering request draft that is waiting for payment.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY
- SITE_URL

Deploy:
1. supabase functions deploy create-mixing-checkout
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=... SITE_URL=https://your-site.example

## submit-mixing
Purpose: Verifies a successful Stripe Checkout session, finalizes a pending paid mixing/mastering draft, and triggers the admin notification.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- STRIPE_SECRET_KEY

Deploy:
1. supabase functions deploy submit-mixing
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... STRIPE_SECRET_KEY=...