/**
 * theme-loader.js — Maxcren Music Services
 *
 * Runs synchronously in <head> before any paint so the correct theme tokens
 * are applied before the first frame. Only pages that opt in with
 * data-allow-account-theme="true" on the <html> element will use the saved
 * appearance settings.
 *
 * Storage key: "maxcren-account-theme-v1"
 * Format: { theme: "midnight"|"graphite"|"aurora"|"light"|"custom", custom?: { accent, glow, panel } }
 */
(function () {
  "use strict";
  try {
    var root = document.documentElement;
    if (!root || root.dataset.allowAccountTheme !== "true") return;

    var raw = localStorage.getItem("maxcren-account-theme-v1");
    if (!raw) return;

    var stored = JSON.parse(raw);
    if (!stored || typeof stored.theme !== "string") return;

    root.dataset.theme = stored.theme;

    // Only need to set inline properties for the custom theme; all presets are
    // handled by CSS [data-theme] attribute selectors.
    if (stored.theme !== "custom" || !stored.custom) return;

    function hexToRgb(hex) {
      var s = String(hex || "").replace("#", "").trim();
      if (s.length !== 6) return null;
      var v = parseInt(s, 16);
      return isNaN(v) ? null : { r: (v >> 16) & 255, g: (v >> 8) & 255, b: v & 255 };
    }

    function rgba(hex, a) {
      var c = hexToRgb(hex);
      return c
        ? "rgba(" + c.r + "," + c.g + "," + c.b + "," + a + ")"
        : "rgba(88,208,255," + a + ")";
    }

    function shade(hex, m) {
      var c = hexToRgb(hex);
      if (!c) return hex;
      function cl(v) {
        return Math.max(0, Math.min(255, Math.round(v * m))).toString(16).padStart(2, "0");
      }
      return "#" + cl(c.r) + cl(c.g) + cl(c.b);
    }

    var a = stored.custom.accent || "#00ff9d";
    var g = stored.custom.glow   || "#ff2d55";
    var p = stored.custom.panel  || "#161616";

    root.style.setProperty("--accent",         a);
    root.style.setProperty("--accent-strong",  shade(a, 0.88));
    root.style.setProperty("--accent-soft",    rgba(a, 0.16));
    root.style.setProperty("--border",         rgba(a, 0.18));
    root.style.setProperty("--panel",          rgba(p, 0.9));
    root.style.setProperty("--panel-soft",     rgba(p, 0.94));
    root.style.setProperty("--panel-elevated", rgba(p, 0.98));
    root.style.setProperty("--bg-accent-1",    rgba(g, 0.22));
    root.style.setProperty("--bg-accent-2",    rgba(a, 0.16));
    root.style.setProperty("--topbar-bg",      rgba(p, 0.82));
    root.style.setProperty("--stat-bg",        rgba(a, 0.08));
  } catch (e) {
    console.warn("theme-loader: malformed appearance data in localStorage.", e);
  }
})();
