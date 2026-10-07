import { renderFeedbackMessage } from "./error-reporting.js?v=20260829a";

// Email signup forms:
// - the footer form (newsletter + new articles)
// - "Get new articles by email" boxes: <form data-email-signup="articles">
// Both call the email-subscribe Edge Function. Signed-out visitors get one
// confirmation email; nothing is turned on until they click its link.

const t = (key, fallback, vars) => window.i18n?.t(key, fallback, vars) || fallback;

function setupSignupForm({ form, input, button, message, lists, source, renderMessage }) {
  let inFlight = false;
  let hideTimer = null;

  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");
  message.setAttribute("aria-atomic", "true");

  function show(text, type) {
    if (hideTimer) window.clearTimeout(hideTimer);
    renderMessage(text, type);
    if (type === "error") {
      hideTimer = window.setTimeout(hide, 8000);
    }
  }

  function hide() {
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = null;
    message.hidden = true;
    message.style.display = "none";
  }

  function setValidity(text) {
    input.setCustomValidity(text);
    input.setAttribute("aria-invalid", text ? "true" : "false");
  }

  function validate({ showFeedback = false } = {}) {
    const email = String(input.value || "").trim().toLowerCase();
    input.value = email;
    if (!email) {
      const text = t("newsletter.validation.enter_email", "Enter an email address to subscribe.");
      setValidity(text);
      if (showFeedback) show(text, "error");
      return false;
    }
    setValidity("");
    if (!input.checkValidity()) {
      setValidity(t("newsletter.validation.invalid_email", "Enter a valid email address."));
      if (showFeedback) {
        show(t("newsletter.validation.invalid_email_feedback", "Enter a valid email address before subscribing."), "error");
      }
      return false;
    }
    setValidity("");
    hide();
    return true;
  }

  input.addEventListener("input", () => {
    if (!String(input.value || "").trim()) {
      setValidity("");
      hide();
      return;
    }
    validate();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (inFlight) return;
    if (!validate({ showFeedback: true })) {
      input.focus();
      return;
    }

    inFlight = true;
    button.disabled = true;
    const idleLabel = button.textContent;
    button.textContent = t("newsletter.status.subscribing", "Subscribing...");

    try {
      const { emailSubscribe } = await import("./supabase-client.js?v=20261007s");
      const result = await emailSubscribe(input.value, lists, source);
      form.reset();
      if (result?.status === "subscribed") {
        show(t("email_signup.subscribed", "You're subscribed. You can change this in Account settings."), "success");
      } else {
        show(t("email_signup.pending", "Check your inbox. Click the link in the email from Maxcren to confirm."), "success");
      }
    } catch (error) {
      const text = String(error?.message || "");
      show(
        /too many/i.test(text)
          ? text
          : t("newsletter.status.error", "We couldn't subscribe that email right now. Double-check the address and try again."),
        "error"
      );
    } finally {
      inFlight = false;
      button.disabled = false;
      button.textContent = idleLabel;
    }
  });
}

function setupFooter() {
  const form = document.getElementById("footer-newsletter-form");
  const input = document.getElementById("footer-newsletter-email");
  const button = document.getElementById("footer-newsletter-submit");
  const message = document.getElementById("footer-newsletter-message");
  if (!form || !input || !button || !message) return;
  message.hidden = true;

  setupSignupForm({
    form,
    input,
    button,
    message,
    lists: ["newsletter", "articles"],
    source: "footer",
    renderMessage(text, type) {
      const isSuccess = type === "success";
      message.className = `newsletter-message ${type}`;
      message.style.padding = "12px 16px";
      message.style.borderRadius = "8px";
      message.style.lineHeight = "1.5";
      message.style.border = "1px solid #262626";
      message.style.background = "#161616";
      message.style.color = isSuccess ? "#00ff9d" : "#ff6b6b";
      renderFeedbackMessage(message, text, {
        isError: !isSuccess,
        reportable: false,
        source: "Footer newsletter",
      });
      message.style.display = "block";
      message.hidden = false;
    },
  });
}

function setupArticleBoxes() {
  document.querySelectorAll("form[data-email-signup]").forEach((form) => {
    const input = form.querySelector('input[type="email"]');
    const button = form.querySelector('button[type="submit"]');
    const message = form.parentElement?.querySelector(".email-signup-message");
    if (!input || !button || !message) return;
    const lists = String(form.dataset.emailSignup || "articles").split(",").map((s) => s.trim()).filter(Boolean);

    setupSignupForm({
      form,
      input,
      button,
      message,
      lists,
      source: "article",
      renderMessage(text, type) {
        message.className = `email-signup-message ${type}`;
        message.textContent = text;
        message.style.display = "";
        message.hidden = false;
      },
    });
  });
}

function init() {
  setupFooter();
  setupArticleBoxes();
}

// site-chrome.js rebuilds the footer on DOMContentLoaded, so wait for it.
// The homepage imports this file after "load", when that event has passed.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
