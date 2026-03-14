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

      .nav-links a,
      .more-btn {
        min-height: 36px;
        display: inline-flex;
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
        padding-top: 108px !important;
      }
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
    }
  `;

  document.head.appendChild(style);
})();
