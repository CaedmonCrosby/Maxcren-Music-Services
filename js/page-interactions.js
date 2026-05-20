// Shared page event handlers — loaded by all public pages

// Scroll nav shadow
window.addEventListener('scroll', () => {
  const nav = document.getElementById('nav');
  if (nav) nav.classList.toggle('scrolled', window.scrollY > 50);
});

// Escape closes feedback modal
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    const fm = document.getElementById('feedbackModal') || document.getElementById('feedback-modal');
    if (fm && fm.classList.contains('active')) {
      fm.classList.remove('active');
      document.body.classList.remove('modal-open');
    }
  }
});

// Click-outside closes feedback modal
document.addEventListener('click', (event) => {
  const fm = document.getElementById('feedbackModal') || document.getElementById('feedback-modal');
  if (fm && fm.classList.contains('active') && event.target === fm) {
    fm.classList.remove('active');
    document.body.classList.remove('modal-open');
  }
});

// Footer feedback link opens modal
document.getElementById('footer-feedback')?.addEventListener('click', (event) => {
  event.preventDefault();
  const fm = document.getElementById('feedbackModal') || document.getElementById('feedback-modal');
  if (fm) fm.classList.add('active');
});

// Account dropdown toggle
(function initAccountDropdown() {
  const btn = document.getElementById('account-btn');
  const dd = document.getElementById('account-dropdown');
  if (!btn || !dd) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    dd.style.display = dd.style.display === 'block' ? 'none' : 'block';
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#account-btn') && !e.target.closest('#account-dropdown')) {
      dd.style.display = 'none';
    }
  });
})();
