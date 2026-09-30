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
