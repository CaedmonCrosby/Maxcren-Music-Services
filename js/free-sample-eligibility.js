/**
 * Hide free-sample offers for signed-in users who already used the sample
 * or already have a Maxcren booking — same rules as submit-preview-request.
 * Unsigned visitors keep seeing the offer.
 */
(function () {
  var SELECTOR = "[data-free-sample-offer]";

  function hideOffers() {
    document.querySelectorAll(SELECTOR).forEach(function (el) {
      el.hidden = true;
      el.setAttribute("aria-hidden", "true");
      if (el.style) el.style.display = "none";
    });
    document.body.classList.add("free-sample-ineligible");
  }

  function boot() {
    if (!document.querySelector(SELECTOR)) return;

    import("./supabase-client.js?v=20261026b")
      .then(function (mod) {
        return mod.getSession().then(function (session) {
          return { mod: mod, session: session };
        });
      })
      .then(function (ctx) {
        if (!ctx.session || !ctx.session.user) return null;
        return ctx.mod.supabase.rpc("check_free_preview_eligibility");
      })
      .then(function (result) {
        if (!result) return;
        if (result.error) {
          console.warn("free sample eligibility check skipped:", result.error.message || result.error);
          return;
        }
        var data = result.data;
        if (data && data.signed_in && data.eligible === false) {
          hideOffers();
        }
      })
      .catch(function () {
        // Leave offers visible if auth/RPC fails.
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
