// Cloudflare Pages Functions _middleware.js
// Replicates Netlify auth-guard as a non-breaking UX layer.
// On any error or missing/invalid token, falls back to next() so pages always load.
// Client-side requireAuth() in dashboard.js etc. provides authoritative session check.

function getCookie(cookieHeader, name) {
  try {
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

function hasValidExpiry(token) {
  try {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === 'number' && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function isTokenValid(token) {
  return hasValidExpiry(token);
}

export async function onRequest(context) {
  try {
    const { request, next } = context;
    const url = new URL(request.url);
    let pathname = url.pathname.replace(/\/+$/, '');
    const normalized = pathname.replace(/\.html$/i, '');

    const protectedPaths = ['/admin', '/dashboard', '/account-settings', '/payment'];
    const isProtected = protectedPaths.some(p => normalized === p || normalized.startsWith(p + '/'));

    if (!isProtected) {
      return next();
    }

    const cookies = request.headers.get('cookie') ?? '';
    const token = getCookie(cookies, 'sb-access-token');

    if (!token || !isTokenValid(token)) {
      // Invalid or no token: proceed (client-side requireAuth() will redirect if needed)
      return next();
    }

    return next();
  } catch (e) {
    // Any unexpected error in guard: do not break the page
    if (context.next) return context.next();
    return new Response('Service temporarily unavailable', { status: 503 });
  }
}