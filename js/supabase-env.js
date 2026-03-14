(function bootstrapSupabaseEnv() {
  // For static hosting, expose env vars as globals before this file runs.
  // Example:
  // window.__SUPABASE_URL__ = "https://your-project.supabase.co";
  // window.__SUPABASE_ANON_KEY__ = "your-anon-key";
  const runtimeUrl = window.__SUPABASE_URL__ || window.SUPABASE_URL;
  const runtimeAnonKey = window.__SUPABASE_ANON_KEY__ || window.SUPABASE_ANON_KEY;
  const runtimeAuthRedirectUrl = window.__AUTH_REDIRECT_URL__ || window.AUTH_REDIRECT_URL;

  const fallbackUrl = "https://dqrrtrndszmeyggxvxfj.supabase.co";
  const fallbackAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U";

  window.__SUPABASE_CONFIG__ = {
    url: runtimeUrl || fallbackUrl,
    anonKey: runtimeAnonKey || fallbackAnonKey,
  };

  if (runtimeAuthRedirectUrl) {
    window.__AUTH_REDIRECT_URL__ = runtimeAuthRedirectUrl;
  }
})();
