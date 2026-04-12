# Supabase Setup Guide

## Browser runtime config

For local development, create `env.js` in the repository root with your project values:

```javascript
window.SUPABASE_URL = "https://your-project-ref.supabase.co";
window.SUPABASE_ANON_KEY = "your-public-anon-key";
window.AUTH_REDIRECT_URL = "http://localhost:3000/auth";
window.STRIPE_PUBLISHABLE_KEY = "pk_test_your_publishable_key";
```

Load it before `js/supabase-env.js` on pages that need Supabase:

```html
<script src="env.js"></script>
<script src="js/supabase-env.js"></script>
```

For production, inject these values through your hosting platform:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `AUTH_REDIRECT_URL`
- `STRIPE_PUBLISHABLE_KEY`

## Auth email delivery

Forgot-password, signup confirmation, magic-link, and other Supabase Auth emails are not sent by the Edge Functions in `supabase/functions/`. They are sent by Supabase Auth itself.

If you want recovery emails to arrive from `noreply@maxcren.com` in production, configure Supabase Dashboard -> Authentication -> SMTP Settings:

- Enable custom SMTP.
- Set the sender address to `noreply@maxcren.com` or another dedicated auth mailbox.
- Use SMTP credentials from your email provider such as Resend, SES, Postmark, or SendGrid.
- Verify SPF, DKIM, and DMARC for the sending domain.
- Keep auth email content separate from marketing email content.

Important: without custom SMTP, Supabase's default mailer is only for limited testing and will not reliably deliver password reset emails to general customer addresses.

If you want the site to send reset emails through the repo-controlled Resend path instead, deploy the dedicated function and secrets:

```bash
supabase functions deploy send-password-reset-email
supabase secrets set SUPABASE_URL=https://your-project-ref.supabase.co
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
supabase secrets set RESEND_API_KEY=your-resend-api-key
supabase secrets set FROM_EMAIL='Maxcren Music Services <noreply@maxcren.com>'
supabase secrets set SITE_URL=https://maxcren.com
```

Also confirm Supabase Dashboard -> Authentication -> URL Configuration includes:

- Site URL: `https://maxcren.com`
- Redirect URL: `https://maxcren.com/auth`
- Any preview/local URLs you use for testing

## Supabase secrets

Server-side functions require private secrets that must stay out of the repo:

```bash
supabase secrets set SUPABASE_URL=https://your-project-ref.supabase.co
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
supabase secrets set RESEND_API_KEY=your-resend-api-key
supabase secrets set ADMIN_EMAIL=you@example.com
supabase secrets set FROM_EMAIL='Maxcren Music Services <noreply@maxcren.com>'
supabase secrets set STRIPE_SECRET_KEY=sk_test_or_sk_live_your_secret_key
supabase secrets set SITE_URL=https://maxcren.com
```

## Function deployment

```bash
supabase functions deploy notify-new-submission
supabase functions deploy notify-service-update
supabase functions deploy send-password-reset-email
supabase functions deploy create-subscription-intent
supabase functions deploy get-subscription-status
supabase functions deploy create-billing-portal-session
supabase functions deploy create-copyright-checkout
supabase functions deploy submit-copyright
supabase functions deploy create-mixing-checkout
supabase functions deploy submit-mixing
supabase functions deploy cleanup-old-files
```

For account email preferences specifically, `notify-new-submission` handles the submission receipt and `notify-service-update` handles later status/progress emails. After changing `FROM_EMAIL` or `RESEND_API_KEY`, redeploy both so delivery uses `noreply@maxcren.com`.

## Database setup

Apply the SQL files in `supabase/` using the Supabase SQL editor or your migration workflow.

## Example notification payload

```json
{
  "type": "new_submission",
  "admin_email": "you@example.com",
  "user_id": "uuid",
  "user_email": "client@example.com",
  "user_name": "Client Name",
  "request_id": 123,
  "title": "Mixing Request",
  "category": "mixing",
  "description": "Please mix my track",
  "attachment_paths": ["path/to/file"]
}
```

## Admin access

Admin access is controlled by `public.app_roles`. To promote a user:

```sql
update public.app_roles
set role = 'admin'
where user_id = 'user-uuid';
```