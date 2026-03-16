# Supabase Edge Functions

## notify-new-submission
Purpose: Triggered when a new service request is submitted. It records notification events and calls an external webhook for admin email notifications.

Required secrets:
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- NOTIFY_WEBHOOK_URL (required for email delivery)
- ADMIN_EMAIL (required for admin notifications)

Deploy:
1. supabase functions deploy notify-new-submission
2. supabase secrets set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... NOTIFY_WEBHOOK_URL=... ADMIN_EMAIL=caedcros@gmail.com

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