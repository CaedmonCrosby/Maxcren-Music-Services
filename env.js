// env.js - runtime defaults for local development.
// In production, these can be overridden by host-injected globals.

window.SUPABASE_URL = window.SUPABASE_URL || "https://dqrrtrndszmeyggxvxfj.supabase.co";
window.SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U";
window.STRIPE_PUBLISHABLE_KEY = window.STRIPE_PUBLISHABLE_KEY || "";
window.AUTH_REDIRECT_URL = window.AUTH_REDIRECT_URL || `${window.location.origin}/auth`;