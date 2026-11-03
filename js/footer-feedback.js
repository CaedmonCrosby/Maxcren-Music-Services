(function () {
  "use strict";

  function ensureFeedbackApi() {
    if (window.MaxcrenFeedback?.submitFeedback) {
      return Promise.resolve(window.MaxcrenFeedback);
    }

    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-maxcren-feedback-loader="1"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(window.MaxcrenFeedback), { once: true });
        existing.addEventListener("error", () => reject(new Error("Feedback service is unavailable.")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "/js/feedback-core.js?v=20260906a";
      script.dataset.maxcrenFeedbackLoader = "1";
      script.onload = () => window.MaxcrenFeedback?.submitFeedback
        ? resolve(window.MaxcrenFeedback)
        : reject(new Error("Feedback service is unavailable."));
      script.onerror = () => reject(new Error("Feedback service is unavailable."));
      document.head.appendChild(script);
    });
  }

  window.MaxcrenFeedback?.ensureStyles?.();

  const feedbackTriggers = Array.from(
    document.querySelectorAll("#footer-feedback, [data-feedback-trigger='footer']")
  );
  if (!feedbackTriggers.length) return;

  const submitShortcutLabel = window.MaxcrenFeedback?.getShortcutLabel?.() || "Ctrl + Enter";

  const styleId = "footer-feedback-style";
  if (!document.getElementById(styleId)) {
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      .footer-feedback-modal {
        display: none;
        position: fixed;
        inset: 0;
        z-index: 12000;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(4, 6, 12, 0.78);
        backdrop-filter: blur(7px);
      }

      .footer-feedback-modal.active {
        display: flex;
      }

      .footer-feedback-panel {
        width: min(560px, 100%);
        border-radius: 16px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: linear-gradient(150deg, #0f0f0f 0%, #0f0f0f 56%, #0f0f0f 100%);
        box-shadow: 0 30px 90px rgba(0, 0, 0, 0.62);
        padding: 16px;
      }

      .footer-feedback-title {
        margin: 0 0 12px;
        font-size: 1.15rem;
        color: #e0e0e0;
      }

      .footer-feedback-panel textarea {
        width: 100%;
        min-height: 120px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 8px;
        background: rgba(7, 10, 16, 0.86);
        color: #e0e0e0;
        resize: vertical;
        padding: 14px;
        line-height: 1.45;
        font-size: 0.95rem;
        outline: none;
        margin-top: 12px;
      }

      .footer-feedback-panel textarea:focus {
        border-color: rgba(255, 70, 70, 0.5);
        box-shadow: 0 0 0 3px rgba(255, 80, 80, 0.12);
      }

      .footer-feedback-row {
        margin-top: 12px;
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        align-items: center;
        justify-content: space-between;
      }

      .footer-feedback-hint {
        color: var(--text-soft, #a0a0a0);
        font-size: 0.92rem;
      }

      .footer-feedback-submit {
        display: inline-flex;
        align-items: center;
        flex: 0 0 auto;
        gap: 10px;
        white-space: nowrap;
        line-height: 1;
        border: 0;
        border-radius: 999px;
        padding: 8px 14px;
        background: linear-gradient(90deg, #e0e0e0 0%, #e0e0e0 100%);
        color: #0f0f0f;
        font-weight: 700;
        cursor: pointer;
        margin-left: auto;
      }

      .footer-feedback-submit:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .footer-feedback-keys {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        box-sizing: border-box;
        white-space: nowrap;
        line-height: 1;
        padding: 0.22em 1.15em;
        border-radius: 999px;
        font-size: 0.72rem;
        font-weight: 600;
        letter-spacing: 0;
        background: rgba(15, 23, 42, 0.15);
        color: #0f0f0f;
      }

      .footer-feedback-status {
        min-height: 1.25rem;
        margin: 10px 0 0;
        color: #e0e0e0;
        font-size: 0.9rem;
      }

      .footer-feedback-status.error {
        color: #ff6b6b;
      }

      @media (max-width: 640px) {
        .footer-feedback-row {
          flex-direction: column;
          align-items: stretch;
          gap: 10px;
        }

        .footer-feedback-hint {
          font-size: 0.82rem;
          line-height: 1.4;
        }

        .footer-feedback-submit {
          width: auto;
          align-self: flex-end;
          justify-content: center;
          min-height: 40px;
          padding: 7px 16px;
          font-size: 0.88rem;
          border-radius: 999px;
          box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
        }

        .footer-feedback-keys {
          display: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  const existingModal =
    document.getElementById("feedbackModal") ||
    document.getElementById("feedback-modal") ||
    document.querySelector(".feedback-modal");

  const modal = existingModal || document.createElement("div");
  modal.classList.add("feedback-modal", "footer-feedback-modal");
  if (!modal.id) modal.id = "feedbackModal";

  if (!existingModal) {
    document.body.appendChild(modal);
  }

  modal.innerHTML = `
    <form class="footer-feedback-panel" id="footer-feedback-form" novalidate>
      <h3 class="footer-feedback-title">What would you like to share?</h3>
      <div class="feedback-kind-grid" data-feedback-kind-grid data-feedback-default-kind="issue" aria-label="Feedback type" role="radiogroup">
        <input type="hidden" name="kind" value="issue">
        <button type="button" class="feedback-kind-card is-active" data-feedback-kind-option="issue" aria-pressed="true">
          <span class="feedback-kind-label">Issue</span>
          <span class="feedback-kind-description">Something is broken, confusing, or not lining up.</span>
        </button>
        <button type="button" class="feedback-kind-card" data-feedback-kind-option="idea" aria-pressed="false">
          <span class="feedback-kind-label">Idea</span>
          <span class="feedback-kind-description">A suggestion to improve this page or Maxcren overall.</span>
        </button>
      </div>
      <textarea name="message" placeholder="Tell us what happened or what you want improved." required></textarea>
      <div class="footer-feedback-row">
        <div class="footer-feedback-hint">Choose issue for something broken and idea for a feature or improvement.</div>
        <label style="display:block;font-size:0.8rem;color:var(--text-soft,#a0a0a0);margin:0.35rem 0 0.5rem;">
          Optional screenshot (max 2 images)
          <input type="file" name="feedback-images" accept="image/*" multiple style="display:block;margin-top:0.35rem;font-size:0.8rem;">
        </label>
        <button type="submit" class="footer-feedback-submit">
          <span>Send feedback</span>
          <span class="footer-feedback-keys">${submitShortcutLabel}</span>
        </button>
      </div>
      <p class="footer-feedback-status" role="status"></p>
    </form>
  `;

  const form = modal.querySelector("#footer-feedback-form");
  const textarea = form ? form.querySelector("textarea[name='message']") : null;
  const submitButton = form ? form.querySelector("button[type='submit']") : null;
  const imageInput = form ? form.querySelector("input[name='feedback-images']") : null;
  const hint = modal.querySelector(".footer-feedback-hint");
  const status = modal.querySelector(".footer-feedback-status");

  if (!form || !textarea || !submitButton || !hint || !status) return;

  window.MaxcrenFeedback?.initKindPickers?.(form);
  const defaultHint = hint.innerHTML;

  function setSubmitState() {
    submitButton.disabled = textarea.value.trim().length === 0;
  }

  function openComposer() {
    modal.classList.add("active");
    try {
      window.MaxcrenScrollLock?.lock?.();
      window.MaxcrenScrollLock?.trapOverlay?.(modal);
    } catch {
      /* scroll-lock optional until module loads */
    }
    // Prefer the shared ES module when available (loads once, then caches)
    if (!window.MaxcrenScrollLock) {
      // Absolute path: classic scripts resolve dynamic import relative to the document URL
      import("/js/scroll-lock.js")
        .then((mod) => {
          if (modal.classList.contains("active")) {
            mod.lockBodyScroll();
            mod.trapOverlayScroll(modal);
          }
        })
        .catch(() => {});
    }
    setSubmitState();
    setTimeout(function () {
      textarea.focus();
    }, 10);
  }

  function closeComposer() {
    modal.classList.remove("active");
    try {
      window.MaxcrenScrollLock?.unlock?.();
    } catch {
      /* ignore */
    }
  }

  feedbackTriggers.forEach((feedbackTrigger) => {
    feedbackTrigger.addEventListener("click", function (event) {
      event.preventDefault();
      openComposer();
    });
  });

  textarea.addEventListener("input", setSubmitState);
  textarea.addEventListener("keydown", function (event) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  modal.addEventListener("click", function (event) {
    if (event.target === modal) {
      closeComposer();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && modal.classList.contains("active")) {
      closeComposer();
    }
  });

  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    const message = textarea.value.trim();
    if (!message) {
      setSubmitState();
      return;
    }

    submitButton.disabled = true;
    hint.textContent = "Sending...";
    status.textContent = "";
    status.classList.remove("error");

    try {
      const formData = new FormData(form);
      const images = imageInput?.files ? Array.from(imageInput.files).slice(0, 2) : [];
      const feedbackApi = await ensureFeedbackApi();
      await feedbackApi.submitFeedback({
        kind: formData.get("kind"),
        message,
        source: document.title || "Footer feedback",
        page: window.location.pathname,
        images,
      });

      textarea.value = "";
      if (imageInput) imageInput.value = "";
      const kindField = form.querySelector('input[name="kind"]');
      if (kindField) {
        kindField.value = "issue";
      }
      window.MaxcrenFeedback?.initKindPickers?.(form);
      hint.textContent = "Thanks for the feedback.";
      status.textContent = "Saved.";
      setSubmitState();

      setTimeout(function () {
        hint.innerHTML = defaultHint;
        status.textContent = "";
        closeComposer();
      }, 1200);
    } catch (error) {
      hint.innerHTML = defaultHint;
      status.textContent = error?.message || "Unable to send right now. Please try again.";
      status.classList.add("error");
      setSubmitState();
    }
  });

  setSubmitState();
})();
