// Display name is intentionally short ("Maxcren") so it isn't cut off in inboxes.
export const MAXCREN_FROM_NAME = "Maxcren";
export const MAXCREN_FROM_ADDRESS = "no-reply@maxcren.com";
export const MAXCREN_FROM_EMAIL = `${MAXCREN_FROM_NAME} <${MAXCREN_FROM_ADDRESS}>`;
export const MAXCREN_SITE_URL = "https://maxcren.com";

export function resolveFromEmail(envValue?: string | null) {
  const raw = String(envValue || "").trim();
  const angle = raw.match(/<([^>]+)>/);
  const address = (angle ? angle[1] : raw).trim();
  // Keep the configured no-reply address, but always send as "Maxcren" even if
  // the FROM_EMAIL secret still carries an older display name.
  if (/^no-reply@maxcren\.com$/i.test(address)) {
    return `${MAXCREN_FROM_NAME} <${address}>`;
  }
  return MAXCREN_FROM_EMAIL;
}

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
    return fallback;
  } catch {
    return fallback;
  }
}
