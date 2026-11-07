/**
 * Opt-in for the X (Twitter) advertising pixel.
 * Choice is stored in localStorage under mx_cookie_consent: "accepted" or "declined".
 * The pixel loader does not run until the visitor accepts.
 */
(function () {
  var STORAGE_KEY = "mx_cookie_consent";
  var X_PIXEL_ID = "qz6hq";
  var PAGE_NONCE = "";
  try {
    PAGE_NONCE = (document.currentScript && document.currentScript.nonce) || "";
  } catch (ignore) {}

  function readConsent() {
    try {
      return localStorage.getItem(STORAGE_KEY) || "";
    } catch (ignore) {
      return "";
    }
  }

  function writeConsent(value) {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch (ignore) {}
  }

  function loadXPixel() {
    if (window.__mxXPixelStarted) return;
    if (readConsent() !== "accepted") return;
    window.__mxXPixelStarted = true;
    try {
      (function (e, t, n, s, u, a) {
        e.twq || (s = e.twq = function () {
          s.exe ? s.exe.apply(s, arguments) : s.queue.push(arguments);
        },
        s.version = "1.1",
        s.queue = [],
        u = t.createElement(n),
        u.async = true,
        u.src = "https://static.ads-twitter.com/uwt.js",
        PAGE_NONCE && (u.nonce = PAGE_NONCE),
        a = t.getElementsByTagName(n)[0],
        a && a.parentNode ? a.parentNode.insertBefore(u, a) : (t.head || t.documentElement).appendChild(u));
      })(window, document, "script");
      if (typeof window.twq === "function") window.twq("config", X_PIXEL_ID);
    } catch (ignore) {}
  }

  function setBannerOffset(on) {
    if (!document.body) return;
    document.body.style.paddingBottom = on ? "7.5rem" : "";
  }

  function hideBanner() {
    var banner = document.getElementById("cookie-banner");
    if (banner) banner.hidden = true;
    setBannerOffset(false);
  }

  function showBanner() {
    var banner = document.getElementById("cookie-banner");
    if (!banner) banner = createBanner();
    banner.hidden = false;
    setBannerOffset(true);
  }

  function choose(value) {
    var hadPixel = window.__mxXPixelStarted === true;
    writeConsent(value);
    hideBanner();
    if (value === "accepted") {
      loadXPixel();
      return;
    }
    if (hadPixel) location.reload();
  }

  function createBanner() {
    var style = document.createElement("style");
    style.textContent = [
      "#cookie-banner{position:fixed;left:0;right:0;bottom:0;z-index:10050;display:flex;flex-wrap:wrap;gap:12px 16px;align-items:center;justify-content:space-between;padding:14px 5%;background:#161616;border-top:1px solid #262626;color:#e0e0e0;font:16px/1.45 Inter,system-ui,sans-serif;box-sizing:border-box}",
      "#cookie-banner[hidden]{display:none}",
      "#cookie-banner p{margin:0;max-width:68ch;color:#e0e0e0}",
      "#cookie-banner a{color:#ffffff}",
      "#cookie-actions{display:flex;gap:8px;flex-wrap:wrap}",
      "#cookie-banner button{font:inherit;cursor:pointer;border-radius:999px;padding:8px 16px}",
      "#cookie-accept{background:#ff2d55;color:#ffffff;border:none;font-weight:600}",
      "#cookie-decline{background:transparent;color:#e0e0e0;border:1px solid rgba(255,255,255,0.2)}",
    ].join("");
    document.head.appendChild(style);

    var banner = document.createElement("div");
    banner.id = "cookie-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Cookie preferences");
    banner.innerHTML = [
      '<p>We use an X (Twitter) advertising pixel to measure visits from X ads. It stays off until you accept. You can change this later with Cookie preferences in the footer. <a href="/privacy-policy" style="color:#ffffff">Privacy policy</a></p>',
      '<div id="cookie-actions">',
      '<button type="button" id="cookie-accept">Accept</button>',
      '<button type="button" id="cookie-decline">Decline</button>',
      "</div>",
    ].join("");
    document.body.appendChild(banner);
    banner.querySelector("#cookie-accept").addEventListener("click", function () {
      choose("accepted");
    });
    banner.querySelector("#cookie-decline").addEventListener("click", function () {
      choose("declined");
    });
    return banner;
  }

  function ensurePreferencesLink() {
    if (document.getElementById("cookie-preferences")) return;
    var link = document.createElement("a");
    link.id = "cookie-preferences";
    link.href = "#cookie-preferences";
    link.className = "footer-link";
    link.textContent = "Cookie preferences";
    link.style.color = "#a0a0a0";
    link.style.textDecoration = "none";
    var privacy = document.querySelector('a[href="/privacy-policy"], a[href="/privacy-policy.html"], a[href="privacy-policy.html"]');
    if (privacy && privacy.parentElement && privacy.parentElement.tagName === "LI" && privacy.parentElement.parentElement) {
      var li = document.createElement("li");
      li.appendChild(link);
      privacy.parentElement.parentElement.appendChild(li);
      return;
    }
    var holder = document.createElement("p");
    holder.style.margin = "0.75rem 0 0";
    holder.appendChild(link);
    var footer = document.querySelector("footer");
    if (footer) footer.appendChild(holder);
    else document.body.appendChild(holder);
  }

  document.addEventListener("click", function (event) {
    var node = event.target;
    if (!node || !node.closest || !node.closest("#cookie-preferences")) return;
    event.preventDefault();
    showBanner();
  });

  function boot() {
    ensurePreferencesLink();
    if (readConsent() === "accepted") {
      loadXPixel();
      return;
    }
    if (!readConsent()) showBanner();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  window.mxCookieConsent = {
    granted: function () {
      return readConsent() === "accepted";
    },
    open: showBanner,
  };
})();
