/**
 * Cloudflare Pages Functions middleware.
 * - Auth guard for portal routes (JWT expiry on HttpOnly sb-access-token).
 * - Per-request CSP nonce on HTML (no script-src 'unsafe-inline').
 *
 * Supabase RLS remains the real data boundary; client requireAuth() still runs.
 */

import { applyNonceToHtml, buildCsp, generateNonce, isHtmlContentType } from "./csp.js";
import { assetVersion, shouldVersionJs, versionHtml, versionJs } from "./js-version.js";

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

function apexRedirectIfWww(request) {
  const url = new URL(request.url);
  const host = String(url.hostname || "").toLowerCase();
  if (host !== "www.maxcren.com") return null;

  url.hostname = "maxcren.com";
  url.protocol = "https:";
  return Response.redirect(url.toString(), 301);
}

function redirectArticlesTrailingSlash(request) {
  const url = new URL(request.url);
  if (url.pathname !== "/articles/") return null;
  url.pathname = "/articles";
  return Response.redirect(url.toString(), 301);
}

async function serveBareArticlesIndex(context) {
  const url = new URL(context.request.url);
  if (url.pathname !== "/articles") return null;
  const assets = context.env?.ASSETS;
  if (!assets?.fetch) return null;

  // Fetch the directory index directly. Use redirect:manual so a platform
  // trailing-slash 308 on /articles/index.html does not leak to the client.
  const indexUrl = new URL("/articles/index.html", url.origin);
  indexUrl.search = url.search;
  const assetInit = {
    method: "GET",
    headers: context.request.headers,
    redirect: "manual",
  };
  let res = await assets.fetch(new Request(indexUrl.toString(), assetInit));

  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("Location");
    if (!loc) return null;
    const followed = new URL(loc, url.origin);
    followed.search = url.search;
    res = await assets.fetch(new Request(followed.toString(), assetInit));
  }

  if (!res.ok) return null;

  const headers = new Headers(res.headers);
  headers.delete("Location");
  return new Response(res.body, {
    status: 200,
    statusText: "OK",
    headers,
  });
}


function faqCaseRedirect(request) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (path === "/faq" && url.pathname === "/faq") return null;
  if (!/^\/faq(?:\.html)?$/i.test(path)) return null;

  const dest = new URL("https://maxcren.com/faq");
  dest.search = url.search;
  return Response.redirect(dest.toString(), 301);
}

const X_PIXEL_TAG = '<script data-cfasync="false" src="/js/x-pixel.js"></script>';

function injectXPixel(html, requestUrl) {
  let path = "";
  try {
    path = new URL(requestUrl).pathname;
  } catch {
    path = "";
  }
  if (path.startsWith("/emails/")) return html;
  if (html.includes("/js/x-pixel.js")) return html;
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${X_PIXEL_TAG}\n</head>`);
  }
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${X_PIXEL_TAG}\n</body>`);
  }
  return html;
}

function responseWithoutBodyLength(headers) {
  headers.delete("content-length");
  headers.delete("content-encoding");
  return headers;
}

async function withCsp(response, nonce, requestUrl, version) {
  if (!response) return response;
  const headers = new Headers(response.headers);
  headers.delete("Content-Security-Policy");
  headers.set("Content-Security-Policy", buildCsp(nonce));

  if (response.status === 304) {
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const contentType = headers.get("content-type");
  if (isHtmlContentType(contentType)) {
    const html = versionHtml(injectXPixel(await response.text(), requestUrl), version);
    return new Response(applyNonceToHtml(html, nonce), {
      status: response.status,
      statusText: response.statusText,
      headers: responseWithoutBodyLength(headers),
    });
  }

  if (response.status === 200 && shouldVersionJs(requestUrl, contentType)) {
    return new Response(versionJs(await response.text(), version), {
      status: response.status,
      statusText: response.statusText,
      headers: responseWithoutBodyLength(headers),
    });
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function onRequest(context) {
  try {
    const { request, next } = context;

    const wwwRedirect = apexRedirectIfWww(request);
    if (wwwRedirect) return wwwRedirect;

    const faqRedirect = faqCaseRedirect(request);
    if (faqRedirect) return faqRedirect;

    const articlesSlashRedirect = redirectArticlesTrailingSlash(request);
    if (articlesSlashRedirect) return articlesSlashRedirect;

    const articlesPage = await serveBareArticlesIndex(context);
    const nonce = generateNonce();
    const version = assetVersion(context.env);

    if (articlesPage) {
      return withCsp(articlesPage, nonce, request.url, version);
    }

    const url = new URL(request.url);

    if (isProtected(url.pathname)) {
      const cookies = request.headers.get("cookie") ?? "";
      const token = getCookie(cookies, "sb-access-token");

      if (!token || !hasValidExpiry(token)) {
        const nextPath = `${normalizePath(url.pathname)}${url.search || ""}`;
        const redirectUrl = `https://maxcren.com/auth?next=${encodeURIComponent(nextPath)}`;
        return Response.redirect(redirectUrl, 302);
      }
    }

    return withCsp(await next(), nonce, request.url, version);
  } catch {
    if (context?.next) return context.next();
    return new Response("Service temporarily unavailable", { status: 503 });
  }
}
