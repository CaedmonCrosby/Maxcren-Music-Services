document.addEventListener("DOMContentLoaded", () => {
  const t = (key, fallback, vars) => window.i18n?.t(key, fallback, vars) || fallback;
  const newsletterForm = document.getElementById("footer-newsletter-form");
  const emailInput = document.getElementById("footer-newsletter-email");
  const submitBtn = document.getElementById("footer-newsletter-submit");
  const messageDiv = document.getElementById("footer-newsletter-message");

  if (!newsletterForm || !emailInput || !submitBtn || !messageDiv) return;

  let inFlight = false;
  let messageTimeoutId = null;

  function showMessage(text, type) {
    if (messageTimeoutId) {
      window.clearTimeout(messageTimeoutId);
    }

    messageDiv.textContent = text;
    messageDiv.className = `newsletter-message ${type}`;
    messageDiv.style.display = "block";
    messageTimeoutId = window.setTimeout(() => {
      messageDiv.style.display = "none";
      messageTimeoutId = null;
    }, 5500);
  }

  function hideMessage() {
    if (messageTimeoutId) {
      window.clearTimeout(messageTimeoutId);
      messageTimeoutId = null;
    }

    messageDiv.style.display = "none";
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
        showMessage(emptyEmailMessage, "error");
      }
      return false;
    }

    setEmailValidity("");

    if (!emailInput.checkValidity()) {
      setEmailValidity(t("newsletter.validation.invalid_email", "Enter a valid email address."));
      if (showFeedback) {
        showMessage(t("newsletter.validation.invalid_email_feedback", "Enter a valid email address before subscribing."), "error");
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
        setNewsletterSubscription,
        subscribeNewsletterAnonymous,
      } = await import("./supabase-client.js");

      await subscribeNewsletterAnonymous(email);

      try {
        const session = await getSession();
        if (session?.user && session.user.email && session.user.email.toLowerCase() === email) {
          await setNewsletterSubscription(true);
        }
      } catch {
        // Keep anonymous subscription success even if account sync is unavailable.
      }

      newsletterForm.reset();
      showMessage(t("newsletter.status.subscribed", "Subscribed. Your email has been added to newsletter updates."), "success");
    } catch (error) {
      showMessage(error.message || t("newsletter.status.error", "Unable to subscribe right now. Please try again."), "error");
    } finally {
      inFlight = false;
      submitBtn.disabled = false;
      submitBtn.textContent = idleLabel;
    }
  });
});