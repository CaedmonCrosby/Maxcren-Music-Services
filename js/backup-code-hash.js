/**
 * One-way SHA-256 for MFA backup codes.
 * Codes are normalized to uppercase without dashes before hashing.
 */
export function normalizeBackupCode(code) {
  return String(code || "").replace(/-/g, "").toUpperCase();
}

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashBackupCode(code) {
  const normalized = normalizeBackupCode(code);
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle || typeof subtle.digest !== "function" || typeof TextEncoder !== "function") {
    throw new Error("SHA-256 is not available.");
  }
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return bytesToHex(new Uint8Array(digest));
}
