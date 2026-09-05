import { renderFeedbackMessage } from "./error-reporting.js?v=20260829a";

document.addEventListener("DOMContentLoaded", () => {
  const t = (key, fallback, vars) => window.i18n?.t(key, fallback, vars) || fallback;
  const newsletterForm = document.getElementById("footer-newsletter-form");
  const emailInput = document.getElementById("footer-newsletter-email");
  const submitBtn = document.getElementById("footer-newsletter-submit");
  const messageDiv = document.getElementById("footer-newsletter-message");

  if (!newsletterForm || !emailInput || !submitBtn || !messageDiv) return;

  messageDiv.setAttribute("role", "status");
  messageDiv.setAttribute("aria-live", "polite");
  messageDiv.setAttribute("aria-atomic", "true");
  messageDiv.hidden = true;

  let inFlight = false;
  let messageTimeoutId = null;
  const SUBSCRIBED_EMAILS_STORAGE_KEY = "maxcren:newsletter-known-subscribers";

  function getKnownSubscribedEmails() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SUBSCRIBED_EMAILS_STORAGE_KEY) || "[]");
      return Array.isArray(parsed)
        ? parsed.map((value) => String(value || "").trim().toLowerCase()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }

  function rememberSubscribedEmail(email) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    if (!normalizedEmail) {
      return;
    }

    const knownEmails = new Set(getKnownSubscribedEmails());
    knownEmails.add(normalizedEmail);

    try {
      const capped = Array.from(knownEmails).slice(-1000);
      localStorage.setItem(SUBSCRIBED_EMAILS_STORAGE_KEY, JSON.stringify(capped));
    } catch {
      // Ignore localStorage failures.
    }
  }

  function isKnownSubscribedEmail(email) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    return normalizedEmail ? getKnownSubscribedEmails().includes(normalizedEmail) : false;
  }

  function applyMessageStyles(type) {
    const isSuccess = type === "success";
    messageDiv.style.padding = "0.85rem 0.95rem";
    messageDiv.style.borderRadius = "10px";
    messageDiv.style.lineHeight = "1.45";
    messageDiv.style.border = isSuccess
      ? "1px solid rgba(44, 212, 166, 0.45)"
      : "1px solid rgba(255, 109, 121, 0.45)";
    messageDiv.style.background = isSuccess
      ? "rgba(44, 212, 166, 0.12)"
      : "rgba(255, 109, 121, 0.12)";
    messageDiv.style.color = isSuccess ? "#cbffef" : "#ffd6db";
  }

  function showMessage(text, type, { autoHideMs = type === "error" ? 8000 : 0, reportable = "auto" } = {}) {
    if (messageTimeoutId) {
      window.clearTimeout(messageTimeoutId);
    }

    messageDiv.className = `newsletter-message ${type}`;
    applyMessageStyles(type);
    renderFeedbackMessage(messageDiv, text, {
      isError: type === "error",
      reportable,
      source: "Footer newsletter",
    });
    messageDiv.style.display = "block";
    messageDiv.hidden = false;

    if (autoHideMs > 0) {
      messageTimeoutId = window.setTimeout(() => {
        hideMessage();
      }, autoHideMs);
    }
  }

  function hideMessage() {
    if (messageTimeoutId) {
      window.clearTimeout(messageTimeoutId);
      messageTimeoutId = null;
    }

    messageDiv.style.display = "none";
    messageDiv.hidden = true;
  }

  function setEmailValidity(message) {
    emailInput.setCustomValidity(message);
    emailInput.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function validateEmailInput({ showFeedback = false } = {}) {
    const normalizedEmail = String(emailInput.value || "").trim().toLowerCase();
    emailInput.value = normalizedEmail;

    if (!normalizedEmail) {
      const emptyEmailMessage = t("newsletter.validation.enter_email", "Enter an email address to subscribe.");
      setEmailValidity(emptyEmailMessage);
      if (showFeedback) {
        showMessage(emptyEmailMessage, "error", { reportable: false });
      }
      return false;
    }

    setEmailValidity("");

    if (!emailInput.checkValidity()) {
      setEmailValidity(t("newsletter.validation.invalid_email", "Enter a valid email address."));
      if (showFeedback) {
        showMessage(
          t("newsletter.validation.invalid_email_feedback", "Enter a valid email address before subscribing."),
          "error",
          { reportable: false }
        );
      }
      return false;
    }

    setEmailValidity("");
    hideMessage();
    return true;
  }

  emailInput.addEventListener("input", () => {
    if (!String(emailInput.value || "").trim()) {
      setEmailValidity("");
      hideMessage();
      return;
    }

    validateEmailInput();
  });

  emailInput.addEventListener("blur", () => {
    if (String(emailInput.value || "").trim()) {
      validateEmailInput({ showFeedback: true });
    }
  });

  emailInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!inFlight) {
        newsletterForm.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }
    }
  });

  newsletterForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (inFlight) return;

    if (!validateEmailInput({ showFeedback: true })) {
      emailInput.reportValidity();
      emailInput.focus();
      return;
    }

    const email = emailInput.value;

    inFlight = true;
    submitBtn.disabled = true;
    const idleLabel = submitBtn.textContent;
    submitBtn.textContent = t("newsletter.status.subscribing", "Subscribing...");

    try {
      const {
        getSession,
        getNewsletterSubscription,
        setNewsletterSubscription,
        subscribeNewsletterAnonymous,
      } = await import("./supabase-client.js");

      const session = await getSession().catch(() => null);
      if (session?.user?.id && session.user.email?.toLowerCase() === email) {
        const subscriptionRecord = await getNewsletterSubscription(session.user.id).catch(() => null);
        if (subscriptionRecord?.subscribed) {
          rememberSubscribedEmail(email);
          newsletterForm.reset();
          showMessage(
            t("newsletter.status.already_subscribed", "You are already subscribed to newsletter updates with this email."),
            "success"
          );
          return;
        }
      }

      if (isKnownSubscribedEmail(email)) {
        newsletterForm.reset();
        showMessage(
          t("newsletter.status.already_subscribed", "You are already subscribed to newsletter updates with this email."),
          "success"
        );
        return;
      }

      await subscribeNewsletterAnonymous(email);
      rememberSubscribedEmail(email);

      try {
        if (session?.user && session.user.email && session.user.email.toLowerCase() === email) {
          await setNewsletterSubscription(true);
        }
      } catch {
        // Keep anonymous subscription success even if account sync is unavailable.
      }

      newsletterForm.reset();
      showMessage(t("newsletter.status.subscribed", "Subscribed. Your email has been added to newsletter updates."), "success");
    } catch (error) {
      const fallbackMessage = t(
        "newsletter.status.error",
        "We couldn't subscribe that email right now. Double-check the address and try again."
      );

      showMessage(
        fallbackMessage,
        "error",
        { reportable: false }
      );
    } finally {
      inFlight = false;
      submitBtn.disabled = false;
      submitBtn.textContent = idleLabel;
    }
  });
});
