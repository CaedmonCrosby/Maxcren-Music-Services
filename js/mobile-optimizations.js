(function applyMobileOptimizations() {
  const styleId = "mobile-ux-optimizations";
  if (document.getElementById(styleId)) return;

  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = `
    @media (max-width: 1024px) {
      nav {
        padding: 0.9rem 4% !important;
        flex-wrap: wrap;
        row-gap: 0.65rem;
        align-items: center;
      }

      .logo {
        font-size: clamp(1.05rem, 3.8vw, 1.3rem) !important;
      }

      .nav-right {
        margin-left: auto !important;
        gap: 0.6rem !important;
      }

      #lang-select,
      .lang-select {
        min-height: 38px;
        max-width: 140px;
        padding: 0.45rem 0.7rem !important;
        font-size: 0.86rem !important;
      }

      #account-btn,
      .account-btn {
        min-width: 38px;
        min-height: 38px;
        font-size: 1.45rem !important;
      }

      .nav-links-wrapper {
        width: 100%;
        order: 3;
      }

      .nav-links {
        width: 100%;
        gap: 0.8rem !important;
        flex-wrap: wrap;
        justify-content: flex-start;
      }

      .nav-links a {
        min-height: 36px;
        display: inline-flex;
        align-items: center;
      }

      .more-btn {
        min-height: 36px;
        align-items: center;
      }

      #account-dropdown,
      .account-dropdown,
      #more-dropdown,
      .more-dropdown {
        right: 0;
        min-width: min(86vw, 260px);
        max-width: 90vw;
      }

      main,
      .content {
        padding-top: 115px !important;
      }
    }

    /* ── Footer layout classes (global, no media query) ── */
    .support-footer-layout {
      max-width: 1200px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      gap: 60px 90px;
      align-items: flex-start;
    }
    .support-footer-brand {
      flex: 1 1 300px;
      max-width: 340px;
      min-width: 0;
    }
    .support-footer-links {
      flex: 2 1 500px;
      min-width: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(180px, 1fr));
      gap: 45px 80px;
    }

    @media (max-width: 768px) {
      .left-tab {
        display: none !important;
      }

      .feedback-btn {
        right: 12px !important;
        bottom: 12px !important;
        font-size: 0.82rem !important;
      }

      .hero,
      .section,
      .coming-soon,
      .main-content {
        padding-left: 4% !important;
        padding-right: 4% !important;
      }

      /* Content pages — nav stacks to ~3 rows on small phones */
      main.content,
      main.main-content {
        padding-top: 175px !important;
      }

      /* Footer responsive — 2-column link grid at phone width */
      .support-footer-layout { gap: 40px; }
      .support-footer-brand { flex-basis: 100%; max-width: none; }
      .support-footer-links {
        width: 100%;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 28px 20px;
      }
    }

    @media (max-width: 480px) {
      /* Content pages — extra padding for very small nav heights */
      main.content,
      main.main-content {
        padding-top: 195px !important;
      }

      /* Footer responsive — single column on tiny screens */
      .support-footer-layout { gap: 32px; }
      .support-footer-links {
        grid-template-columns: minmax(0, 1fr);
        gap: 24px;
      }
    }
  `;

  document.head.appendChild(style);
})();