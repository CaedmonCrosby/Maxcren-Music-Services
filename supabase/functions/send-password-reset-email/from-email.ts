export const MAXCREN_FROM_EMAIL = "Maxcren Music Services <no-reply@maxcren.com>";
export const MAXCREN_SITE_URL = "https://maxcren.com";

export function resolveFromEmail(envValue?: string | null) {
  const raw = String(envValue || "").trim();
  if (/no-reply@maxcren\.com/i.test(raw)) {
    return raw.includes("<") ? raw : `Maxcren Music Services <${raw}>`;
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
