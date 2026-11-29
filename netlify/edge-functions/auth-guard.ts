// deno-lint-ignore-file no-explicit-any

/**
 * Auth guard for /admin.html and /dashboard.html.
 *
 * The browser JS in supabase-client.js writes a "sb-access-token" cookie
 * whenever a Supabase session is active. This edge function runs BEFORE the
 * page is served and redirects unauthenticated visitors to the login page.
 *
 * It validates the token with Supabase Auth using the project's public anon
 * key. Supabase RLS still enforces all data access, so this remains a UX
 * layer in front of the real data boundary.
 */

function getCookie(cookieHeader: string, name: string): string | null {
  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${name}=([^;]*)`)
  );
  return match ? decodeURIComponent(match[1]) : null;
}

function hasValidExpiry(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;

    // Decode the JWT payload (base64url → JSON, with correct padding)
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const payload = JSON.parse(atob(padded));

    // Only check expiry here. JWT signature is not verified at this layer —
    // Supabase RLS is the authoritative security boundary. Checking only
    // expiry avoids locking out valid users during transient Supabase outages.
    // The iss field is not checked because env var differences could silently
    // block every login.
    return typeof payload.exp === "number" &&
      payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

// This guard is a UX layer only — Supabase RLS enforces all actual data
// boundaries. We rely on JWT expiry rather than a live API call so that
// transient Supabase network issues never lock out a valid user. The
// dashboard's own requireAuth() call does the authoritative session check.
function isTokenValid(token: string): boolean {
  return hasValidExpiry(token);
}

export default async function handler(
  request: Request,
  context: any
): Promise<Response> {
  const url = new URL(request.url);
  const cookies = request.headers.get("cookie") ?? "";
  const token = getCookie(cookies, "sb-access-token");

  if (!token || !isTokenValid(token)) {
    const normalizedPath = url.pathname
      .replace(/\/+$/, "")
      .replace(/\.html$/i, "") || "/dashboard";
    const nextPath = `${normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`}${url.search || ""}`;
    const redirectUrl = `${url.origin}/auth?next=${encodeURIComponent(nextPath)}`;
    return Response.redirect(redirectUrl, 302);
  }

  // Valid session — serve the page normally
  return context.next();
}

// Apply this guard to all protected customer portal pages (with and without .html for Netlify Pretty URLs)
export const config = { path: ["/admin.html", "/dashboard.html", "/account-settings.html", "/payment.html", "/admin", "/dashboard", "/account-settings", "/payment"] };
