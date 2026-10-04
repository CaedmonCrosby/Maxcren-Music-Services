// Capture ?ref= on public pages. The first code seen wins unless it was already redeemed.
// Sign-up clears the stored code via window.MaxcrenReferral.clearAfterSignup.

(function () {
  var CODE_KEY = "referralCode";
  var REDEEMED_KEY = "referralRedeemedCodes";

  function readRedeemed() {
    try {
      var parsed = JSON.parse(localStorage.getItem(REDEEMED_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.map(function (code) { return String(code || "").trim(); }).filter(Boolean);
    } catch (_) {
      return [];
    }
  }

  function captureFromUrl() {
    try {
      var incoming = String(new URLSearchParams(window.location.search).get("ref") || "").trim();
      if (!incoming) return;
      var redeemed = readRedeemed();
      if (redeemed.indexOf(incoming) !== -1) return;
      var existing = String(localStorage.getItem(CODE_KEY) || "").trim();
      if (existing && redeemed.indexOf(existing) === -1) return;
      localStorage.setItem(CODE_KEY, incoming);
    } catch (_) {
      // localStorage not available — ignore
    }
  }

  function clearAfterSignup(code, options) {
    try {
      var redeemed = !(options && options.redeemed === false);
      var used = String(code || localStorage.getItem(CODE_KEY) || "").trim();
      if (redeemed && used) {
        var list = readRedeemed().filter(function (item) { return item !== used; });
        list.push(used);
        localStorage.setItem(REDEEMED_KEY, JSON.stringify(list.slice(-20)));
      }
      localStorage.removeItem(CODE_KEY);
    } catch (_) {
      // ignore
    }
  }

  window.MaxcrenReferral = {
    captureFromUrl: captureFromUrl,
    clearAfterSignup: clearAfterSignup,
  };

  captureFromUrl();
})();
