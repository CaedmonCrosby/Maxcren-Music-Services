// deno-lint-ignore-file no-explicit-any

/**
 * Auth guard for /admin.html and /dashboard.html.
 *
 * The browser JS in supabase-client.js writes a "sb-access-token" cookie
 * whenever a Supabase session is active. This edge function runs BEFORE the
 * page is served and redirects unauthenticated visitors to the login page.
 *
 * It validates the token by checking the JWT expiry field (no extra packages
 * or env vars required). Supabase RLS still enforces all data access, so even
 * if someone somehow bypassed this guard they would see an empty page.
 */

function getCookie(cookieHeader: string, name: string): string | null {
  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${name}=([^;]*)`)
  );
  return match ? decodeURIComponent(match[1]) : null;
}

function isTokenValid(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;

    // Decode the JWT payload (base64url → JSON, with correct padding)
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
    const payload = JSON.parse(atob(padded));

    // Check the expiry claim
    return typeof payload.exp === "number" &&
      payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export default async function handler(
  request: Request,
  context: any
): Promise<Response> {
  const url = new URL(request.url);
  const cookies = request.headers.get("cookie") ?? "";
  const token = getCookie(cookies, "sb-access-token");

  if (!token || !isTokenValid(token)) {
    // Preserve the page name so auth.html can redirect back after login
    const page = url.pathname.replace(/^\//, "") || "dashboard.html";
    const redirectUrl =
      `${url.origin}/auth.html?next=${encodeURIComponent(page)}`;
    return Response.redirect(redirectUrl, 302);
  }

  // Valid session — serve the page normally
  return context.next();
}

// Apply this guard to both protected pages (with and without .html for Netlify Pretty URLs)
export const config = { path: ["/admin.html", "/dashboard.html", "/admin", "/dashboard"] };
