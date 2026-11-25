/**
 * First-party page and form events. No cookies, no third-party scripts,
 * and no IP, user agent, or form field values.
 */
(function () {
  "use strict";

  var ATTRIBUTION_KEY = "mx_attribution";
  var SESSION_KEY = "mx_session_id";
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function publicPath(raw) {
    var path = String(raw || "/").split("?")[0].split("#")[0];
    path = path.replace(/\/index\.html$/i, "/").replace(/\.html$/i, "");
    path = path.replace(/\/+$/, "") || "/";
    return path;
  }

  function skipPath(path) {
    return (
      path === "/admin" ||
      path.indexOf("/admin/") === 0 ||
      path === "/dashboard" ||
      path === "/account-settings" ||
      path === "/auth" ||
      path === "/payment" ||
      path === "/free-preview"
    );
  }

  function clip(value, max) {
    var text = String(value || "").trim();
    if (!text) return null;
    return text.slice(0, max);
  }

  function sessionId() {
    try {
      var id = sessionStorage.getItem(SESSION_KEY);
      if (id && UUID_RE.test(id)) return id;
      if (!window.crypto || typeof crypto.randomUUID !== "function") return null;
      id = crypto.randomUUID();
      sessionStorage.setItem(SESSION_KEY, id);
      return id;
    } catch (ignore) {
      return null;
    }
  }

  function attribution() {
    var params;
    try {
      params = new URLSearchParams(location.search);
    } catch (ignore) {
      params = new URLSearchParams();
    }
    var saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(ATTRIBUTION_KEY) || "null");
    } catch (ignore) {
      saved = null;
    }
    if (!saved || typeof saved !== "object") {
      saved = {
        referrer: document.referrer || "",
        utm_source: params.get("utm_source") || "",
        utm_medium: params.get("utm_medium") || "",
        utm_campaign: params.get("utm_campaign") || "",
      };
      try {
        sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(saved));
      } catch (ignore) {}
    }
    return saved;
  }

  function supabaseConfig() {
    var cfg = window.__SUPABASE_CONFIG__ || {};
    return {
      url: String(cfg.url || window.SUPABASE_URL || "").replace(/\/$/, ""),
      anonKey: String(cfg.anonKey || window.SUPABASE_ANON_KEY || ""),
    };
  }

  function logSiteEvent(eventType) {
    try {
      if (eventType !== "page_view" && eventType !== "form_start" && eventType !== "form_submit") {
        return;
      }
      var path = publicPath(location.pathname);
      if (skipPath(path)) return;
      var sid = sessionId();
      var cfg = supabaseConfig();
      if (!sid || !cfg.url || !cfg.anonKey || typeof fetch !== "function") return;
      var attr = attribution();
      fetch(cfg.url + "/rest/v1/site_events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.anonKey,
          Authorization: "Bearer " + cfg.anonKey,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          event_type: eventType,
          path: clip(path, 200) || "/",
          referrer: clip(document.referrer, 500),
          utm_source: clip(attr.utm_source, 100),
          utm_medium: clip(attr.utm_medium, 100),
          utm_campaign: clip(attr.utm_campaign, 100),
          session_id: sid,
        }),
        keepalive: true,
      }).catch(function () {});
    } catch (ignore) {}
  }

  window.mxLogSiteEvent = logSiteEvent;
  logSiteEvent("page_view");
})();
