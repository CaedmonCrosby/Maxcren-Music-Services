/**
 * POST /api/session
 * Sets or clears the HttpOnly sb-access-token cookie used by Pages middleware.
 * The browser JS must not write this cookie; XSS cannot read HttpOnly cookies.
 */

function jsonResponse(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function isAllowedOrigin(origin, requestUrl) {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === "maxcren.com" || host === "www.maxcren.com") return true;
    if (host.endsWith(".maxcren-music-services.pages.dev")) return true;
    if (host === "localhost" || host === "127.0.0.1") return true;
    const requestHost = new URL(requestUrl).hostname.toLowerCase();
    return host === requestHost;
  } catch {
    return false;
  }
}

function isPlausibleJwt(token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function cookieHeader(token, maxAge, secure) {
  const secureFlag = secure ? "; Secure" : "";
  if (!token) {
    return `sb-access-token=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureFlag}`;
  }
  const age = Math.max(1, Math.min(Number(maxAge) || 3600, 60 * 60 * 24 * 7));
  return `sb-access-token=${encodeURIComponent(token)}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secureFlag}`;
}

export async function onRequestPost(context) {
  try {
    const request = context.request;
    const origin = request.headers.get("origin") || "";
    if (!isAllowedOrigin(origin, request.url)) {
      return jsonResponse({ ok: false, error: "Forbidden origin." }, 403);
    }

    const payload = await request.json().catch(() => ({}));
    const token = String(payload?.access_token || "").trim();
    const secure = new URL(request.url).protocol === "https:";
    const valid = isPlausibleJwt(token);
    const maxAge = valid ? payload?.expires_in : 0;

    return jsonResponse({ ok: true }, 200, {
      "Set-Cookie": cookieHeader(valid ? token : "", maxAge, secure),
    });
  } catch {
    return jsonResponse({ ok: false, error: "Unable to update session cookie." }, 500);
  }
}

export async function onRequestOptions(context) {
  const origin = context.request.headers.get("origin") || "";
  if (!isAllowedOrigin(origin, context.request.url)) {
    return new Response(null, { status: 403 });
  }
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Credentials": "true",
    },
  });
}
