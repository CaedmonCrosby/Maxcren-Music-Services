# Supabase Setup Guide

## Environment Variables Setup

You need to set these environment variables for the application to work:

### For Local Development
Create a file called `env.js` in the root directory with:

```javascript
// env.js - Local environment configuration
window.SUPABASE_URL = "https://dqrrtrndszmeyggxvxfj.supabase.co";
window.SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U";
window.AUTH_REDIRECT_URL = "http://localhost:8000/auth.html";
```

Then load it in your HTML files before supabase-env.js:
```html
<script src="env.js"></script>
<script src="js/supabase-env.js"></script>
```

### For Production
Set these as environment variables in your hosting platform:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `AUTH_REDIRECT_URL`

## Email Notifications Setup

1. **Set Supabase Secrets:**
```bash
supabase secrets set NOTIFY_WEBHOOK_URL=https://your-email-service-webhook-url
supabase secrets set ADMIN_EMAIL=caedcros@gmail.com
```

2. **Deploy Edge Functions:**
```bash
supabase functions deploy notify-new-submission
supabase functions deploy notify-service-update
```

3. **Run Database Migration:**
```bash
supabase db push
# Or run the migration manually in Supabase SQL Editor:
# \i supabase/migrate_attachment_paths.sql
```

3. **Your email service webhook should expect:**
```json
{
  "type": "new_submission",
  "admin_email": "caedcros@gmail.com",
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

## Admin Access

Admin access is controlled by the `app_roles` table in Supabase. Only users with `role = 'admin'` can access `/admin.html`.

To make a user an admin:
```sql
UPDATE app_roles SET role = 'admin' WHERE user_id = 'user-uuid';
```</content>
<parameter name="filePath">d:\Downloads\Maxcren Music Services\Maxcren-Music-Services\SUPABASE_SETUP.md