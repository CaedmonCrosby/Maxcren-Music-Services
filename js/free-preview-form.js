/**
 * Shared free mastering sample form binder.
 * Finds forms with id ending in "-preview-form" or [data-free-preview-form].
 * Expects named fields: email, name, track, demo_consent (optional checkbox).
 */
(function () {
  var X_CONVERSION_EVENT_ID = "tw-qz6hq-qz6hs";

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function realTwclid() {
    if (typeof window.mxXTwclid === "function") return window.mxXTwclid();
    try {
      return (new URLSearchParams(location.search).get("twclid") || "").trim();
    } catch (ignore) {
      return "";
    }
  }

  function pageUrlForX() {
    return location.origin + location.pathname;
  }

  function fireXPreviewConversion(conversionId) {
    if (!X_CONVERSION_EVENT_ID || !conversionId) return;
    if (typeof window.mxTrackXEvent === "function") {
      window.mxTrackXEvent(X_CONVERSION_EVENT_ID, conversionId);
      return;
    }
    if (typeof window.twq !== "function") return;
    try {
      window.twq("event", X_CONVERSION_EVENT_ID, { conversion_id: String(conversionId) });
    } catch (ignore) {}
  }

  function landingAttribution() {
    try {
      var params = new URLSearchParams(location.search);
      var saved = null;
      try {
        saved = JSON.parse(sessionStorage.getItem("mx_attribution") || "null");
      } catch (ignore) {
        saved = null;
      }
      if (!saved || typeof saved !== "object") {
        saved = {
          referrer: document.referrer || "",
          utm_source: params.get("utm_source") || "",
          utm_medium: params.get("utm_medium") || "",
          utm_campaign: params.get("utm_campaign") || "",
          utm_content: params.get("utm_content") || "",
        };
      } else if (!Object.prototype.hasOwnProperty.call(saved, "utm_content")) {
        saved.utm_content = params.get("utm_content") || "";
      }
      var twclid = realTwclid();
      if (twclid) saved.twclid = twclid;
      else delete saved.twclid;
      sessionStorage.setItem("mx_attribution", JSON.stringify(saved));
      return saved;
    } catch (ignore) {
      return {};
    }
  }

  landingAttribution();

  function bindForm(form) {
    if (!form || form.dataset.freePreviewBound === "1") return;
    form.dataset.freePreviewBound = "1";

    var trackSampleEvents = /\/free-mastering-sample$/i.test(String(location.pathname || "").replace(/\.html$/i, ""));
    var formStartLogged = false;
    var formSubmitLogged = false;
    function logSampleEvent(type) {
      try {
        if (typeof window.mxLogSiteEvent === "function") window.mxLogSiteEvent(type);
      } catch (ignore) {}
    }
    if (trackSampleEvents) {
      function onFirstFieldTouch() {
        if (formStartLogged) return;
        formStartLogged = true;
        logSampleEvent("form_start");
      }
      form.addEventListener("focusin", onFirstFieldTouch);
      form.addEventListener("input", onFirstFieldTouch);
      form.addEventListener("change", onFirstFieldTouch);
    }

    var bookingHref = form.getAttribute("data-booking-href") || "/mixing-mastering#submission-form";
    var sourcePage = form.getAttribute("data-source-page") || (location.pathname + location.hash);

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      var emailEl = form.querySelector('[name="email"]');
      var nameEl = form.querySelector('[name="name"]');
      var trackEl = form.querySelector('[name="track"]');
      var consentEl = form.querySelector('[name="demo_consent"]');
      var btn = form.querySelector('[type="submit"]');
      var msg = form.querySelector("[data-preview-msg]") || form.querySelector("#mm-msg") || form.querySelector("#fp-msg");
      var progress = form.querySelector("[data-preview-progress]") || form.querySelector("#mm-progress") || form.querySelector("#fp-progress");
      var ring = form.querySelector("[data-preview-ring]") || form.querySelector("#mm-progress-ring") || form.querySelector("#fp-progress-ring");
      var pctEl = form.querySelector("[data-preview-pct]") || form.querySelector("#mm-progress-pct") || form.querySelector("#fp-progress-pct");
      var labelEl = form.querySelector("[data-preview-label]") || form.querySelector("#mm-progress-label") || form.querySelector("#fp-progress-label");
      var fileEl = form.querySelector("[data-preview-file]") || form.querySelector("#mm-progress-file") || form.querySelector("#fp-progress-file");

      var email = ((emailEl && emailEl.value) || "").trim();
      var name = ((nameEl && nameEl.value) || "").trim().replace(/\s+/g, " ");
      var file = trackEl && trackEl.files && trackEl.files[0];
      var demoConsent = !!(consentEl && consentEl.checked);

      function showErr(text) {
        if (!msg) return;
        msg.style.color = "#ff6b6b";
        msg.style.display = "block";
        msg.textContent = text;
      }

      if (!email || email.indexOf("@") < 0) {
        showErr("Enter a valid email address.");
        return;
      }
      if (!name || name.length < 2) {
        showErr("Enter your name or artist name (at least 2 characters).");
        if (nameEl) nameEl.focus();
        return;
      }
      if (!file) {
        showErr("Choose a track file to upload.");
        return;
      }
      if (file.size > 150 * 1024 * 1024) {
        showErr("File is too large (max 150 MB).");
        return;
      }

      if (trackSampleEvents && !formSubmitLogged) {
        formSubmitLogged = true;
        logSampleEvent("form_submit");
      }

      if (btn) {
        btn.disabled = true;
        btn.textContent = "Uploading…";
      }
      if (msg) msg.style.display = "none";

      function setProgress(pct, label) {
        var n = Math.max(0, Math.min(100, Math.round(pct)));
        if (progress) {
          progress.hidden = false;
          progress.style.display = "flex";
        }
        if (ring) {
          ring.style.background =
            "conic-gradient(#00ff9d " + n * 3.6 + "deg, rgba(255,255,255,0.08) 0deg)";
        }
        if (pctEl) pctEl.textContent = n + "%";
        if (labelEl) labelEl.textContent = label || "Uploading";
        if (fileEl) fileEl.textContent = (file && file.name) || "";
      }

      setProgress(1, "Starting upload");
      try {
        var sbUrl = (
          (window.__SUPABASE_CONFIG__ && window.__SUPABASE_CONFIG__.url) ||
          window.SUPABASE_URL ||
          ""
        ).replace(/\/$/, "");
        var anonKey =
          (window.__SUPABASE_CONFIG__ && window.__SUPABASE_CONFIG__.anonKey) ||
          window.SUPABASE_ANON_KEY ||
          "";
        var signRes = await fetch(sbUrl + "/functions/v1/submit-preview-request", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: "Bearer " + anonKey,
          },
          body: JSON.stringify({ action: "signed-upload", filename: file.name }),
        });
        var signData = await signRes.json().catch(function () {
          return { ok: false, error: "Upload could not start." };
        });
        if (!signData.ok || !signData.signedUrl || !signData.path) {
          throw new Error(signData.error || "Upload could not start.");
        }
        var trackPath = signData.path;
        await new Promise(function (resolve, reject) {
          var xhr = new XMLHttpRequest();
          xhr.open("PUT", signData.signedUrl);
          xhr.setRequestHeader("x-upsert", "false");
          if (signData.token) xhr.setRequestHeader("Authorization", "Bearer " + signData.token);
          xhr.upload.onprogress = function (ev) {
            if (ev.lengthComputable) setProgress((ev.loaded / ev.total) * 90, "Uploading your track");
          };
          xhr.onload = function () {
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve();
              return;
            }
            var ud = {};
            try {
              ud = JSON.parse(xhr.responseText || "{}");
            } catch (ignore) {}
            var detail = ud.error || ud.message || ud.statusCode || "HTTP " + xhr.status;
            reject(
              new Error(
                String(detail).indexOf("Bucket") >= 0
                  ? "Upload storage is not ready (bucket missing). Please email hello@maxcren.com with your track."
                  : "Upload failed: " + detail
              )
            );
          };
          xhr.onerror = function () {
            reject(new Error("Upload failed. Check your connection and try again."));
          };
          xhr.send(file);
        });
        setProgress(96, "Saving your request");
        if (btn) btn.textContent = "Submitting…";
        var clientConversionId = "";
        try {
          if (window.crypto && typeof crypto.randomUUID === "function") {
            clientConversionId = crypto.randomUUID();
          }
        } catch (ignore) {}
        var res = await fetch(sbUrl + "/functions/v1/submit-preview-request", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: "Bearer " + anonKey,
          },
          body: JSON.stringify({
            email: email,
            name: name,
            track_path: trackPath,
            demo_consent: demoConsent,
            source_page: sourcePage,
            attribution: landingAttribution(),
            conversion_id: clientConversionId,
            event_source_url: pageUrlForX(),
          }),
        });
        var data = await res.json().catch(function () {
          return { ok: false, error: "Server error" };
        });
        if (!data.ok) throw new Error(data.error || "Submission failed");
        fireXPreviewConversion(data.conversion_id || data.id || clientConversionId);
        setProgress(100, "Submitted");
        if (progress) {
          progress.hidden = true;
          progress.style.display = "none";
        }
        var first = escapeHtml(name.split(/\s+/)[0] || name);
        if (msg) {
          msg.style.color = "#00ff9d";
          msg.style.display = "block";
          msg.innerHTML =
            "Got it, " +
            first +
            ". Your free mastering sample usually arrives in your inbox within 1–2 business days." +
            '<div style="margin-top:1rem;padding:1rem;border-radius:16px;border:1px solid #262626;background:#161616;text-align:left;">' +
            '<strong style="color:#fff;display:block;margin-bottom:0.35rem;">Want the full master next?</strong>' +
            '<span style="color:#a0a0a0;font-size:0.88rem;line-height:1.5;">Book Master Only ($49/song) or Mix + Master ($99/song) when you’re ready. Or subscribe for new articles and service updates.</span>' +
            '<div style="display:flex;flex-wrap:wrap;gap:0.55rem;margin-top:0.75rem;">' +
            '<a href="#footer-newsletter-form" style="padding:0.55rem 1rem;border-radius:999px;background:#ff2d55;color:#fff;font-weight:600;text-decoration:none;font-size:0.85rem;">Subscribe</a>' +
            '<a href="' +
            escapeHtml(bookingHref) +
            '" style="padding:0.55rem 1rem;border-radius:999px;border:1px solid rgba(255,255,255,0.2);color:#fff;font-weight:600;text-decoration:none;font-size:0.85rem;">Book full service</a>' +
            "</div></div>";
        }
        form.style.display = "none";
      } catch (err) {
        if (progress) {
          progress.hidden = true;
          progress.style.display = "none";
        }
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Get my free 30-second sample";
        }
        showErr((err && err.message) || "Something went wrong. Try again or email hello@maxcren.com.");
      }
    });
  }

  function init() {
    var forms = document.querySelectorAll('form[id$="-preview-form"], form[data-free-preview-form]');
    forms.forEach(bindForm);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
