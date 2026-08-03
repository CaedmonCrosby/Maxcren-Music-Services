// Shared page event handlers — loaded by all public pages

function lockPageScrollForModal(overlay) {
  try {
    if (window.MaxcrenScrollLock) {
      window.MaxcrenScrollLock.lock();
      if (overlay) window.MaxcrenScrollLock.trapOverlay(overlay);
      return;
    }
  } catch {
    /* fall through */
  }
  // Absolute path: classic scripts resolve dynamic import relative to the document URL
  import("/js/scroll-lock.js")
    .then((mod) => {
      mod.lockBodyScroll();
      if (overlay) mod.trapOverlayScroll(overlay);
    })
    .catch(() => {
      document.body.classList.add("modal-open");
      document.body.style.overflow = "hidden";
    });
}

function unlockPageScrollForModal() {
  try {
    if (window.MaxcrenScrollLock) {
      window.MaxcrenScrollLock.unlock();
      return;
    }
  } catch {
    /* fall through */
  }
  document.body.classList.remove("modal-open");
  document.body.style.overflow = "";
  import("/js/scroll-lock.js")
    .then((mod) => mod.unlockBodyScroll())
    .catch(() => {});
}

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
      unlockPageScrollForModal();
    }
  }
});

// Click-outside closes feedback modal
document.addEventListener('click', (event) => {
  const fm = document.getElementById('feedbackModal') || document.getElementById('feedback-modal');
  if (fm && fm.classList.contains('active') && event.target === fm) {
    fm.classList.remove('active');
    unlockPageScrollForModal();
  }
});

// Footer feedback link opens modal
document.getElementById('footer-feedback')?.addEventListener('click', (event) => {
  event.preventDefault();
  const fm = document.getElementById('feedbackModal') || document.getElementById('feedback-modal');
  if (fm) {
    fm.classList.add('active');
    lockPageScrollForModal(fm);
  }
});

// Account dropdown is owned exclusively by js/nav-auth.js (capture-phase open +
// session-aware links). A second toggle here races nav-auth and closes the menu
// on the same click once the module has loaded — which felt intermittent.
