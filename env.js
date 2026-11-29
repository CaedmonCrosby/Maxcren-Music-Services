// env.js - public client-side configuration.
// These values are intentionally public: the Supabase anon key and Stripe publishable
// key are designed to be exposed to the browser. They are not secrets.
// For production deployments, override these by injecting window.SUPABASE_URL,
// window.SUPABASE_ANON_KEY, and window.STRIPE_PUBLISHABLE_KEY before this script runs
// (e.g. Cloudflare Pages build substitution or a small inject script).

window.SUPABASE_URL = window.SUPABASE_URL || "https://dqrrtrndszmeyggxvxfj.supabase.co";
window.SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U";
window.STRIPE_PUBLISHABLE_KEY = window.STRIPE_PUBLISHABLE_KEY || window.__STRIPE_PUBLISHABLE_KEY__ || "pk_live_51S3PXGGijzsj5kvbJgDR8k9J3dB0YJv6az5ByJY2z1gRHE5Pcv2T1L90L6I62W15hFYO3xZvfPf0cuwAKN0ahM8S00OR7h76Zl";
window.AUTH_REDIRECT_URL = window.AUTH_REDIRECT_URL || `${window.location.origin}/auth`;
// Public Cloudflare Turnstile site key for the order-confirmed note form.
// Not a secret. Leave empty until the widget is configured.
window.TURNSTILE_SITE_KEY = window.TURNSTILE_SITE_KEY || "";
