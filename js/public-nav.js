(function initPublicNav() {
  "use strict";

  if (window.__MAXCREN_PUBLIC_NAV_INITIALIZED) {
    return;
  }

  const navLinks = document.getElementById("main-nav-links");
  const navLinksWrapper = navLinks?.closest(".nav-links-wrapper") || document.querySelector(".nav-links-wrapper");
  const moreBtn = document.getElementById("more-btn");
  const moreDropdown = document.getElementById("more-dropdown");

  if (!navLinks || !navLinksWrapper || !moreBtn || !moreDropdown) {
    return;
  }

  window.__MAXCREN_PUBLIC_NAV_INITIALIZED = true;

  const originalNavLinks = Array.from(navLinks.querySelectorAll("a"));
  let navOverflowFrame = 0;

  function setDropdownOpen(isOpen) {
    moreDropdown.classList.toggle("open", isOpen);
    moreDropdown.style.display = isOpen ? "block" : "none";
    moreBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  function closeMoreDropdown() {
    setDropdownOpen(false);
  }

  function restoreNavLinks() {
    navLinks.innerHTML = "";
    originalNavLinks.forEach((link) => navLinks.appendChild(link));
    moreDropdown.innerHTML = "";
  }

  function handleNavOverflow() {
    closeMoreDropdown();
    restoreNavLinks();
    moreBtn.style.display = "none";

    const navWrapMode = window.getComputedStyle(navLinks).flexWrap;
    if (navWrapMode && navWrapMode !== "nowrap") {
      return;
    }

    const availableWidth = navLinksWrapper.clientWidth;
    if (availableWidth <= 0) {
      return;
    }

    const overflowBuffer = 24;
    const moved = [];

    while (navLinks.scrollWidth > (availableWidth - overflowBuffer) && navLinks.children.length > 1) {
      const lastLink = navLinks.lastElementChild;
      if (!(lastLink instanceof HTMLAnchorElement)) {
        break;
      }

      moved.unshift(lastLink);
      lastLink.remove();
      moreBtn.style.display = "inline-flex";
    }

    if (moved.length > 0) {
      moved.forEach((link) => moreDropdown.appendChild(link));
      return;
    }

    moreBtn.style.display = "none";
  }

  function scheduleNavOverflow() {
    window.cancelAnimationFrame(navOverflowFrame);
    navOverflowFrame = window.requestAnimationFrame(handleNavOverflow);
  }

  moreBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    const isOpen = moreDropdown.classList.contains("open") || moreDropdown.style.display === "block";
    setDropdownOpen(!isOpen);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".nav-links-wrapper")) {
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

  document.getElementById("lang-select")?.addEventListener("change", scheduleNavOverflow);
  window.addEventListener("i18n:languagechange", scheduleNavOverflow);
  window.addEventListener("load", scheduleNavOverflow);
  window.addEventListener("resize", scheduleNavOverflow);

  if (document.fonts?.ready) {
    document.fonts.ready.then(scheduleNavOverflow).catch(() => {});
  }

  window.MaxcrenPublicNav = {
    scheduleOverflow: scheduleNavOverflow,
  };

  scheduleNavOverflow();
})();