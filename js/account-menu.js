/**
 * Account menu open/close — plain script (not type=module).
 * Must work even when nav-auth / supabase modules fail to load.
 */
(function initAccountMenu() {
  "use strict";

  if (window.__MAXCREN_ACCOUNT_MENU_INIT) return;
  window.__MAXCREN_ACCOUNT_MENU_INIT = true;

  function byId(id) {
    return document.getElementById(id);
  }

  function getTrigger() {
    return byId("account-btn") || byId("user-btn") || byId("login-btn");
  }

  function getDropdown() {
    return byId("account-dropdown");
  }

  function isOpen(dropdown) {
    if (!dropdown) return false;
    return (
      dropdown.classList.contains("open")
      || dropdown.style.display === "block"
      || dropdown.getAttribute("aria-hidden") === "false"
    );
  }

  function positionDropdown(trigger, dropdown) {
    if (!trigger || !dropdown) return;
    const rect = trigger.getBoundingClientRect();
    dropdown.style.position = "fixed";
    dropdown.style.top = `${Math.round(rect.bottom + 8)}px`;
    dropdown.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
    dropdown.style.left = "auto";
    dropdown.style.zIndex = "10070";
  }

  function closeMenu() {
    const dropdown = getDropdown();
    const trigger = getTrigger();
    if (!dropdown) return;
    dropdown.classList.remove("open");
    dropdown.style.display = "none";
    dropdown.setAttribute("aria-hidden", "true");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function openMenu() {
    const dropdown = getDropdown();
    const trigger = getTrigger();
    if (!dropdown || !trigger) return;
    positionDropdown(trigger, dropdown);
    dropdown.classList.add("open");
    dropdown.style.display = "block";
    dropdown.setAttribute("aria-hidden", "false");
    trigger.setAttribute("aria-expanded", "true");
    // Ignore the same-click document close (and a brief bubble tail).
    ignoreDocCloseUntil = Date.now() + 350;
  }

  let ignoreDocCloseUntil = 0;

  function wire() {
    const trigger = getTrigger();
    const dropdown = getDropdown();
    if (!trigger) return;

    trigger.style.pointerEvents = "auto";
    trigger.style.cursor = "pointer";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    if (dropdown) {
      dropdown.setAttribute("aria-hidden", "true");
      // Ensure absolute menu links work from nested routes.
      dropdown.querySelectorAll("a[href]").forEach((link) => {
        const href = link.getAttribute("href") || "";
        if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto:") || href.startsWith("/")) {
          return;
        }
        if (href === "dashboard" || href.endsWith("dashboard")) link.setAttribute("href", "/dashboard");
        if (href === "admin" || href.endsWith("admin")) link.setAttribute("href", "/admin");
        if (href === "auth" || href.endsWith("auth")) link.setAttribute("href", "/auth");
      });
    }

    // Bubble phase (default). Do not use stopImmediatePropagation — that can
    // fight other legitimate handlers and break the control in some browsers.
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (!dropdown) {
        window.location.href = "/auth";
        return;
      }

      if (isOpen(dropdown)) {
        closeMenu();
        return;
      }
      openMenu();
    });

    document.addEventListener("click", (event) => {
      if (Date.now() < ignoreDocCloseUntil) return;
      const t = event.target;
      if (!(t instanceof Element)) return;
      if (t.closest("#account-btn, #user-btn, #login-btn, #account-dropdown, .account-dropdown")) {
        return;
      }
      closeMenu();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu();
    });

    window.addEventListener(
      "resize",
      () => {
        const d = getDropdown();
        const tr = getTrigger();
        if (d && tr && isOpen(d)) positionDropdown(tr, d);
      },
      { passive: true }
    );

    window.addEventListener(
      "scroll",
      () => {
        const d = getDropdown();
        const tr = getTrigger();
        if (d && tr && isOpen(d)) positionDropdown(tr, d);
      },
      { passive: true }
    );

    // Public API so nav-auth can close without re-binding.
    window.MaxcrenAccountMenu = {
      open: openMenu,
      close: closeMenu,
      isOpen: () => isOpen(getDropdown()),
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }
})();
