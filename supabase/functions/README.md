# Supabase Edge Functions

## notify-new-submission
Purpose: Triggered when a new service request is submitted. Sends email notifications to admin using Resend API.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- RESEND_API_KEY (get from https://resend.com)
- ADMIN_EMAIL (your email address)
- FROM_EMAIL (optional, defaults to noreply@maxcren.com)

Deploy:
1. supabase functions deploy notify-new-submission
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... RESEND_API_KEY=... ADMIN_EMAIL=caedcros@gmail.com

## notify-service-update
Purpose: Triggered when an admin changes a service request status. It records notification events and optionally calls an external webhook for email delivery.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- NOTIFY_WEBHOOK_URL (optional now, recommended later)

Deploy:
1. supabase functions deploy notify-service-update
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... NOTIFY_WEBHOOK_URL=...

## create-subscription-intent
Purpose: Creates a pending subscription record for authenticated users. This is the endpoint scaffold for Stripe or other providers.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY

Deploy:
1. supabase functions deploy create-subscription-intent
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...