// Footer newsletter CTA: manage newsletter from the customer portal account.

document.addEventListener('DOMContentLoaded', () => {
  const newsletterForm = document.getElementById('footer-newsletter-form');
  const emailInput = document.getElementById('footer-newsletter-email');
  const submitBtn = document.getElementById('footer-newsletter-submit');
  const messageDiv = document.getElementById('footer-newsletter-message');

  if (!newsletterForm) return;

  const next = encodeURIComponent('dashboard.html#section-newsletter');

  if (emailInput) {
    emailInput.style.display = 'none';
    emailInput.disabled = true;
    emailInput.removeAttribute('required');
  }

  if (submitBtn) {
    submitBtn.textContent = 'Manage in Portal';
  }

  newsletterForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    try {
      const { getSession } = await import('./supabase-client.js');
      const session = await getSession();
      const target = session ? 'dashboard.html#section-newsletter' : `auth.html?next=${next}`;
      window.location.href = target;
    } catch (_error) {
      window.location.href = `auth.html?next=${next}`;
    }
  });

  showMessage('Newsletter preferences are now managed from your customer portal account.', 'success');

  function showMessage(text, type) {
    if (!messageDiv) return;
    messageDiv.textContent = text;
    messageDiv.className = `newsletter-message ${type}`;
    messageDiv.style.display = 'block';
    setTimeout(() => {
      messageDiv.style.display = 'none';
    }, 5000);
  }

});