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
  const navRight = document.querySelector(".nav-right");

  if (!navLinks || !navLinksWrapper || !moreBtn || !moreDropdown) {
    return;
  }

  window.__MAXCREN_PUBLIC_NAV_INITIALIZED = true;
  if (navRoot) {
    navRoot.setAttribute("data-mobile-overflow-nav", "true");
  }

  injectSharedNavStyles();
  markActiveLinks(navLinks);

  const originalNavLinks = Array.from(navLinks.querySelectorAll("a"));
  let navOverflowFrame = 0;
  let resizeTimer = 0;
  let userOpenedMore = false;
  let ignoreDocCloseUntil = 0;
  const mobileQuery = window.matchMedia("(max-width: 767px)");

  function isMobile() {
    return mobileQuery.matches;
  }

  function isMoreOpen() {
    return moreDropdown.classList.contains("open") || moreDropdown.style.display === "block";
  }

  function positionDropdown() {
    const rect = moreBtn.getBoundingClientRect();
    const gap = 6;
    moreDropdown.style.position = "fixed";
    moreDropdown.style.top = `${Math.round(rect.bottom + gap)}px`;
    moreDropdown.style.zIndex = "10060";
    if (isMobile()) {
      // The mobile Menu button sits at the left of the header, so open the
      // panel rightward from it instead of off the left edge of the screen.
      moreDropdown.style.minWidth = "min(280px, calc(100vw - 16px))";
      moreDropdown.style.left = `${Math.max(8, Math.round(rect.left))}px`;
      moreDropdown.style.right = "auto";
    } else {
      moreDropdown.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
      moreDropdown.style.left = "auto";
    }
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

  function placeMenuButton() {
    if (isMobile() && navRight) {
      if (moreBtn.parentNode !== navRight) {
        navRight.insertBefore(moreBtn, navRight.firstChild);
      }
      return;
    }
    if (moreBtn.parentNode !== navLinksWrapper) {
      navLinksWrapper.insertBefore(moreBtn, moreDropdown);
    }
  }

  function fillMobileMenu() {
    restoreNavLinks();
    originalNavLinks.forEach((link) => moreDropdown.appendChild(link));
    navLinks.style.display = "none";
    moreBtn.style.display = "inline-flex";
    moreBtn.textContent = "Menu";
    moreBtn.setAttribute("aria-label", "Open menu");
    placeMenuButton();
  }

  function handleNavOverflow() {
    if (isMobile()) {
      if (userOpenedMore || isMoreOpen()) {
        positionDropdown();
        return;
      }
      fillMobileMenu();
      return;
    }

    if (userOpenedMore || isMoreOpen()) {
      if (isMoreOpen()) positionDropdown();
      return;
    }

    restoreNavLinks();
    navLinks.style.display = "";
    moreBtn.textContent = "More ▾";
    moreBtn.setAttribute("aria-label", "More menu");
    moreBtn.style.display = "none";
    moreBtn.setAttribute("aria-expanded", "false");
    moreDropdown.classList.remove("open");
    moreDropdown.style.display = "none";
    placeMenuButton();

    navLinks.style.flexWrap = "nowrap";
    navLinks.style.whiteSpace = "nowrap";
    navLinksWrapper.style.flexWrap = "nowrap";

    const availableWidth = navLinksWrapper.clientWidth;
    if (availableWidth <= 0) return;

    moreBtn.style.display = "inline-flex";
    moreBtn.style.visibility = "hidden";
    const overflowBuffer = 40;
    let effectiveWidth = availableWidth - moreBtn.offsetWidth - overflowBuffer;
    moreBtn.style.visibility = "";
    moreBtn.style.display = "none";

    const moved = [];
    while (navLinks.scrollWidth > effectiveWidth + 1 && navLinks.children.length > 1) {
      const lastLink = navLinks.lastElementChild;
      if (!(lastLink instanceof HTMLAnchorElement)) break;
      moved.unshift(lastLink);
      lastLink.remove();
      moreBtn.style.display = "inline-flex";
      effectiveWidth = navLinksWrapper.clientWidth - moreBtn.offsetWidth - overflowBuffer;
    }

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
      setDropdownOpen(!isMoreOpen());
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
    if (event.key === "Escape") closeMoreDropdown();
  });

  moreDropdown.addEventListener("click", (event) => {
    if (event.target.closest("a")) closeMoreDropdown();
  });

  document.getElementById("lang-select")?.addEventListener("change", () => {
    closeMoreDropdown();
    scheduleNavOverflowDebounced();
  });
  // translations.js re-emits i18n:languagechange after every DOM-driven
  // refresh, not only when the language changes. Only close the menu on a
  // real language switch, or it snaps shut right after opening on pages with
  // live DOM updates (home page).
  let navLanguage = document.documentElement.lang || "";
  window.addEventListener("i18n:languagechange", (event) => {
    const nextLanguage = String(event?.detail?.language || "");
    if (nextLanguage && nextLanguage === navLanguage) {
      if (!isMoreOpen()) scheduleNavOverflowDebounced();
      return;
    }
    navLanguage = nextLanguage;
    closeMoreDropdown();
    scheduleNavOverflowDebounced();
  });
  window.addEventListener("load", scheduleNavOverflow);
  window.addEventListener("resize", () => {
    if (userOpenedMore || isMoreOpen()) {
      positionDropdown();
      return;
    }
    scheduleNavOverflowDebounced();
  });
  window.addEventListener("scroll", () => {
    if (isMoreOpen()) positionDropdown();
  }, { passive: true });

  if (typeof mobileQuery.addEventListener === "function") {
    mobileQuery.addEventListener("change", () => {
      closeMoreDropdown();
      scheduleNavOverflow();
    });
  } else if (typeof mobileQuery.addListener === "function") {
    mobileQuery.addListener(() => {
      closeMoreDropdown();
      scheduleNavOverflow();
    });
  }

  if (document.fonts?.ready) {
    document.fonts.ready.then(scheduleNavOverflow).catch(() => {});
  }

  window.MaxcrenPublicNav = {
    scheduleOverflow: scheduleNavOverflow,
    closeMore: closeMoreDropdown,
  };

  scheduleNavOverflow();

  function injectSharedNavStyles() {
    if (document.getElementById("maxcren-shared-nav-css")) return;
    const style = document.createElement("style");
    style.id = "maxcren-shared-nav-css";
    style.textContent = `
      nav { flex-wrap: nowrap !important; }
      @media (max-width: 767px) {
        nav { gap: 0.65rem !important; }
        nav .nav-links { display: none !important; }
        nav .nav-links-wrapper {
          flex: 0 0 auto !important;
          width: auto !important;
          min-width: 0 !important;
          justify-content: flex-end !important;
        }
        nav .more-btn {
          display: inline-flex !important;
          align-items: center;
          min-height: 40px;
          padding: 0.4rem 0.95rem;
          border-radius: 8px;
          border: 1px solid rgba(255,255,255,0.12);
          background: rgba(255,255,255,0.04);
          color: #e0e0e0;
          font: inherit;
          font-size: 0.92rem;
          font-weight: 600;
          flex: 0 0 auto !important;
        }
        nav .nav-right {
          margin-left: auto !important;
          flex: 0 0 auto !important;
          width: auto !important;
          gap: 0.55rem !important;
        }
        nav #lang-select,
        nav .lang-select {
          flex: 0 0 auto !important;
          width: auto !important;
          max-width: 7.5rem !important;
          min-width: 0 !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function markActiveLinks(list) {
    const path = (window.location.pathname || "/").replace(/\/index\.html$/i, "");
    Array.from(list.querySelectorAll("a")).forEach((a) => {
      const href = (a.getAttribute("href") || "").replace(/\/index\.html$/i, "");
      const normalizedHref = href === "" ? "/" : href;
      const active = normalizedHref === "/"
        ? path === "/" || path === ""
        : path === normalizedHref || path.startsWith(`${normalizedHref.replace(/\/$/, "")}/`);
      a.classList.toggle("active", active);
    });
  }
})();
