import { renderFeedbackMessage } from "./error-reporting.js?v=20260829a";

// Email signup forms:
// - the footer form (newsletter + new articles)
// - "Get new articles by email" boxes: <form data-email-signup="articles">
// Both call the email-subscribe Edge Function. Signed-out visitors get one
// confirmation email; nothing is turned on until they click its link.
//
// site-chrome.js replaces the footer on DOMContentLoaded, after this module
// has already run, and CSP blocks the form's inline onsubmit. Listen on
// document so a replaced form still subscribes instead of reloading the page.

const t = (key, fallback, vars) => window.i18n?.t(key, fallback, vars) || fallback;
const busy = new WeakSet();
const hideTimers = new WeakMap();
const ATTRIBUTION_KEY = "mx_attribution";

function landingAttribution() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ATTRIBUTION_KEY) || "null");
    if (saved) return saved;
    const params = new URLSearchParams(location.search);
    const first = {
      referrer: document.referrer || "",
      utm_source: params.get("utm_source") || "",
      utm_medium: params.get("utm_medium") || "",
      utm_campaign: params.get("utm_campaign") || "",
    };
    sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(first));
    return first;
  } catch {
    return {};
  }
}

landingAttribution();

function kindOf(form) {
  if (!(form instanceof HTMLFormElement)) return "";
  if (form.id === "footer-newsletter-form") return "footer";
  if (form.matches("form[data-email-signup]")) return "article";
  return "";
}

function partsOf(form, kind) {
  const input = form.querySelector('input[type="email"]');
  const nameInput = form.querySelector('input[name="first_name"]');
  const button = form.querySelector('button[type="submit"]');
  if (!input || !button) return null;

  if (kind === "footer") {
    const message = form.parentElement?.querySelector("#footer-newsletter-message");
    if (!message) return null;
    return {
      input,
      nameInput,
      button,
      message,
      lists: ["newsletter", "articles"],
      source: "footer",
    };
  }

  const message = form.parentElement?.querySelector(".email-signup-message");
  if (!message) return null;
  const lists = String(form.dataset.emailSignup || "articles")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return { input, nameInput, button, message, lists, source: "article" };
}

function hide(message) {
  const existing = hideTimers.get(message);
  if (existing) window.clearTimeout(existing);
  hideTimers.delete(message);
  message.hidden = true;
  message.style.display = "none";
}

function show(message, text, type, kind) {
  const existing = hideTimers.get(message);
  if (existing) window.clearTimeout(existing);
  hideTimers.delete(message);

  if (kind === "footer") {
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
  } else {
    message.className = `email-signup-message ${type}`;
    message.textContent = text;
    message.style.display = "";
    message.hidden = false;
  }

  message.setAttribute("role", "status");
  message.setAttribute("aria-live", "polite");
  message.setAttribute("aria-atomic", "true");
  if (type === "error") {
    hideTimers.set(message, window.setTimeout(() => hide(message), 8000));
  }
}

function setValidity(input, text) {
  input.setCustomValidity(text);
  input.setAttribute("aria-invalid", text ? "true" : "false");
}

function validate(input, message, kind, { showFeedback = false } = {}) {
  const email = String(input.value || "").trim().toLowerCase();
  input.value = email;
  if (!email) {
    const text = t("newsletter.validation.enter_email", "Enter an email address to subscribe.");
    setValidity(input, text);
    if (showFeedback) show(message, text, "error", kind);
    return false;
  }
  setValidity(input, "");
  if (!input.checkValidity()) {
    setValidity(input, t("newsletter.validation.invalid_email", "Enter a valid email address."));
    if (showFeedback) {
      show(
        message,
        t("newsletter.validation.invalid_email_feedback", "Enter a valid email address before subscribing."),
        "error",
        kind
      );
    }
    return false;
  }
  setValidity(input, "");
  hide(message);
  return true;
}

const FIRST_NAME_MAX = 50;

function validateName(nameInput, message, kind, { showFeedback = false } = {}) {
  if (!nameInput) return true;
  const name = String(nameInput.value || "").trim().slice(0, FIRST_NAME_MAX);
  nameInput.value = name;
  if (!name) {
    const text = t("newsletter.validation.enter_first_name", "Enter your first name to subscribe.");
    setValidity(nameInput, text);
    if (showFeedback) show(message, text, "error", kind);
    return false;
  }
  setValidity(nameInput, "");
  return true;
}

async function submitForm(form, kind) {
  const parts = partsOf(form, kind);
  if (!parts) return;
  const { input, nameInput, button, message, lists, source } = parts;
  if (busy.has(form)) return;
  if (!validateName(nameInput, message, kind, { showFeedback: true })) {
    nameInput.focus();
    return;
  }
  if (!validate(input, message, kind, { showFeedback: true })) {
    input.focus();
    return;
  }

  busy.add(form);
  button.disabled = true;
  const idleLabel = button.textContent;
  button.textContent = t("newsletter.status.subscribing", "Subscribing...");

  try {
    const { emailSubscribe } = await import("./supabase-client.js?v=20261026b");
    const result = await emailSubscribe(input.value, lists, source, nameInput?.value || "", {
      ...landingAttribution(),
      signup_path: location.pathname,
    });
    form.reset();
    if (result?.status === "subscribed") {
      show(message, t("email_signup.subscribed", "You're subscribed. You can change this in Account settings."), "success", kind);
    } else {
      show(message, t("email_signup.pending", "Check your inbox. Click the link in the email from Maxcren to confirm."), "success", kind);
    }
  } catch (error) {
    const text = String(error?.message || "");
    show(
      message,
      /too many/i.test(text)
        ? text
        : t("newsletter.status.error", "We couldn't subscribe that email right now. Double-check the address and try again."),
      "error",
      kind
    );
  } finally {
    busy.delete(form);
    button.disabled = false;
    button.textContent = idleLabel;
  }
}

document.addEventListener("submit", (event) => {
  const form = event.target;
  const kind = kindOf(form);
  if (!kind) return;
  event.preventDefault();
  void submitForm(form, kind);
}, true);

document.addEventListener("input", (event) => {
  const input = event.target;
  if (input instanceof HTMLInputElement && input.name === "first_name") {
    const kind = kindOf(input.form);
    if (!kind) return;
    const parts = partsOf(input.form, kind);
    if (parts && parts.nameInput === input && String(input.value || "").trim()) {
      setValidity(input, "");
      hide(parts.message);
    }
    return;
  }
  if (!(input instanceof HTMLInputElement) || input.type !== "email") return;
  const form = input.form;
  const kind = kindOf(form);
  if (!kind) return;
  const parts = partsOf(form, kind);
  if (!parts || parts.input !== input) return;
  if (!String(input.value || "").trim()) {
    setValidity(input, "");
    hide(parts.message);
    return;
  }
  validate(input, parts.message, kind);
}, true);
