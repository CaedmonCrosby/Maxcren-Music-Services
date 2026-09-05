(function initializeMaxcrenFeedback() {
  "use strict";

  if (window.MaxcrenFeedback) {
    return;
  }

  const STYLE_ID = "maxcren-feedback-core-style";
  const SUPPORTED_KINDS = new Set(["issue", "idea"]);
  const RATE_LIMIT_MAX = 3;
  const RATE_LIMIT_WINDOW_MS = 60000;
  const submissionTimestamps = [];

  function isRateLimited() {
    const now = Date.now();
    while (submissionTimestamps.length > 0 && submissionTimestamps[0] < now - RATE_LIMIT_WINDOW_MS) {
      submissionTimestamps.shift();
    }
    return submissionTimestamps.length >= RATE_LIMIT_MAX;
  }

  function getSupabaseConfig() {
    const runtimeConfig = window.__SUPABASE_CONFIG__ || {};
    return {
      url: String(runtimeConfig.url || window.__SUPABASE_URL__ || window.SUPABASE_URL || "").trim(),
      anonKey: String(runtimeConfig.anonKey || window.__SUPABASE_ANON_KEY__ || window.SUPABASE_ANON_KEY || "").trim(),
    };
  }

  function getProjectRef(url) {
    try {
      return new URL(url).hostname.split(".")[0] || "";
    } catch {
      return "";
    }
  }

  function getStoredAccessToken(supabaseUrl) {
    try {
      const projectRef = getProjectRef(supabaseUrl);
      if (!projectRef) return "";
      const raw = localStorage.getItem(`sb-${projectRef}-auth-token`);
      if (!raw) return "";
      const parsed = JSON.parse(raw);
      return String(parsed?.access_token || "");
    } catch {
      return "";
    }
  }

  function getShortcutLabel() {
    const platform = navigator.userAgentData?.platform || navigator.platform || "";
    const userAgent = navigator.userAgent || "";
    return /mac|iphone|ipad|ipod/i.test(`${platform} ${userAgent}`) ? "⌘ + Return" : "Ctrl + Enter";
  }

  function normalizeKind(kind) {
    const normalized = String(kind || "issue").trim().toLowerCase();
    return SUPPORTED_KINDS.has(normalized) ? normalized : "issue";
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .feedback-popdown-wrapper {
        position: relative;
      }

      .feedback-popdown {
        position: absolute;
        top: calc(100% + 12px);
        right: 0;
        z-index: 30;
        display: none;
        width: min(420px, calc(100vw - 32px));
        padding: 14px;
        border-radius: 16px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: linear-gradient(160deg, rgba(12, 18, 28, 0.98), rgba(8, 12, 20, 0.96));
        box-shadow: 0 28px 70px rgba(0, 0, 0, 0.45);
        backdrop-filter: blur(10px);
      }

      .feedback-popdown.active {
        display: block;
      }

      .feedback-popdown textarea {
        width: 100%;
        min-height: 120px;
        margin-top: 12px;
        padding: 14px;
        border-radius: 12px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: rgba(8, 12, 19, 0.9);
        color: inherit;
        resize: vertical;
      }

      .feedback-popdown textarea:focus {
        outline: none;
        border-color: rgba(88, 208, 255, 0.4);
        box-shadow: 0 0 0 3px rgba(88, 208, 255, 0.12);
      }

      .feedback-popdown-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-top: 12px;
      }

      .feedback-popdown-shortcut,
      .feedback-submit-note {
        color: rgba(214, 225, 255, 0.72);
        font-size: 0.84rem;
        line-height: 1.4;
      }

      .feedback-popdown-feedback {
        margin: 10px 0 0;
        min-height: 1.2rem;
        font-size: 0.9rem;
      }

      .feedback-kind-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }

      .feedback-kind-card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        width: 100%;
        padding: 12px 14px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.04);
        color: inherit;
        text-align: left;
        cursor: pointer;
        transition: transform 120ms ease, border-color 120ms ease, background 120ms ease, box-shadow 120ms ease;
      }

      .feedback-kind-card:hover {
        transform: translateY(-1px);
        border-color: rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.06);
      }

      .feedback-kind-card.is-active {
        border-color: rgba(88, 208, 255, 0.55);
        background: linear-gradient(180deg, rgba(88, 208, 255, 0.18), rgba(88, 208, 255, 0.08));
        box-shadow: 0 12px 30px rgba(10, 17, 30, 0.3);
      }

      .feedback-kind-label {
        font-weight: 700;
        font-size: 0.92rem;
      }

      .feedback-kind-description {
        font-size: 0.8rem;
        color: rgba(214, 225, 255, 0.72);
        line-height: 1.35;
      }

      .feedback-inline-status {
        margin-top: 0.7rem;
        font-size: 0.85rem;
        opacity: 0.86;
      }

      .feedback-inline-status.error {
        color: #fda4af;
      }

      @media (max-width: 640px) {
        .feedback-kind-grid {
          grid-template-columns: 1fr;
        }

        .feedback-popdown {
          width: min(420px, calc(100vw - 20px));
          right: -6px;
        }

        .feedback-popdown-footer {
          flex-direction: column;
          align-items: stretch;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function collectKindPickers(root) {
    if (!root) {
      return [];
    }

    const pickers = [];
    if (root instanceof Element && root.matches("[data-feedback-kind-grid]")) {
      pickers.push(root);
    }
    pickers.push(...root.querySelectorAll?.("[data-feedback-kind-grid]") || []);
    return pickers;
  }

  function syncKindPicker(grid, nextKind) {
    const normalizedKind = normalizeKind(nextKind);
    const hiddenInput = grid.querySelector('input[name="kind"]');
    if (hiddenInput) {
      hiddenInput.value = normalizedKind;
    }

    grid.querySelectorAll("[data-feedback-kind-option]").forEach((button) => {
      const isActive = button.getAttribute("data-feedback-kind-option") === normalizedKind;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
  }

  function initKindPickers(root = document) {
    collectKindPickers(root).forEach((grid) => {
      const hiddenInput = grid.querySelector('input[name="kind"]');
      if (grid.dataset.feedbackKindReady === "true") {
        syncKindPicker(grid, hiddenInput?.value || grid.dataset.feedbackDefaultKind || "issue");
        return;
      }

      grid.dataset.feedbackKindReady = "true";
      syncKindPicker(grid, hiddenInput?.value || grid.dataset.feedbackDefaultKind || "issue");

      grid.querySelectorAll("[data-feedback-kind-option]").forEach((button) => {
        button.addEventListener("click", () => {
          syncKindPicker(grid, button.getAttribute("data-feedback-kind-option"));
        });
      });
    });
  }

  function readImageAsDataUrl(file, maxDim = 1280, quality = 0.72) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || "").startsWith("image/")) {
        reject(new Error("Only image files are supported."));
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        reject(new Error("Image must be under 8 MB."));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image."));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(String(reader.result || ""));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = () => reject(new Error("Could not decode image."));
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  async function submitFeedback(payload = {}) {
    const config = getSupabaseConfig();
    if (!config.url || !config.anonKey) {
      throw new Error("Feedback service is not configured.");
    }

    const message = String(payload.message || "").trim();
    if (!message) {
      throw new Error("Please write your feedback before sending.");
    }

    const kindHint = String(payload.kind || "issue").trim().toLowerCase();
    if (kindHint === "issue" && window.MaxcrenErrorReporting?.isNonReportableMessage?.(message)) {
      return { ok: true, ignored: true };
    }

    if (message.length > 5000) {
      throw new Error("Feedback message is too long. Please keep it under 5,000 characters.");
    }

    if (isRateLimited()) {
      throw new Error("You've sent several feedback messages in a short time. Please wait a moment before sending more.");
    }

    const imageFiles = Array.isArray(payload.images)
      ? payload.images.filter(Boolean).slice(0, 2)
      : [];
    const imageDataUrls = [];
    for (const file of imageFiles) {
      // eslint-disable-next-line no-await-in-loop
      const dataUrl = await readImageAsDataUrl(file);
      if (dataUrl && dataUrl.length < 900_000) imageDataUrls.push(dataUrl);
    }

    let pathTrail = "";
    try { pathTrail = sessionStorage.getItem("maxcren_path_trail") || ""; } catch (_) { /* ignore */ }

    let storageKeys = "";
    try {
      storageKeys = Object.keys(localStorage || {})
        .filter((k) => /maxcren|sb-|supabase|form-memory/i.test(k))
        .slice(0, 20)
        .join(", ");
    } catch (_) { /* ignore */ }

    let pendingPaymentId = "";
    try {
      pendingPaymentId = sessionStorage.getItem("maxcren_pending_payment_request_id") || "";
    } catch (_) { /* ignore */ }

    let consoleHints = "";
    try {
      consoleHints = String(window.__MAXCREN_LAST_ERRORS__ || []).slice(0, 3).join(" || ");
    } catch (_) { /* ignore */ }

    const params = new URLSearchParams(window.location.search);
    const autoContext = {
      viewport: `${window.innerWidth || 0}x${window.innerHeight || 0}`,
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      dpr: String(window.devicePixelRatio || 1),
      path: String(window.location.pathname || ""),
      search: String(window.location.search || ""),
      hash: String(window.location.hash || ""),
      full_url: String(window.location.href || ""),
      referrer: String(document.referrer || ""),
      timestamp: new Date().toISOString(),
      online: typeof navigator.onLine === "boolean" ? navigator.onLine : null,
      connection: String(navigator.connection?.effectiveType || ""),
      last_click: String(document.body?.dataset?.lastUiAction || ""),
      click_trail: String(document.body?.dataset?.clickTrail || ""),
      last_interaction_at: String(document.body?.dataset?.lastInteractionAt || ""),
      active_element: String(document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName || ""),
      scroll: `${window.scrollX || 0},${window.scrollY || 0}`,
      path_trail: pathTrail || String(document.body?.dataset?.pathTrail || ""),
      form_step: String(document.querySelector("[data-mixing-step].is-active, .intake-step.is-active, .step-panel.is-active h3, [data-copyright-step].is-active h3")?.textContent || "").trim().slice(0, 160),
      selected_plan: String(document.getElementById("selected-plan-input")?.value || params.get("plan") || ""),
      request_id_param: String(params.get("request_id") || params.get("draft_id") || params.get("id") || ""),
      checkout_session_id: String(params.get("checkout_session_id") || ""),
      from_preview: String(params.get("from_preview") || ""),
      preview_token: String(params.get("t") || "").slice(0, 12),
      pending_payment_session_id: pendingPaymentId,
      authed: String(document.body?.dataset?.authed || ""),
      status_pill: String(document.getElementById("payment-status-pill")?.textContent || "").trim().slice(0, 80),
      visible_banner: String(document.querySelector(".banner, .feedback.error, #payment-banner, #admin-feedback, #payment-pending-banner.is-visible")?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 280),
      console_hints: consoleHints.slice(0, 400),
      storage_keys: storageKeys,
      language: String(navigator.language || ""),
      timezone: String(Intl.DateTimeFormat().resolvedOptions().timeZone || ""),
      build_hint: String(document.documentElement?.dataset?.build || document.querySelector("meta[name='build']")?.content || ""),
    };

    const requestBody = {
      kind: normalizeKind(payload.kind),
      source: String(payload.source || document.title || "").trim(),
      page: String(payload.page || window.location.pathname || "").trim(),
      url: String(payload.url || window.location.href || "").trim(),
      title: String(payload.title || document.title || "").trim(),
      message,
      report_context: {
        ...autoContext,
        ...(payload.reportContext && typeof payload.reportContext === "object" ? payload.reportContext : {}),
        ...(imageDataUrls.length ? { images: imageDataUrls, image_count: imageDataUrls.length } : {}),
      },
      browser_language: String(payload.browserLanguage || navigator.language || "").trim(),
      user_agent: String(payload.userAgent || navigator.userAgent || "").trim(),
    };

    const headers = {
      "Content-Type": "application/json",
      apikey: config.anonKey,
    };

    const accessToken = getStoredAccessToken(config.url);
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    const edgeFunctionUrl = `${config.url}/functions/v1/submit-feedback`;
    const fetchOptions = { method: "POST", headers, body: JSON.stringify(requestBody) };

    let response;
    try {
      response = await fetch(edgeFunctionUrl, fetchOptions);
    } catch (networkErr) {
      // Network-level failure (CORS, offline, edge function cold start).
      // Wait 1.5 s and try once more before surfacing the error.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      response = await fetch(edgeFunctionUrl, fetchOptions);
    }

    const responseBody = await response.json().catch(() => ({}));

    if (!response.ok || responseBody?.ok === false) {
      throw new Error(String(responseBody?.error || "Unable to send feedback right now."));
    }

    submissionTimestamps.push(Date.now());
    return responseBody;
  }

  // Capture a few recent console errors for the next feedback payload
  try {
    if (!window.__MAXCREN_LAST_ERRORS__) window.__MAXCREN_LAST_ERRORS__ = [];
    const pushErr = (msg) => {
      try {
        const list = window.__MAXCREN_LAST_ERRORS__;
        list.unshift(String(msg || "").slice(0, 200));
        window.__MAXCREN_LAST_ERRORS__ = list.slice(0, 5);
      } catch (_) { /* ignore */ }
    };
    window.addEventListener("error", (ev) => {
      pushErr(ev?.message || ev?.error?.message || "window.error");
    });
    window.addEventListener("unhandledrejection", (ev) => {
      const r = ev?.reason;
      pushErr(r?.message || String(r || "unhandledrejection"));
    });
  } catch (_) { /* ignore */ }

  window.MaxcrenFeedback = {
    ensureStyles,
    initKindPickers,
    submitFeedback,
    readImageAsDataUrl,
    getShortcutLabel,
  };

  // Capture click trail for richer error/feedback debugging
  const clickTrail = [];
  document.addEventListener("click", (event) => {
    const target = event.target instanceof Element
      ? event.target.closest("button, a, [role='button'], input[type='submit'], input[type='checkbox'], select, label, .intake-plan-card, .step-tab")
      : null;
    if (!target || !document.body) return;
    if (target.closest(".error-report-trigger")) return;
    const text = (
      target.getAttribute("aria-label")
      || target.getAttribute("data-plan")
      || target.getAttribute("data-mixing-step-tab")
      || target.id
      || target.textContent
      || target.tagName
      || ""
    ).replace(/\s+/g, " ").trim();
    if (/^report error$/i.test(text)) return;
    const cls = String(target.className || "")
      .split(/\s+/)
      .filter((name) => /open-|upload-|source|deliverable|btn|button/i.test(name))
      .slice(0, 2)
      .join(" ");
    const label = [text, cls].filter(Boolean).join(" · ").slice(0, 120);
    if (!label) return;
    const step = `${new Date().toISOString().slice(11, 19)} ${label}`;
    clickTrail.push(step);
    while (clickTrail.length > 12) clickTrail.shift();
    document.body.dataset.lastUiAction = label;
    document.body.dataset.lastInteractionAt = new Date().toISOString();
    document.body.dataset.clickTrail = clickTrail.join(" → ");
  }, true);

  // Path breadcrumbs: record major navigations within SPA-ish flows
  try {
    const pathKey = `${location.pathname}${location.search}${location.hash}`;
    const prev = sessionStorage.getItem("maxcren_path_trail") || "";
    const next = prev ? `${prev} → ${pathKey}` : pathKey;
    const clipped = next.length > 500 ? next.slice(-500) : next;
    sessionStorage.setItem("maxcren_path_trail", clipped);
    if (document.body) document.body.dataset.pathTrail = clipped;
  } catch (_) { /* ignore */ }

  ensureStyles();
  initKindPickers();
  document.addEventListener("DOMContentLoaded", () => {
    ensureStyles();
    initKindPickers();
  });
})();
