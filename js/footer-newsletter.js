document.addEventListener("DOMContentLoaded", () => {
  const newsletterForm = document.getElementById("footer-newsletter-form");
  const emailInput = document.getElementById("footer-newsletter-email");
  const submitBtn = document.getElementById("footer-newsletter-submit");
  const messageDiv = document.getElementById("footer-newsletter-message");

  if (!newsletterForm || !emailInput || !submitBtn || !messageDiv) return;

  let inFlight = false;

  function showMessage(text, type) {
    messageDiv.textContent = text;
    messageDiv.className = `newsletter-message ${type}`;
    messageDiv.style.display = "block";
    window.setTimeout(() => {
      messageDiv.style.display = "none";
    }, 5500);
  }

  newsletterForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (inFlight) return;

    const email = String(emailInput.value || "").trim().toLowerCase();
    if (!email) {
      showMessage("Enter an email address to subscribe.", "error");
      emailInput.focus();
      return;
    }

    inFlight = true;
    submitBtn.disabled = true;
    const idleLabel = submitBtn.textContent;
    submitBtn.textContent = "Subscribing...";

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
      showMessage("Subscribed. Your email has been added to newsletter updates.", "success");
    } catch (error) {
      showMessage(error.message || "Unable to subscribe right now. Please try again.", "error");
    } finally {
      inFlight = false;
      submitBtn.disabled = false;
      submitBtn.textContent = idleLabel;
    }
  });
});