(function initPublicNav() {
  "use strict";

  if (window.__MAXCREN_PUBLIC_NAV_INITIALIZED) {
    return;
  }

  const navLinks = document.getElementById("main-nav-links");
  const navLinksWrapper = navLinks?.closest(".nav-links-wrapper") || document.querySelector(".nav-links-wrapper");
  const moreBtn = document.getElementById("more-btn");
  const moreDropdown = document.getElementById("more-dropdown");
  const navRoot = navLinksWrapper?.closest("nav") || document.querySelector("nav");

  if (!navLinks || !navLinksWrapper || !moreBtn || !moreDropdown) {
    return;
  }

  window.__MAXCREN_PUBLIC_NAV_INITIALIZED = true;
  if (navRoot) {
    navRoot.setAttribute("data-mobile-overflow-nav", "true");
  }

  const originalNavLinks = Array.from(navLinks.querySelectorAll("a"));
  let navOverflowFrame = 0;
  let resizeTimer = 0;
  /** When true, overflow remeasure must not force-close an open More menu. */
  let userOpenedMore = false;

  function isMoreOpen() {
    return moreDropdown.classList.contains("open") || moreDropdown.style.display === "block";
  }

  function setDropdownOpen(isOpen) {
    userOpenedMore = Boolean(isOpen);
    moreDropdown.classList.toggle("open", isOpen);
    moreDropdown.style.display = isOpen ? "block" : "none";
    moreBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  function closeMoreDropdown() {
    setDropdownOpen(false);
  }

  function restoreNavLinks() {
    // Move links back using DOM moves rather than innerHTML so underline
    // pseudo-element transitions are preserved.
    originalNavLinks.forEach((link) => {
      if (link.parentNode !== navLinks) {
        navLinks.appendChild(link);
      }
    });
    while (moreDropdown.firstChild) {
      moreDropdown.removeChild(moreDropdown.firstChild);
    }
  }

  function handleNavOverflow() {
    const keepOpen = userOpenedMore && isMoreOpen();

    restoreNavLinks();
    moreBtn.style.display = "none";
    moreBtn.setAttribute("aria-expanded", "false");
    if (!keepOpen) {
      moreDropdown.classList.remove("open");
      moreDropdown.style.display = "none";
    }

    const navWrapMode = window.getComputedStyle(navLinks).flexWrap;
    // Even if wrap is allowed in CSS, force overflow logic when data-mobile-overflow-nav is set
    // so narrow desktop resizes still get a stable More menu.
    const forceNowrap = Boolean(navRoot?.getAttribute("data-mobile-overflow-nav") === "true");
    if (!forceNowrap && navWrapMode && navWrapMode !== "nowrap") {
      userOpenedMore = false;
      return;
    }

    const availableWidth = navLinksWrapper.clientWidth;
    if (availableWidth <= 0) {
      return;
    }

    const overflowBuffer = 24;
    const moved = [];
    let effectiveWidth = availableWidth - overflowBuffer;

    while (navLinks.scrollWidth > effectiveWidth && navLinks.children.length > 1) {
      const lastLink = navLinks.lastElementChild;
      if (!(lastLink instanceof HTMLAnchorElement)) {
        break;
      }

      moved.unshift(lastLink);
      lastLink.remove();
      moreBtn.style.display = "inline-flex";
      effectiveWidth = navLinksWrapper.clientWidth - moreBtn.offsetWidth - overflowBuffer;
    }

    if (moved.length > 0) {
      moved.forEach((link) => moreDropdown.appendChild(link));
      // Keep menu open across remeasure (scrollbar/resize flicker was closing it instantly).
      if (keepOpen) {
        moreDropdown.classList.add("open");
        moreDropdown.style.display = "block";
        moreBtn.setAttribute("aria-expanded", "true");
        userOpenedMore = true;
      }
      return;
    }

    moreBtn.style.display = "none";
    moreDropdown.classList.remove("open");
    moreDropdown.style.display = "none";
    userOpenedMore = false;
  }

  function scheduleNavOverflow() {
    window.cancelAnimationFrame(navOverflowFrame);
    navOverflowFrame = window.requestAnimationFrame(handleNavOverflow);
  }

  function scheduleNavOverflowDebounced() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(scheduleNavOverflow, 80);
  }

  moreBtn.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const isOpen = isMoreOpen();
    setDropdownOpen(!isOpen);
  });

  // Capture phase so outer document listeners can't steal the toggle.
  moreBtn.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
    },
    true,
  );

  document.addEventListener("click", (event) => {
    if (
      !event.target.closest(".nav-links-wrapper")
      && !event.target.closest("#more-dropdown")
      && !event.target.closest(".more-dropdown")
    ) {
      closeMoreDropdown();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMoreDropdown();
    }
  });

  moreDropdown.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      closeMoreDropdown();
    }
  });

  document.getElementById("lang-select")?.addEventListener("change", scheduleNavOverflowDebounced);
  window.addEventListener("i18n:languagechange", scheduleNavOverflowDebounced);
  window.addEventListener("load", scheduleNavOverflow);
  // Debounce resize: opening the panel can shift scrollbars and fire resize,
  // which previously re-ran overflow and slammed the menu shut immediately.
  window.addEventListener("resize", scheduleNavOverflowDebounced);

  if (document.fonts?.ready) {
    document.fonts.ready.then(scheduleNavOverflow).catch(() => {});
  }

  window.MaxcrenPublicNav = {
    scheduleOverflow: scheduleNavOverflow,
  };

  scheduleNavOverflow();
})();
