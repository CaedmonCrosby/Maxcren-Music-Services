// Canonical transactional sender for Resend (verified maxcren.com domain).
export const MAXCREN_FROM_EMAIL = "Maxcren Music Services <no-reply@maxcren.com>";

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
