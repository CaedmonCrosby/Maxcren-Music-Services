// Footer newsletter subscription handler
import { subscribeNewsletterAnonymous } from './supabase-client.js';

document.addEventListener('DOMContentLoaded', () => {
  const newsletterForm = document.getElementById('footer-newsletter-form');
  const emailInput = document.getElementById('footer-newsletter-email');
  const submitBtn = document.getElementById('footer-newsletter-submit');
  const messageDiv = document.getElementById('footer-newsletter-message');

  if (!newsletterForm) return;

  newsletterForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = emailInput.value.trim();
    if (!email) {
      showMessage('Please enter your email address.', 'error');
      return;
    }

    if (!isValidEmail(email)) {
      showMessage('Please enter a valid email address.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Subscribing...';

    try {
      await subscribeNewsletterAnonymous(email);
      showMessage('Thank you for subscribing! You\'ll receive updates about our services.', 'success');
      emailInput.value = '';
    } catch (error) {
      console.error('Newsletter subscription error:', error);
      const message = String(error?.message || '').toLowerCase();
      if (message.includes('invalid email format')) {
        showMessage('Please enter a valid email address.', 'error');
      } else if (message.includes('could not find the function') || message.includes('subscribe_newsletter_anonymous')) {
        showMessage('Newsletter signup is not live yet. The Supabase SQL migration still needs to be run.', 'error');
      } else if (message.includes('permission denied')) {
        showMessage('Newsletter signup is blocked by a Supabase permission setting. Run the latest SQL migration and try again.', 'error');
      } else {
        showMessage('Failed to subscribe. Please try again later.', 'error');
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Subscribe';
    }
  });

  function showMessage(text, type) {
    if (!messageDiv) return;
    messageDiv.textContent = text;
    messageDiv.className = `newsletter-message ${type}`;
    messageDiv.style.display = 'block';
    setTimeout(() => {
      messageDiv.style.display = 'none';
    }, 5000);
  }

  function isValidEmail(email) {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  }
});