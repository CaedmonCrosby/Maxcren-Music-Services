// Cloudflare Pages Functions middleware - replicates Netlify auth-guard.ts as UX layer
// Checks sb-access-token cookie (set by client-side supabase-client.js)
// Redirects unauthenticated users to /auth?next=... for protected pages
// Real security via Supabase RLS; this is UX + basic expiry check only

function getCookie(cookieHeader, name) {
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function hasValidExpiry(token) {
  try {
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
  const { request, next } = context;
  const url = new URL(request.url);
  let pathname = url.pathname.replace(/\/+$/, '');

  // Normalize: treat /foo.html and /foo the same for protection check
  const normalized = pathname.replace(/\.html$/i, '');

  const protectedPaths = ['/admin', '/dashboard', '/account-settings', '/payment'];
  const isProtected = protectedPaths.some(p => normalized === p || normalized.startsWith(p + '/'));

  if (!isProtected) {
    return next();
  }

  const cookies = request.headers.get('cookie') ?? '';
  const token = getCookie(cookies, 'sb-access-token');

  if (!token || !isTokenValid(token)) {
    const nextPath = normalized || '/dashboard';
    const redirectUrl = `${url.origin}/auth?next=${encodeURIComponent(nextPath)}`;
    return Response.redirect(redirectUrl, 302);
  }

  // Valid session - proceed to serve the page (or static asset)
  return next();
}