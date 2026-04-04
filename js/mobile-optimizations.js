(function applyMobileOptimizations() {
  const styleId = "mobile-ux-optimizations";
  if (document.getElementById(styleId)) return;

  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = `
    :root {
      --mobile-nav-offset: 112px;
    }

    img,
    video,
    svg,
    canvas,
    iframe {
      max-width: 100%;
    }

    @media (max-width: 1024px) {
      html {
        scroll-padding-top: calc(var(--mobile-nav-offset) + 20px);
      }

      body {
        overflow-x: hidden;
      }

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
        flex-wrap: wrap;
        align-items: center;
        min-width: 0;
      }

      #lang-select,
      .lang-select {
        min-height: 44px;
        max-width: 140px;
        padding: 0.45rem 0.7rem !important;
        font-size: 0.86rem !important;
      }

      #account-btn,
      .account-btn {
        min-width: 44px;
        min-height: 44px;
        font-size: 1.45rem !important;
        flex: 0 0 44px;
      }

      .nav-links-wrapper {
        width: 100%;
        order: 3;
        min-width: 0;
      }

      .nav-links {
        width: 100%;
        gap: 0.8rem !important;
        flex-wrap: wrap;
        justify-content: flex-start;
        min-width: 0;
      }

      nav[data-mobile-overflow-nav="true"] .nav-links-wrapper {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 0.65rem;
      }

      nav[data-mobile-overflow-nav="true"] .nav-links {
        flex: 1 1 auto;
        width: auto !important;
        flex-wrap: nowrap !important;
        overflow-x: hidden;
        overflow-y: visible;
      }

      nav[data-mobile-overflow-nav="true"] .nav-links a {
        flex: 0 0 auto;
      }

      .nav-links a {
        min-height: 40px;
        display: inline-flex;
        align-items: center;
      }

      .more-btn {
        min-height: 40px;
        align-items: center;
        justify-content: center;
        padding-inline: 0.9rem !important;
      }

      nav[data-mobile-overflow-nav="true"] .more-btn {
        flex: 0 0 auto;
        margin-left: auto;
      }

      #account-dropdown,
      .account-dropdown,
      #more-dropdown,
      .more-dropdown {
        right: 0;
        min-width: min(86vw, 260px);
        max-width: 90vw;
      }

      .hero-buttons,
      .split-cta-actions,
      .topbar-actions,
      .pitch-links,
      .filters {
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem !important;
      }

      .hero-buttons > *,
      .split-cta-actions > *,
      .topbar-actions > *,
      .pitch-links > *,
      .filters > * {
        flex: 1 1 220px;
      }

      .support-footer-brand,
      .support-footer-links,
      .nav-links-wrapper,
      .nav-links,
      .nav-right,
      .section-heading,
      .form-column-box,
      .intake-form-panel,
      .split-cta,
      .card,
      .panel {
        min-width: 0;
      }

      main,
      .content {
        padding-top: calc(var(--mobile-nav-offset) + 12px) !important;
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

      .nav-right {
        width: 100%;
        margin-left: 0 !important;
        justify-content: space-between;
      }

      #lang-select,
      .lang-select {
        flex: 1 1 150px;
        max-width: none;
      }

      .hero-buttons > *,
      .split-cta-actions > *,
      .topbar-actions > *,
      .pitch-links > *,
      .filters > * {
        flex-basis: 100%;
      }

      /* Content pages — nav stacks to ~3 rows on small phones */
      main.content,
      main.main-content {
        padding-top: calc(var(--mobile-nav-offset) + 16px) !important;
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
      nav {
        padding-left: 1rem !important;
        padding-right: 1rem !important;
      }

      #lang-select,
      .lang-select {
        min-width: 0;
      }

      /* Content pages — extra padding for very small nav heights */
      main.content,
      main.main-content {
        padding-top: calc(var(--mobile-nav-offset) + 12px) !important;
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

  const root = document.documentElement;
  const nav = document.getElementById("nav") || document.querySelector("nav");
  const navLinksWrapper = nav?.querySelector(".nav-links-wrapper") || document.querySelector(".nav-links-wrapper");
  const navLinks = document.querySelector(".nav-links");
  const moreBtn = document.getElementById("more-btn") || document.querySelector(".more-btn");
  const moreDropdown = document.getElementById("more-dropdown") || document.querySelector(".more-dropdown");
  const hasOverflowNav = Boolean(nav && navLinksWrapper && navLinks && moreBtn && moreDropdown);
  let frameId = 0;

  if (nav) {
    if (hasOverflowNav) {
      nav.dataset.mobileOverflowNav = "true";
    } else {
      delete nav.dataset.mobileOverflowNav;
    }
  }

  function syncNavOffset() {
    if (!nav) return;

    if (window.innerWidth > 1024) {
      root.style.removeProperty("--mobile-nav-offset");
      return;
    }

    const navHeight = Math.ceil(nav.getBoundingClientRect().height);
    const offset = Math.max(navHeight + 16, 96);
    root.style.setProperty("--mobile-nav-offset", `${offset}px`);
  }

  function closeOverflowMenu() {
    if (!moreBtn || !moreDropdown) return;

    moreDropdown.style.display = "";
    moreDropdown.classList.remove("open");
    moreBtn.setAttribute("aria-expanded", "false");
  }

  function getCurrentOverflowLinks() {
    if (!navLinks || !moreDropdown) return [];

    return [
      ...Array.from(navLinks.querySelectorAll("a")),
      ...Array.from(moreDropdown.querySelectorAll("a")),
    ].map((link) => link.cloneNode(true));
  }

  function restoreOverflowLinks() {
    if (!navLinks || !moreDropdown) return;

    const currentLinks = getCurrentOverflowLinks();
    navLinks.innerHTML = "";
    currentLinks.forEach((link) => navLinks.appendChild(link));
    moreDropdown.innerHTML = "";
  }

  function syncOverflowNav() {
    if (!hasOverflowNav || !navLinksWrapper) return;

    closeOverflowMenu();
    restoreOverflowLinks();
    moreBtn.style.display = "none";

    const containerWidth = navLinksWrapper.clientWidth;
    const overflowBuffer = 24;
    if (containerWidth <= 0 || navLinks.scrollWidth <= (containerWidth - overflowBuffer)) {
      return;
    }

    moreBtn.style.display = "inline-flex";

    const wrapperStyles = window.getComputedStyle(navLinksWrapper);
    const wrapperGap = parseFloat(wrapperStyles.columnGap || wrapperStyles.gap || "0") || 0;
    const buttonWidth = Math.ceil(moreBtn.getBoundingClientRect().width);
    const availableLinkWidth = Math.max(containerWidth - buttonWidth - wrapperGap - overflowBuffer, 0);
    const movedLinks = [];

    while (navLinks.scrollWidth > availableLinkWidth && navLinks.children.length > 1) {
      const lastLink = navLinks.lastElementChild;
      movedLinks.unshift(lastLink.cloneNode(true));
      lastLink.remove();
    }

    if (movedLinks.length === 0) {
      moreBtn.style.display = "none";
      return;
    }

    movedLinks.forEach((link) => moreDropdown.appendChild(link));
  }

  function syncMobileLayout() {
    syncOverflowNav();
    syncNavOffset();
  }

  function scheduleSync() {
    window.cancelAnimationFrame(frameId);
    frameId = window.requestAnimationFrame(syncMobileLayout);
  }

  scheduleSync();
  window.addEventListener("load", scheduleSync);
  window.addEventListener("resize", scheduleSync);
  document.getElementById("lang-select")?.addEventListener("change", scheduleSync);
  window.addEventListener("i18n:languagechange", scheduleSync);

  if (nav && typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(nav);
  }

  if (document.fonts?.ready) {
    document.fonts.ready.then(scheduleSync).catch(() => {});
  }
})();