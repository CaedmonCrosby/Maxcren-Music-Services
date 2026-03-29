(function bootstrapSupabaseEnv() {
  // For static hosting, expose env vars as globals before this file runs.
  // Example:
  // window.__SUPABASE_URL__ = "https://your-project-ref.supabase.co";
  // window.__SUPABASE_ANON_KEY__ = "your-public-anon-key";
  const runtimeUrl = window.__SUPABASE_URL__ || window.SUPABASE_URL;
  const runtimeAnonKey = window.__SUPABASE_ANON_KEY__ || window.SUPABASE_ANON_KEY;
  const runtimeAuthRedirectUrl = window.__AUTH_REDIRECT_URL__ || window.AUTH_REDIRECT_URL;

  window.__SUPABASE_CONFIG__ = {
    url: runtimeUrl || "",
    anonKey: runtimeAnonKey || "",
  };

  if (runtimeAuthRedirectUrl) {
    window.__AUTH_REDIRECT_URL__ = runtimeAuthRedirectUrl;
  }

  if (!window.__SUPABASE_CONFIG__.url || !window.__SUPABASE_CONFIG__.anonKey) {
    console.error("Missing Supabase runtime config. Populate SUPABASE_URL and SUPABASE_ANON_KEY via host env injection.");
  }
})();
