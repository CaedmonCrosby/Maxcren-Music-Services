export const MAXCREN_FROM_EMAIL = "Maxcren Music Services <no-reply@maxcren.com>";
export const MAXCREN_SITE_URL = "https://maxcren.com";

export function resolveFromEmail(envValue?: string | null) {
  const raw = String(envValue || "").trim();
  if (/no-reply@maxcren\.com/i.test(raw)) {
    return raw.includes("<") ? raw : `Maxcren Music Services <${raw}>`;
  }
  return MAXCREN_FROM_EMAIL;
}
