(function () {
  "use strict";

  const feedbackTriggers = Array.from(
    document.querySelectorAll("#footer-feedback, [data-feedback-trigger='footer']")
  );
  if (!feedbackTriggers.length) return;

  function isApplePlatform() {
    const platform = navigator.userAgentData?.platform || navigator.platform || "";
    const userAgent = navigator.userAgent || "";
    return /mac|iphone|ipad|ipod/i.test(`${platform} ${userAgent}`);
  }

  const submitShortcutLabel = isApplePlatform() ? "⌘ + Return" : "Ctrl + Enter";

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
        background: linear-gradient(150deg, #121722 0%, #0b0f17 56%, #0a0f1a 100%);
        box-shadow: 0 30px 90px rgba(0, 0, 0, 0.62);
        padding: 16px;
      }

      .footer-feedback-panel textarea {
        width: 100%;
        min-height: 120px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 12px;
        background: rgba(7, 10, 16, 0.86);
        color: #dbe5ff;
        resize: vertical;
        padding: 14px;
        line-height: 1.45;
        font-size: 0.95rem;
        outline: none;
      }

      .footer-feedback-panel textarea:focus {
        border-color: rgba(255, 70, 70, 0.5);
        box-shadow: 0 0 0 3px rgba(255, 80, 80, 0.12);
      }

      .footer-feedback-row {
        margin-top: 12px;
        display: flex;
        gap: 12px;
        align-items: center;
        justify-content: space-between;
      }

      .footer-feedback-hint {
        color: var(--text-soft, #b6bfd6);
        font-size: 0.92rem;
      }

      .footer-feedback-hint a {
        color: #6aa4ff;
        text-decoration: none;
      }

      .footer-feedback-hint a:hover {
        text-decoration: underline;
      }

      .footer-feedback-submit {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        border: 0;
        border-radius: 999px;
        padding: 8px 14px;
        background: linear-gradient(90deg, #e5e7eb 0%, #d1d5db 100%);
        color: #0f172a;
        font-weight: 700;
        cursor: pointer;
      }

      .footer-feedback-submit:disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .footer-feedback-keys {
        padding: 1px 8px;
        border-radius: 999px;
        font-size: 0.77rem;
        letter-spacing: 0.02em;
        background: rgba(15, 23, 42, 0.15);
        color: #1f2937;
      }

      @media (max-width: 640px) {
        .footer-feedback-row {
          flex-direction: column;
          align-items: flex-start;
        }

        .footer-feedback-submit {
          width: 100%;
          justify-content: center;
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
    <form class="footer-feedback-panel" id="footer-feedback-form" name="footer-feedback" method="POST" data-netlify="true" netlify-honeypot="bot-field">
      <input type="hidden" name="form-name" value="footer-feedback">
      <input type="hidden" name="bot-field">
      <input type="hidden" name="page" value="${window.location.pathname}">
      <textarea name="message" placeholder="Have an idea to improve this page or improve Maxcren? Tell the Maxcren team" required></textarea>
      <div class="footer-feedback-row">
        <div class="footer-feedback-hint">Need help? <a href="mailto:support@maxcren.com?subject=Support%20Inquiry">Contact us</a> or <a href="FAQ">see docs</a>.</div>
        <button type="submit" class="footer-feedback-submit">
          <span class="translate" data-key="feedback_send">Send</span>
          <span class="footer-feedback-keys">${submitShortcutLabel}</span>
        </button>
      </div>
    </form>
  `;

  const form = modal.querySelector("#footer-feedback-form");
  const textarea = form ? form.querySelector("textarea[name='message']") : null;
  const submitButton = form ? form.querySelector("button[type='submit']") : null;
  const hint = modal.querySelector(".footer-feedback-hint");

  if (!form || !textarea || !submitButton || !hint) return;

  const defaultHint = hint.innerHTML;

  function setSubmitState() {
    submitButton.disabled = textarea.value.trim().length === 0;
  }

  function openComposer() {
    modal.classList.add("active");
    setSubmitState();
    setTimeout(function () {
      textarea.focus();
    }, 10);
  }

  function closeComposer() {
    modal.classList.remove("active");
  }

  function encodeForm(data) {
    return new URLSearchParams(data).toString();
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

    try {
      const formData = new FormData(form);
      await fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: encodeForm(formData),
      });

      textarea.value = "";
      hint.textContent = "Thanks for the feedback.";
      setSubmitState();

      setTimeout(function () {
        hint.innerHTML = defaultHint;
        closeComposer();
      }, 1200);
    } catch (_error) {
      hint.textContent = "Unable to send right now. Please try again.";
      setSubmitState();
    }
  });

  setSubmitState();
})();
