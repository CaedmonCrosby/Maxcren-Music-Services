/**
 * theme-loader.js — Maxcren Music Services
 *
 * Maxcren has one look (Midnight). Older versions let signed-in users pick
 * alternate or custom themes and saved the choice under
 * "maxcren-account-theme-v1". This clears any non-default choice so the
 * dashboard, account settings, and admin pages always render the brand colors.
 */
(function () {
  "use strict";
  try {
    var key = "maxcren-account-theme-v1";
    var raw = localStorage.getItem(key);
    if (!raw) return;
    var stored = JSON.parse(raw);
    if (!stored || stored.theme !== "midnight") {
      localStorage.removeItem(key);
    }
  } catch (e) {
    try {
      localStorage.removeItem("maxcren-account-theme-v1");
    } catch (ignored) {
      // Storage unavailable; nothing to clear.
    }
  }
})();
