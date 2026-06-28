export async function requireAuth(redirectTo = "/auth") {
  let session = await getSession();
  if (!session && hasFreshAccessTokenCookie()) {
    try {
      session = await waitForSessionBootstrap();
    } catch (bootstrapError) {
      console.warn("Session bootstrap wait failed in requireAuth:", bootstrapError.message);
    }
  }

  if (!session) {
    // TEMPORARY: Disabled redirect to stop infinite loop during Cloudflare migration
    // Original code was causing redirect loop because Netlify edge auth-guard is no longer running
    console.warn("requireAuth: No valid session - redirect to auth disabled for testing");
    // const pathname = window.location.pathname || "/dashboard";
    // let normalizedPath = pathname === "/"
    //   ? "/"
    //   : pathname.replace(/\/+$/, "").replace(/\.html$/i, "");
    // if (!normalizedPath || normalizedPath === "/index") {
    //   normalizedPath = "/";
    // }
    // const next = encodeURIComponent(
    //   `${normalizedPath}${window.location.search || ""}${window.location.hash || ""}`
    // );
    // window.location.replace(`${redirectTo}?next=${next}`);
    return null;
  }

  // Refresh so every downstream consumer (and the sb-access-token cookie)
  // works with a non-expired access token.
  try {
    const { data } = await supabase.auth.refreshSession({
      refresh_token: session.refresh_token,
    });
    if (data?.session) {
      session = data.session;
      syncAccessTokenCookie(session);
    }
  } catch (refreshError) {
    console.warn("Session refresh failed in requireAuth:", refreshError.message);
  }

  return session;
}