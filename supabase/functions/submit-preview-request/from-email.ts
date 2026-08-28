// Canonical transactional sender for Resend (verified maxcren.com domain).
export const MAXCREN_FROM_EMAIL = "Maxcren Music Services <no-reply@maxcren.com>";
export const MAXCREN_SITE_URL = "https://maxcren.com";

/**
 * Prefer the project secret when it already uses no-reply@maxcren.com;
 * otherwise force the canonical Resend-safe address.
 */
export function resolveFromEmail(envValue?: string | null) {
  const raw = String(envValue || "").trim();
  if (/no-reply@maxcren\.com/i.test(raw)) {
    return raw.includes("<") ? raw : `Maxcren Music Services <${raw}>`;
  }
  return MAXCREN_FROM_EMAIL;
}

/**
 * Force public client-facing links onto maxcren.com.
 * Rewrites Netlify / Pages preview hosts and empty values.
 */
export function resolvePublicSiteUrl(envValue?: string | null) {
  const fallback = MAXCREN_SITE_URL;
  const raw = String(envValue || "").trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw.includes("://") ? raw : `https://${raw}`);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "maxcren.com"
      || host === "www.maxcren.com"
      || host.endsWith(".maxcren.com")
    ) {
      parsed.protocol = "https:";
      if (host === "www.maxcren.com") parsed.hostname = "maxcren.com";
      return parsed.origin.replace(/\/$/, "");
    }
    // Staging / legacy hosts must never appear in client emails
    if (
      host.includes("netlify.app")
      || host.includes("pages.dev")
      || host.includes("localhost")
      || host === "127.0.0.1"
    ) {
      return fallback;
    }
    return fallback;
  } catch {
    return fallback;
  }
}
