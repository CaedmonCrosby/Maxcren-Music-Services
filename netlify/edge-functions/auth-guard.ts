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

const SUPABASE_URL = (
  // @ts-ignore - Deno is available in Netlify Edge Functions
  Deno.env.get("SUPABASE_URL") || "https://dqrrtrndszmeyggxvxfj.supabase.co"
).replace(/\/$/, "");

const SUPABASE_ANON_KEY =
  // @ts-ignore - Deno is available in Netlify Edge Functions
  Deno.env.get("SUPABASE_ANON_KEY") ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRxcnJ0cm5kc3ptZXlnZ3h2eGZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNzc0MjMsImV4cCI6MjA4ODg1MzQyM30.BEv8wsNRysKqGEVakGxjFb-GlpDjSMte3BxvJPwm8_U";

const AUTH_USER_ENDPOINT = `${SUPABASE_URL}/auth/v1/user`;
const AUTH_ISSUER = `${SUPABASE_URL}/auth/v1`;
const VALIDATION_TIMEOUT_MS = 5000;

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

    // Check the expiry claim
    return typeof payload.exp === "number" &&
      payload.iss === AUTH_ISSUER &&
      payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

async function isTokenValid(token: string): Promise<boolean> {
  if (!hasValidExpiry(token)) {
    return false;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), VALIDATION_TIMEOUT_MS);

  try {
    const response = await fetch(AUTH_USER_ENDPOINT, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      cache: "no-store",
      signal: controller.signal,
    });

    return response.ok;
  } catch {
    // This guard is a UX layer only. If the token shape and expiry still look
    // valid but the live validation request is slow or unavailable, allow the
    // page and let the client auth flow decide instead of bouncing the user
    // back into a sign-in loop.
    return true;
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(
  request: Request,
  context: any
): Promise<Response> {
  const url = new URL(request.url);
  const cookies = request.headers.get("cookie") ?? "";
  const token = getCookie(cookies, "sb-access-token");

  if (!token || !(await isTokenValid(token))) {
    const normalizedPath = url.pathname
      .replace(/\/+$/, "")
      .replace(/\.html$/i, "") || "/dashboard";
    const nextPath = normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`;
    const redirectUrl = `${url.origin}/auth?next=${encodeURIComponent(nextPath)}`;
    return Response.redirect(redirectUrl, 302);
  }

  // Valid session — serve the page normally
  return context.next();
}

// Apply this guard to all protected customer portal pages (with and without .html for Netlify Pretty URLs)
export const config = { path: ["/admin.html", "/dashboard.html", "/account-settings.html", "/payment.html", "/admin", "/dashboard", "/account-settings", "/payment"] };
