/**
 * Cloudflare Pages Functions middleware.
 * Auth guard for portal routes (replaces Netlify edge auth-guard).
 *
 * UX-only: JWT expiry check on sb-access-token cookie.
 * Supabase RLS remains the real data boundary; client requireAuth() still runs.
 */

const PROTECTED = ["/admin", "/dashboard", "/account-settings", "/payment"];

function getCookie(cookieHeader, name) {
  try {
    const match = String(cookieHeader || "").match(
      new RegExp(`(?:^|;\\s*)${name}=([^;]*)`)
    );
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function hasValidExpiry(token) {
  try {
    if (!token || typeof token !== "string") return false;
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function normalizePath(pathname) {
  let path = String(pathname || "/").replace(/\/+$/, "") || "/";
  path = path.replace(/\.html$/i, "");
  if (path === "/index") return "/";
  return path;
}

function isProtected(pathname) {
  const normalized = normalizePath(pathname);
  return PROTECTED.some(
    (p) => normalized === p || normalized.startsWith(`${p}/`)
  );
}

/**
 * Prefer apex host for indexing. Only runs when www is attached to this
 * Pages project (otherwise Cloudflare returns 522 before Functions run).
 */
function apexRedirectIfWww(request) {
  const url = new URL(request.url);
  const host = String(url.hostname || "").toLowerCase();
  if (host !== "www.maxcren.com") return null;

  url.hostname = "maxcren.com";
  url.protocol = "https:";
  return Response.redirect(url.toString(), 301);
}

/**
 * Pages 308s /articles → /articles/. GSC inspects the no-slash URL and
 * reports Redirect error. Serve the index file at /articles with 200.
 */
function serveBareArticlesIndex(context) {
  const url = new URL(context.request.url);
  if (url.pathname !== "/articles") return null;
  const assets = context.env?.ASSETS;
  if (!assets?.fetch) return null;

  const dest = new URL("/articles/index.html", url.origin);
  dest.search = url.search;
  return assets.fetch(new Request(dest.toString(), context.request));
}

export async function onRequest(context) {
  try {
    const { request, next } = context;

    const wwwRedirect = apexRedirectIfWww(request);
    if (wwwRedirect) return wwwRedirect;

    const articlesPage = serveBareArticlesIndex(context);
    if (articlesPage) return articlesPage;

    const url = new URL(request.url);

    if (!isProtected(url.pathname)) {
      return next();
    }

    const cookies = request.headers.get("cookie") ?? "";
    const token = getCookie(cookies, "sb-access-token");

    if (!token || !hasValidExpiry(token)) {
      const nextPath = normalizePath(url.pathname);
      const redirectUrl = `https://maxcren.com/auth?next=${encodeURIComponent(nextPath)}`;
      return Response.redirect(redirectUrl, 302);
    }

    return next();
  } catch {
    // Never hard-break static serving if middleware throws
    if (context?.next) return context.next();
    return new Response("Service temporarily unavailable", { status: 503 });
  }
}
