/**
 * Account menu open/close — plain non-module script.
 * Opt out of Cloudflare Rocket Loader via data-cfasync="false" on the script tag.
 * Uses document-level capture delegation so it works even if the button is re-rendered.
 */
(function initAccountMenu() {
  "use strict";

  if (window.__MAXCREN_ACCOUNT_MENU_INIT) return;
  window.__MAXCREN_ACCOUNT_MENU_INIT = true;

  var ignoreDocCloseUntil = 0;

  if (!document.getElementById("account-auth-menu-css")) {
    var style = document.createElement("style");
    style.id = "account-auth-menu-css";
    style.textContent =
      "#account-dropdown .dropdown-divider,#account-dropdown #logout-link{display:none !important;}" +
      "body[data-authed='true'] #account-dropdown .dropdown-divider," +
      "body[data-authed='true'] #account-dropdown #logout-link{display:block !important;}";
    document.head.appendChild(style);
  }
  if (!document.body.getAttribute("data-authed")) {
    document.body.setAttribute("data-authed", "false");
  }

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
    var rect = trigger.getBoundingClientRect();
    dropdown.style.position = "fixed";
    dropdown.style.top = Math.round(rect.bottom + 8) + "px";
    dropdown.style.right = Math.max(8, Math.round(window.innerWidth - rect.right)) + "px";
    dropdown.style.left = "auto";
    dropdown.style.zIndex = "10070";
    dropdown.style.display = "block";
  }

  function closeMenu() {
    var dropdown = getDropdown();
    var trigger = getTrigger();
    if (!dropdown) return;
    dropdown.classList.remove("open");
    dropdown.style.display = "none";
    dropdown.setAttribute("aria-hidden", "true");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }

  function openMenu() {
    var dropdown = getDropdown();
    var trigger = getTrigger();
    if (!trigger) return;
    if (!dropdown) {
      window.location.href = "/auth";
      return;
    }
    positionDropdown(trigger, dropdown);
    dropdown.classList.add("open");
    dropdown.style.display = "block";
    dropdown.setAttribute("aria-hidden", "false");
    trigger.setAttribute("aria-expanded", "true");
    ignoreDocCloseUntil = Date.now() + 400;
  }

  function normalizeLinks(dropdown) {
    if (!dropdown) return;
    var links = dropdown.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var href = link.getAttribute("href") || "";
      if (!href || href.charAt(0) === "#" || href.indexOf("http") === 0 || href.indexOf("mailto:") === 0 || href.charAt(0) === "/") {
        continue;
      }
      if (href === "dashboard" || /dashboard$/.test(href)) link.setAttribute("href", "/dashboard");
      if (href === "admin" || /admin$/.test(href)) link.setAttribute("href", "/admin");
      if (href === "auth" || /auth$/.test(href)) link.setAttribute("href", "/auth");
    }
  }

  function onDocClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;

    var trigger = target.closest("#account-btn, #user-btn, #login-btn");
    if (trigger) {
      event.preventDefault();
      event.stopPropagation();
      var dropdown = getDropdown();
      normalizeLinks(dropdown);
      if (isOpen(dropdown)) {
        closeMenu();
      } else {
        openMenu();
      }
      return;
    }

    if (Date.now() < ignoreDocCloseUntil) return;
    if (target.closest("#account-dropdown, .account-dropdown")) return;
    closeMenu();
  }

  function wire() {
    var trigger = getTrigger();
    var dropdown = getDropdown();
    if (trigger) {
      trigger.style.pointerEvents = "auto";
      trigger.style.cursor = "pointer";
      trigger.setAttribute("aria-haspopup", "menu");
      trigger.setAttribute("aria-expanded", "false");
    }
    if (dropdown) {
      dropdown.setAttribute("aria-hidden", "true");
      normalizeLinks(dropdown);
    }

    // Capture phase on document: reliable even when other handlers stopPropagation.
    document.addEventListener("click", onDocClick, true);

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMenu();
    });

    window.addEventListener("resize", function () {
      var d = getDropdown();
      var tr = getTrigger();
      if (d && tr && isOpen(d)) positionDropdown(tr, d);
    }, { passive: true });

    window.addEventListener("scroll", function () {
      var d = getDropdown();
      var tr = getTrigger();
      if (d && tr && isOpen(d)) positionDropdown(tr, d);
    }, { passive: true });

    window.MaxcrenAccountMenu = {
      open: openMenu,
      close: closeMenu,
      isOpen: function () { return isOpen(getDropdown()); },
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wire);
  } else {
    wire();
  }
})();
