(() => {
  if (window.__devBannerInitialized) {
    return;
  }

  window.__devBannerInitialized = true;

  const STORAGE_PREFIX = "dev-banner-dismissed-until:";
  const DEFAULT_DISMISS_HOURS = 1;
  const MS_PER_HOUR = 60 * 60 * 1000;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  function getStorageKey(banner) {
    const bannerKey = banner.dataset.bannerKey || banner.id || "default";
    return `${STORAGE_PREFIX}${bannerKey}`;
  }

  function getDismissDuration(banner) {
    const parsedHours = Number.parseFloat(banner.dataset.dismissHours || "");
    if (Number.isFinite(parsedHours) && parsedHours > 0) {
      return parsedHours * MS_PER_HOUR;
    }

    const parsedDays = Number.parseFloat(banner.dataset.dismissDays || "");
    if (Number.isFinite(parsedDays) && parsedDays > 0) {
      return parsedDays * MS_PER_DAY;
    }

    return DEFAULT_DISMISS_HOURS * MS_PER_HOUR;
  }

  function readDismissedUntil(storageKey) {
    try {
      const storedValue = window.localStorage.getItem(storageKey);
      if (!storedValue) {
        return 0;
      }

      const dismissedUntil = Number.parseInt(storedValue, 10);
      if (!Number.isFinite(dismissedUntil)) {
        window.localStorage.removeItem(storageKey);
        return 0;
      }

      if (dismissedUntil <= Date.now()) {
        window.localStorage.removeItem(storageKey);
        return 0;
      }

      return dismissedUntil;
    } catch {
      return 0;
    }
  }

  function persistDismissal(storageKey, dismissDuration) {
    try {
      window.localStorage.setItem(storageKey, String(Date.now() + dismissDuration));
    } catch {
      // Best-effort persistence only.
    }
  }

  function hideBanner(banner) {
    banner.hidden = true;
    banner.setAttribute("aria-hidden", "true");
  }

  function showBanner(banner) {
    banner.hidden = false;
    banner.removeAttribute("aria-hidden");
  }

  function initBanner(banner) {
    if (!(banner instanceof HTMLElement) || banner.dataset.devBannerReady === "true") {
      return;
    }

    banner.dataset.devBannerReady = "true";

    const closeButton = banner.querySelector(".dev-banner-close");
    if (!(closeButton instanceof HTMLButtonElement)) {
      return;
    }

    const storageKey = getStorageKey(banner);
    const dismissDuration = getDismissDuration(banner);

    if (readDismissedUntil(storageKey)) {
      hideBanner(banner);
      return;
    }

    showBanner(banner);
    closeButton.addEventListener("click", () => {
      hideBanner(banner);
      persistDismissal(storageKey, dismissDuration);
    });
  }

  function initBanners() {
    document.querySelectorAll(".dev-banner").forEach(initBanner);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBanners, { once: true });
  } else {
    initBanners();
  }
})();
