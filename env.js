// env.js - runtime defaults for local development.
// In production, these can be overridden by host-injected globals.

window.SUPABASE_URL = window.SUPABASE_URL || "https://your-project-url.supabase.co";
window.SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || "your-anon-public-key";
window.AUTH_REDIRECT_URL = window.AUTH_REDIRECT_URL || "https://maxcren.com/auth.html";