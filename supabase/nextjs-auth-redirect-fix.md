# Fix: Supabase email verification link points to localhost:3000

If your verification URL has redirect_to=http://localhost:3000 and browser says localhost refused to connect, your app/site URL config is mismatched.

## 1) App code fix
Use a real site URL fallback chain and pass it to emailRedirectTo.

```ts
// client or server-safe utility
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_VERCEL_URL?.startsWith("http")
    ? process.env.NEXT_PUBLIC_VERCEL_URL
    : process.env.NEXT_PUBLIC_VERCEL_URL
      ? `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`
      : "http://localhost:3000";

await supabase.auth.signUp({
  email,
  password,
  options: {
    emailRedirectTo: `${siteUrl}/auth/callback`,
  },
});
```

## 2) Next.js callback route
Create callback handler route and exchange auth code.

```ts
// app/auth/callback/route.ts
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    await supabase.auth.exchangeCodeForSession(code);
  }

  return NextResponse.redirect(`${origin}/dashboard`);
}
```

## 3) Supabase Dashboard config (required)
In Authentication -> URL Configuration:

- Site URL:
  - Production: https://your-domain.com
  - Local dev only when needed: http://localhost:3000

- Redirect URLs include:
  - http://localhost:3000/auth/callback
  - https://your-domain.com/auth/callback
  - https://www.your-domain.com/auth/callback (if applicable)
  - Preview domain callback URLs if using Vercel/Netlify previews

## 4) Environment variables
Set:

- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY
- NEXT_PUBLIC_SITE_URL

Example for production:

```env
NEXT_PUBLIC_SUPABASE_URL=https://dqrrtrndszmeyggxvxfj.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U
NEXT_PUBLIC_SITE_URL=https://maxcren.com
```

## 5) Why localhost refused to connect
This means the email link was generated for local dev, but no local app was running. Either:

- Run your app locally on port 3000 before clicking the email link, or
- Generate verification links with production redirect URL and set Site URL/Redirect URLs correctly.