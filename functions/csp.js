/**
 * Per-request CSP with a script nonce. Drop script-src 'unsafe-inline'.
 * style-src keeps 'unsafe-inline' because the UI sets many element styles in JS.
 */

export function generateNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function buildCsp(nonce) {
  const nonceSrc = `'nonce-${nonce}'`;
  return [
    "default-src 'self'",
    `script-src 'self' ${nonceSrc} https://cdnjs.cloudflare.com https://www.gofundme.com https://static.cloudflareinsights.com https://js.stripe.com https://unpkg.com https://static.ads-twitter.com https://challenges.cloudflare.com https://www.googletagmanager.com https://www.googleadservices.com https://www.google.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
    "img-src 'self' data: https://analytics.twitter.com https://t.co https://ads-twitter.com https://ads-api.twitter.com https:",
    "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com",
    "media-src 'self' blob: data: https://*.supabase.co",
    "connect-src 'self' https://*.supabase.co https://fonts.googleapis.com https://fonts.gstatic.com https://*.stripe.com https://m.stripe.network https://translate.googleapis.com https://www.gofundme.com https://cloudflareinsights.com https://analytics.twitter.com https://t.co https://static.ads-twitter.com https://ads-twitter.com https://ads-api.twitter.com https://challenges.cloudflare.com https://www.googletagmanager.com https://www.google.com https://*.google.com https://www.googleadservices.com https://*.google-analytics.com https://*.analytics.google.com https://*.g.doubleclick.net https://pagead2.googlesyndication.com https://ad.doubleclick.net",
    "frame-src 'self' https://www.gofundme.com https://js.stripe.com https://challenges.cloudflare.com https://www.googletagmanager.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self' mailto: https://*.supabase.co https://*.stripe.com",
    "object-src 'none'",
  ].join("; ");
}

export function applyNonceToHtml(html, nonce) {
  return String(html).replace(/<script\b([^>]*)>/gi, (full, attrs) => {
    if (/\bnonce\s*=/i.test(attrs || "")) return full;
    return `<script nonce="${nonce}"${attrs || ""}>`;
  });
}

export function isHtmlContentType(contentType) {
  return String(contentType || "").toLowerCase().includes("text/html");
}
