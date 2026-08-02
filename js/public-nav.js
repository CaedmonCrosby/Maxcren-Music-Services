(function initPublicNav() {
  "use strict";

  if (window.__MAXCREN_PUBLIC_NAV_INITIALIZED) {
    return;
  }

  const navLinks = document.getElementById("main-nav-links");
  const navLinksWrapper =
    navLinks?.closest(".nav-links-wrapper") || document.querySelector(".nav-links-wrapper");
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
  /** User explicitly opened More — do not auto-close/hide until they dismiss it. */
  let userOpenedMore = false;
  /** Ignore the document click that immediately follows opening the menu. */
  let ignoreDocCloseUntil = 0;

  function isMoreOpen() {
    return moreDropdown.classList.contains("open") || moreDropdown.style.display === "block";
  }

  function positionDropdown() {
    // Prefer fixed coords so opening the panel never reflows the nav row
    // (reflow was re-running overflow logic and wiping the More control).
    const rect = moreBtn.getBoundingClientRect();
    const gap = 6;
    moreDropdown.style.position = "fixed";
    moreDropdown.style.top = `${Math.round(rect.bottom + gap)}px`;
    moreDropdown.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
    moreDropdown.style.left = "auto";
    moreDropdown.style.zIndex = "10060";
  }

  function setDropdownOpen(isOpen) {
    userOpenedMore = Boolean(isOpen);
    moreDropdown.classList.toggle("open", isOpen);
    moreDropdown.style.display = isOpen ? "block" : "none";
    moreBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    if (isOpen) {
      positionDropdown();
      ignoreDocCloseUntil = Date.now() + 400;
    }
  }

  function closeMoreDropdown() {
    if (!userOpenedMore && !isMoreOpen()) return;
    userOpenedMore = false;
    moreDropdown.classList.remove("open");
    moreDropdown.style.display = "none";
    moreBtn.setAttribute("aria-expanded", "false");
  }

  function restoreNavLinks() {
    originalNavLinks.forEach((link) => {
      if (link.parentNode !== navLinks) {
        navLinks.appendChild(link);
      }
    });
    while (moreDropdown.firstChild) {
      moreDropdown.removeChild(moreDropdown.firstChild);
    }
  }

  function forceSingleRow() {
    // Page CSS often sets flex-wrap:wrap at tablet widths; that stacks links
    // over content and makes overflow measurement meaningless.
    navLinks.style.flexWrap = "nowrap";
    navLinks.style.whiteSpace = "nowrap";
    navLinks.style.flexDirection = "row";
    navLinksWrapper.style.flexWrap = "nowrap";
    navLinksWrapper.style.display = "flex";
    navLinksWrapper.style.alignItems = "center";
  }

  function handleNavOverflow() {
    // Critical: never tear down an open More menu mid-interaction.
    // Remeasure only when the menu is closed.
    if (userOpenedMore || isMoreOpen()) {
      if (isMoreOpen()) positionDropdown();
      return;
    }

    restoreNavLinks();
    moreBtn.style.display = "none";
    moreBtn.setAttribute("aria-expanded", "false");
    moreDropdown.classList.remove("open");
    moreDropdown.style.display = "none";
    forceSingleRow();

    const availableWidth = navLinksWrapper.clientWidth;
    if (availableWidth <= 0) {
      return;
    }

    // Extra buffer on narrow viewports so Mixing/Mastering never collides with More
    const isNarrow = availableWidth < 720;
    const overflowBuffer = isNarrow ? 56 : 40;
    const moved = [];
    // Reserve room for the More control before measuring, so the last
    // visible link never collides with it when it appears.
    moreBtn.style.display = "inline-flex";
    moreBtn.style.visibility = "hidden";
    let effectiveWidth = availableWidth - moreBtn.offsetWidth - overflowBuffer;
    moreBtn.style.visibility = "";
    moreBtn.style.display = "none";

    // On mobile, keep at most 2 primary links visible so labels don't crash into More
    const maxVisible = isNarrow ? 2 : 99;
    while (
      (navLinks.scrollWidth > effectiveWidth + 1 || navLinks.children.length > maxVisible)
      && navLinks.children.length > 1
    ) {
      const lastLink = navLinks.lastElementChild;
      if (!(lastLink instanceof HTMLAnchorElement)) {
        break;
      }
      moved.unshift(lastLink);
      lastLink.remove();
      moreBtn.style.display = "inline-flex";
      effectiveWidth = navLinksWrapper.clientWidth - moreBtn.offsetWidth - overflowBuffer;
    }

    forceSingleRow();

    if (moved.length > 0) {
      moved.forEach((link) => moreDropdown.appendChild(link));
      moreBtn.style.display = "inline-flex";
      return;
    }

    moreBtn.style.display = "none";
  }

  function scheduleNavOverflow() {
    window.cancelAnimationFrame(navOverflowFrame);
    navOverflowFrame = window.requestAnimationFrame(handleNavOverflow);
  }

  function scheduleNavOverflowDebounced() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(scheduleNavOverflow, 120);
  }

  moreBtn.addEventListener(
    "click",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const nextOpen = !isMoreOpen();
      setDropdownOpen(nextOpen);
    },
    true
  );

  document.addEventListener(
    "click",
    (event) => {
      if (Date.now() < ignoreDocCloseUntil) return;
      if (userOpenedMore || isMoreOpen()) {
        if (
          event.target.closest("#more-btn")
          || event.target.closest("#more-dropdown")
          || event.target.closest(".more-dropdown")
        ) {
          return;
        }
        closeMoreDropdown();
      }
    },
    true
  );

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

  document.getElementById("lang-select")?.addEventListener("change", () => {
    closeMoreDropdown();
    scheduleNavOverflowDebounced();
  });
  window.addEventListener("i18n:languagechange", () => {
    closeMoreDropdown();
    scheduleNavOverflowDebounced();
  });
  window.addEventListener("load", scheduleNavOverflow);
  window.addEventListener("resize", () => {
    if (userOpenedMore || isMoreOpen()) {
      positionDropdown();
      // Defer full remeasure until after close; only re-anchor while open.
      return;
    }
    scheduleNavOverflowDebounced();
  });
  window.addEventListener("scroll", () => {
    if (isMoreOpen()) positionDropdown();
  }, { passive: true });

  if (document.fonts?.ready) {
    document.fonts.ready.then(scheduleNavOverflow).catch(() => {});
  }

  window.MaxcrenPublicNav = {
    scheduleOverflow: scheduleNavOverflow,
    closeMore: closeMoreDropdown,
  };

  scheduleNavOverflow();
})();
