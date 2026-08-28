/**
 * Escape untrusted text before interpolating it into HTML.
 * Usable in the browser (ESM) and in Node tests (export stripped).
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
