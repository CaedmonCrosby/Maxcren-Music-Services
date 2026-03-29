# Supabase Setup Guide

## Browser runtime config

For local development, create `env.js` in the repository root with your project values:

```javascript
window.SUPABASE_URL = "https://your-project-ref.supabase.co";
window.SUPABASE_ANON_KEY = "your-public-anon-key";
window.AUTH_REDIRECT_URL = "http://localhost:3000/auth.html";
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

## Supabase secrets

Server-side functions require private secrets that must stay out of the repo:

```bash
supabase secrets set SUPABASE_URL=https://your-project-ref.supabase.co
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
supabase secrets set RESEND_API_KEY=your-resend-api-key
supabase secrets set ADMIN_EMAIL=you@example.com
```

## Function deployment

```bash
supabase functions deploy notify-new-submission
supabase functions deploy notify-service-update
supabase functions deploy create-subscription-intent
supabase functions deploy cleanup-old-files
```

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