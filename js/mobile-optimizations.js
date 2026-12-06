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

    /* Eliminate the 300 ms tap delay on touch devices for all interactive elements. */
    a,
    button,
    input,
    select,
    textarea,
    label,
    [role="button"] {
      touch-action: manipulation;
    }

    nav,
    .nav-links-wrapper,
    .nav-links {
      overflow: visible !important;
    }

    /* Sitewide: single-row overflow nav. Page CSS used flex-wrap:wrap at
       ~768px which stacked links over content and broke the More menu. */
    nav .nav-links,
    .nav-links {
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: nowrap !important;
      white-space: nowrap !important;
      align-items: center !important;
      min-width: 0 !important;
    }

    nav .nav-links a,
    .nav-links a {
      display: inline-flex !important;
      align-items: center !important;
      flex: 0 0 auto !important;
      white-space: nowrap !important;
    }

    nav .nav-links-wrapper,
    .nav-links-wrapper {
      display: flex !important;
      flex-direction: row !important;
      flex-wrap: nowrap !important;
      align-items: center !important;
      min-width: 0 !important;
      position: relative;
    }

    .nav-links a,
    .more-btn,
    .more-dropdown a {
      position: relative;
      min-height: 40px;
      padding-bottom: 6px;
    }

    .more-btn {
      display: none;
      align-items: center;
      flex: 0 0 auto !important;
      white-space: nowrap !important;
      cursor: pointer;
    }

    .more-dropdown a {
      display: block !important;
      white-space: nowrap !important;
    }

    #more-dropdown,
    .more-dropdown {
      z-index: 10060 !important;
      max-width: min(320px, calc(100vw - 16px));
      max-height: min(70vh, 420px);
      overflow-y: auto;
    }

    /* Account control must stay clickable above nav overflow / page layers */
    .nav-right {
      position: relative !important;
      z-index: 10050 !important;
      pointer-events: auto !important;
    }

    #account-btn,
    .account-btn {
      position: relative !important;
      z-index: 10055 !important;
      pointer-events: auto !important;
      cursor: pointer !important;
      min-width: 44px;
      min-height: 44px;
      display: inline-flex !important;
      align-items: center;
      justify-content: center;
    }

    #account-dropdown,
    .account-dropdown {
      z-index: 10070 !important;
      pointer-events: auto !important;
    }

    #account-dropdown.open,
    .account-dropdown.open {
      display: block !important;
      visibility: visible !important;
      opacity: 1 !important;
      pointer-events: auto !important;
    }

    .nav-links a::after,
    .more-btn::after,
    .more-dropdown a::after {
      content: "";
      position: absolute;
      left: 0 !important;
      bottom: 0 !important;
      width: 100% !important;
      height: 2px;
      background: var(--accent-red) !important;
      transform: scaleX(0);
      transform-origin: left center;
      transition: transform 0.35s ease !important;
    }

    /* Desktop only: hover underlines. Touch sticks :hover and looks "stuck on". */
    @media (hover: hover) and (pointer: fine) {
      .nav-links a:hover,
      .nav-links a:focus-visible,
      .more-btn:hover,
      .more-btn:focus-visible,
      .more-dropdown a:hover,
      .more-dropdown a:focus-visible {
        color: white !important;
      }

      .nav-links a:hover::after,
      .nav-links a:focus-visible::after,
      .more-btn:hover::after,
      .more-btn:focus-visible::after,
      .more-dropdown a:hover::after,
      .more-dropdown a:focus-visible::after {
        transform: scaleX(1);
      }
    }

    @media (hover: none), (pointer: coarse) {
      .nav-links a:active,
      .more-btn:active,
      .more-dropdown a:active {
        color: white !important;
      }

      .more-btn[aria-expanded="true"] {
        color: white !important;
      }

      /* Kill sticky hover underlines on touch devices */
      .nav-links a:hover::after,
      .more-btn:hover::after,
      .more-dropdown a:hover::after,
      .nav-links a.nav-hovered::after,
      .more-btn.nav-hovered::after,
      .more-dropdown a.nav-hovered::after {
        transform: scaleX(0) !important;
      }
    }

    /* Keep currency glyphs visible (some mobile font stacks drop "$" next to digits). */
    .price-literal,
    .btn .price-literal {
      font-family: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
      font-variant-numeric: normal;
      font-feature-settings: normal;
      letter-spacing: 0;
      white-space: nowrap;
    }

    /* Narrow desktop + tablet: logo + lang on row 1, links + More on row 2.
       Never let page-level wrap stack individual nav links over content. */
    @media (max-width: 1100px) {
      html {
        scroll-padding-top: calc(var(--mobile-nav-offset) + 20px);
      }

      body {
        overflow-x: hidden;
      }

      nav {
        padding: 0.9rem 4% !important;
        flex-wrap: wrap !important;
        row-gap: 0.55rem !important;
        align-items: center !important;
        column-gap: 0.75rem !important;
      }

      .logo {
        font-size: clamp(1.05rem, 3.8vw, 1.3rem) !important;
        flex: 0 1 auto;
        min-width: 0;
      }

      .nav-right {
        margin-left: auto !important;
        gap: 0.6rem !important;
        flex-wrap: nowrap !important;
        align-items: center;
        min-width: 0;
        order: 2;
      }

      #lang-select,
      .lang-select {
        min-height: 44px;
        flex: 0 0 auto;
        width: auto;
        max-width: 7.5rem;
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
        flex: 1 1 100% !important;
        width: 100% !important;
        order: 3 !important;
        min-width: 0 !important;
        justify-content: flex-start !important;
        gap: 0.5rem !important;
      }

      .nav-links {
        flex: 1 1 auto !important;
        width: auto !important;
        gap: 0.85rem !important;
        justify-content: flex-start !important;
        /* overflow handled by public-nav More menu â€” hide stray scrollbars */
        overflow: hidden !important;
      }

      /* Prevent double/sticky underlines on small screens (More menu included) */
      .nav-links a::after,
      .more-btn::after,
      .more-dropdown a::after {
        display: none !important;
      }

      .more-btn {
        min-height: 40px;
        align-items: center;
        justify-content: center;
        padding-inline: 0.85rem !important;
        margin-left: auto;
      }

      #account-dropdown,
      .account-dropdown {
        right: 0;
        min-width: min(86vw, 260px);
        max-width: 90vw;
      }

      #more-dropdown,
      .more-dropdown {
        max-width: min(320px, calc(100vw - 16px)) !important;
        max-height: min(70vh, 420px);
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        z-index: 10060 !important;
      }

      @media (max-width: 640px) {
        .lang-select,
        #lang-select {
          max-width: 6.75rem;
          font-size: 0.8rem !important;
        }
        .hero-card,
        .price-card,
        .intake-shell {
          max-width: 100%;
        }
        .hero .hero-grid,
        .split-layout {
          grid-template-columns: 1fr !important;
        }
        .nav-links {
          gap: 0.65rem !important;
        }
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

      .content,
      .main-content {
        padding-top: calc(var(--mobile-nav-offset) + 12px) !important;
      }

      /* Hero sections on public pages use hard-coded or --nav-height based
         padding-top; override them so content never hides behind the nav.
         Only targets the hero class directly (not via the parent main tag)
         to avoid double-stacking when hero lives inside <main>. */
      .hero,
      .copyright-hero,
      .faq-hero {
        padding-top: calc(var(--mobile-nav-offset) + clamp(1rem, 3vh, 2rem)) !important;
      }
    }

    /* â”€â”€ Footer layout classes (global, no media query) â”€â”€ */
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
        width: auto;
        margin-left: auto !important;
        justify-content: flex-end;
        gap: 0.55rem !important;
        flex: 0 0 auto;
      }

      #lang-select,
      .lang-select {
        flex: 0 0 auto;
        width: auto;
        max-width: 7.5rem;
        min-width: 0;
      }

      .more-btn {
        flex: 0 0 auto !important;
        padding-inline: 0.95rem !important;
        margin-left: 0;
      }

      .hero-buttons > *,
      .split-cta-actions > *,
      .topbar-actions > *,
      .pitch-links > *,
      .filters > * {
        flex-basis: 100%;
      }

      /* Content pages â€” nav stacks to ~3 rows on small phones */
      main.content,
      main.main-content {
        padding-top: calc(var(--mobile-nav-offset) + 16px) !important;
      }

      /* Footer responsive â€” 2-column link grid at phone width */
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

      /* Content pages â€” extra padding for very small nav heights */
      main.content,
      main.main-content {
        padding-top: calc(var(--mobile-nav-offset) + 12px) !important;
      }

      /* Footer responsive â€” single column on tiny screens */
      .support-footer-layout { gap: 32px; }
      .support-footer-links {
        grid-template-columns: minmax(0, 1fr);
        gap: 24px;
      }
    }

    nav {
      isolation: isolate;
    }

    .nav-links-wrapper,
    .nav-links,
    .nav-links a,
    .more-btn,
    .more-dropdown a {
      position: relative;
      z-index: 1;
    }

    .nav-links a:focus-visible,
    .nav-links a:active,
    .more-btn:focus-visible,
    .more-btn:active,
    .more-dropdown a:focus-visible,
    .more-dropdown a:active {
      color: white !important;
    }

    .nav-links a:focus-visible::after,
    .nav-links a:active::after,
    .more-btn:focus-visible::after,
    .more-btn:active::after,
    .more-dropdown a:focus-visible::after,
    .more-dropdown a:active::after {
      transform: scaleX(1) !important;
    }

    /* Suppress the ::after transition during initial style injection so the
       transform going from noneâ†’scaleX(0) does not play as a visible animation. */
    html.nav-underline-init .nav-links a::after,
    html.nav-underline-init .more-btn::after,
    html.nav-underline-init .more-dropdown a::after {
      transition: none !important;
    }
  `;

  document.documentElement.classList.add("nav-underline-init");
  document.head.appendChild(style);
  // Two rAFs: first lets the browser apply new styles, second lets it paint.
  // After that the init class is removed and hover transitions work normally.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.documentElement.classList.remove("nav-underline-init");
    });
  });

  const root = document.documentElement;
  const nav = document.getElementById("nav") || document.querySelector("nav");
  const navLinks = document.getElementById("main-nav-links") || document.querySelector(".nav-links");
  const moreDropdown = document.getElementById("more-dropdown") || document.querySelector(".more-dropdown");
  const navHoverSelector = ".nav-links a, .more-btn, .more-dropdown a";
  const hasOverflowNav = Boolean(
    nav &&
    (nav.querySelector(".nav-links-wrapper") || document.querySelector(".nav-links-wrapper")) &&
    navLinks &&
    (document.getElementById("more-btn") || document.querySelector(".more-btn")) &&
    moreDropdown
  );
  let frameId = 0;
  let navLinkSyncFrame = 0;
  let overflowSyncFrame = 0;

  function getNavHoverTarget(target) {
    if (!(target instanceof Element)) {
      return null;
    }

    return target.closest(navHoverSelector);
  }

  function setNavHoverState(target, isActive) {
    if (!target) {
      return;
    }

    target.classList.toggle("nav-hovered", isActive);
  }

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

  function scheduleSync() {
    window.cancelAnimationFrame(frameId);
    frameId = window.requestAnimationFrame(syncNavOffset);
  }

  function normalizePageReference(reference) {
    if (!reference) return "";

    const strippedReference = reference.split("#")[0].split("?")[0].trim();
    if (!strippedReference || strippedReference === "/") return "index";

    const trimmedReference = strippedReference.endsWith("/")
      ? strippedReference.slice(0, -1)
      : strippedReference;
    const lastSegment = trimmedReference.split("/").pop() || "index";

    return lastSegment.replace(/\.html$/i, "").toLowerCase() || "index";
  }

  function normalizeInternalHref(anchor) {
    if (!anchor) return;

    const rawHref = anchor.getAttribute("href");
    if (!rawHref) return;

    const trimmedHref = rawHref.trim();
    if (
      !trimmedHref ||
      trimmedHref === "#" ||
      trimmedHref.startsWith("#") ||
      /^[a-z][a-z0-9+.-]*:/i.test(trimmedHref)
    ) {
      return;
    }

    const [pathAndQuery, hashFragment] = trimmedHref.split("#");
    const [pathOnly, queryString] = pathAndQuery.split("?");

    if (!pathOnly) {
      return;
    }

    if (pathOnly.includes(".") && !pathOnly.toLowerCase().endsWith(".html")) {
      return;
    }

    let normalizedPath = pathOnly.replace(/\.html$/i, "");
    if (!normalizedPath || normalizedPath === "index" || normalizedPath === "/index") {
      normalizedPath = "/";
    } else if (!normalizedPath.startsWith("/")) {
      normalizedPath = `/${normalizedPath.replace(/^\/+/, "")}`;
    }

    let normalizedHref = normalizedPath;
    if (queryString) {
      normalizedHref += `?${queryString}`;
    }
    if (hashFragment) {
      normalizedHref += `#${hashFragment}`;
    }

    if (normalizedHref !== rawHref) {
      anchor.setAttribute("href", normalizedHref);
    }
  }

  function syncNavLinks() {
    const currentPage = normalizePageReference(window.location.pathname);
    const navAnchors = [
      ...Array.from(document.querySelectorAll("nav a[href]")),
      ...Array.from(document.querySelectorAll(".more-dropdown a[href]")),
    ];

    navAnchors.forEach((anchor) => {
      normalizeInternalHref(anchor);

      const normalizedHref = normalizePageReference(anchor.getAttribute("href"));
      if (
        anchor.closest("#nav") &&
        anchor.matches(".logo, .nav-links a, .more-dropdown a") &&
        normalizedHref === currentPage
      ) {
        anchor.setAttribute("aria-current", "page");
      } else {
        anchor.removeAttribute("aria-current");
      }
    });
  }

  function scheduleNavLinkSync() {
    window.cancelAnimationFrame(navLinkSyncFrame);
    navLinkSyncFrame = window.requestAnimationFrame(syncNavLinks);
  }

  function scheduleOverflowSync() {
    if (!hasOverflowNav) return;

    window.cancelAnimationFrame(overflowSyncFrame);
    overflowSyncFrame = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
  }

  scheduleSync();
  scheduleNavLinkSync();
  scheduleOverflowSync();
  window.addEventListener("load", scheduleSync);
  window.addEventListener("load", scheduleNavLinkSync);
  window.addEventListener("load", scheduleOverflowSync);
  window.addEventListener("resize", scheduleSync);
  window.addEventListener("resize", scheduleNavLinkSync);
  window.addEventListener("i18n:languagechange", () => {
    scheduleNavLinkSync();
    scheduleOverflowSync();
  });
  document.getElementById("lang-select")?.addEventListener("change", () => {
    scheduleNavLinkSync();
    scheduleOverflowSync();
  });

  document.addEventListener("mouseover", (event) => {
    setNavHoverState(getNavHoverTarget(event.target), true);
  });

  document.addEventListener("mouseout", (event) => {
    const currentTarget = getNavHoverTarget(event.target);
    if (!currentTarget) {
      return;
    }

    if (event.relatedTarget instanceof Node && currentTarget.contains(event.relatedTarget)) {
      return;
    }

    setNavHoverState(currentTarget, false);
  });

  document.addEventListener("focusin", (event) => {
    setNavHoverState(getNavHoverTarget(event.target), true);
  });

  document.addEventListener("focusout", (event) => {
    const currentTarget = getNavHoverTarget(event.target);
    if (!currentTarget) {
      return;
    }

    if (event.relatedTarget instanceof Node && currentTarget.contains(event.relatedTarget)) {
      return;
    }

    setNavHoverState(currentTarget, false);
  });

  if (nav && typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(nav);
  }

  if (typeof MutationObserver === "function") {
    const navObserver = new MutationObserver(scheduleNavLinkSync);
    if (navLinks) {
      navObserver.observe(navLinks, { childList: true, subtree: true });
    }
    if (moreDropdown) {
      navObserver.observe(moreDropdown, { childList: true, subtree: true });
    }
  }

  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      scheduleSync();
      scheduleNavLinkSync();
      scheduleOverflowSync();
    }).catch(() => {});
  }
})();
