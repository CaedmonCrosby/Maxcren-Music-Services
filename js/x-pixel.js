/**
 * X advertising pixel. Page views come from the base tag.
 * Free-sample completions are a separate event, fired only after the server accepts the request.
 */
(function () {
  var PIXEL_ID = "qz6hq";
  var TWCLID_KEY = "mx_x_twclid";
  var TWCLID_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  var nonce = "";
  try {
    nonce = (document.currentScript && document.currentScript.nonce) || "";
  } catch (ignore) {}

  function cleanTwclid(value) {
    var id = String(value || "").trim();
    if (!id || id.length > 255) return "";
    if (!/^[A-Za-z0-9._~%-]+$/.test(id)) return "";
    return id;
  }

  function rememberTwclid() {
    try {
      var twclid = cleanTwclid(new URLSearchParams(location.search).get("twclid"));
      if (!twclid) return;
      localStorage.setItem(TWCLID_KEY, JSON.stringify({ id: twclid, at: Date.now() }));
    } catch (ignore) {}
  }

  function readTwclid() {
    try {
      var fromUrl = cleanTwclid(new URLSearchParams(location.search).get("twclid"));
      if (fromUrl) return fromUrl;
      var parsed = JSON.parse(localStorage.getItem(TWCLID_KEY) || "null");
      if (!parsed || !parsed.id || typeof parsed.at !== "number") return "";
      if (Date.now() - parsed.at > TWCLID_MAX_AGE_MS) {
        localStorage.removeItem(TWCLID_KEY);
        return "";
      }
      return cleanTwclid(parsed.id);
    } catch (ignore) {
      return "";
    }
  }

  function loadPixel() {
    if (window.__mxXPixelStarted) return;
    window.__mxXPixelStarted = true;
    (function (e, t, n, s, u, a) {
      e.twq || (s = e.twq = function () {
        s.exe ? s.exe.apply(s, arguments) : s.queue.push(arguments);
      },
      s.version = "1.1",
      s.queue = [],
      u = t.createElement(n),
      u.async = true,
      u.src = "https://static.ads-twitter.com/uwt.js",
      u.setAttribute("data-cfasync", "false"),
      nonce && (u.nonce = nonce),
      a = t.getElementsByTagName(n)[0],
      a && a.parentNode ? a.parentNode.insertBefore(u, a) : (t.head || t.documentElement).appendChild(u));
    })(window, document, "script");
    if (typeof window.twq === "function") window.twq("config", PIXEL_ID);
  }

  rememberTwclid();
  loadPixel();

  window.mxXTwclid = readTwclid;
  window.mxTrackXEvent = function (eventId, conversionId) {
    if (!eventId || typeof window.twq !== "function") return;
    var payload = {};
    if (conversionId) payload.conversion_id = String(conversionId);
    try {
      window.twq("event", eventId, payload);
    } catch (ignore) {}
  };
})();
