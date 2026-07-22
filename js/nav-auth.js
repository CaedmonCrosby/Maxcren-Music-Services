import { getSession, isAdmin, onAuthStateChange, signOut } from "./supabase-client.js";

function t(key, fallback, vars) {
  return window.i18n?.t(key, fallback, vars) || fallback;
}

function byId(id) {
  return document.getElementById(id);
}

function firstAccountTrigger() {
  return byId("account-btn") || byId("user-btn") || byId("login-btn");
}

function showLogoutMessage() {
  const message = document.createElement("div");
  message.textContent = t("nav.logout_success", "Logged out successfully");
  message.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: #00ff9d;
    color: #0f0f0f;
    padding: 12px 20px;
    border-radius: 8px;
    font-weight: 600;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    opacity: 0;
    transform: translateY(-10px);
    transition: opacity 0.3s ease, transform 0.3s ease;
  `;
  document.body.appendChild(message);
  // Trigger animation
  setTimeout(() => {
    message.style.opacity = "1";
    message.style.transform = "translateY(0)";
  }, 10);
  setTimeout(() => {
    message.style.opacity = "0";
    message.style.transform = "translateY(-10px)";
    setTimeout(() => message.remove(), 300);
  }, 2000);
}

function setManageLink(session) {
  const manageLink = byId("manage-account-link");
  if (!manageLink) return;

  manageLink.textContent = t("nav.manage.dashboard", "Dashboard");
  manageLink.href = "/dashboard";

  // Absolute paths — relative "dashboard" breaks on nested routes.
  const adminLink = byId("nav-admin-link");
  if (adminLink && !adminLink.getAttribute("href")?.startsWith("/")) {
    adminLink.setAttribute("href", "/admin");
  }
  if (!manageLink.getAttribute("href")?.startsWith("/")) {
    manageLink.setAttribute("href", "/dashboard");
  }
}

function setLogoutVisibility(session) {
  const logoutLink = byId("logout-link");
  if (!logoutLink) return;
  logoutLink.style.display = session ? "block" : "none";
  const divider = logoutLink.closest(".account-dropdown")?.querySelector(".dropdown-divider");
  if (divider) divider.style.display = session ? "block" : "none";
}

async function setAdminLinkVisibility(session) {
  const adminLink = byId("nav-admin-link");
  if (!adminLink) return;
  if (!session) {
    adminLink.style.display = "none";
    return;
  }
  const admin = await isAdmin();
  adminLink.style.display = admin ? "block" : "none";
}

function setAccountTooltip(session) {
  const trigger = firstAccountTrigger();
  if (!trigger) return;

  if (session) {
    trigger.setAttribute("title", t("nav.account.signed_in_title", "Signed in as {email}", { email: session.user.email }));
    trigger.setAttribute("aria-label", t("nav.account.default_aria", "Account"));
  } else {
    const guestTitle = t("nav.manage.dashboard", "Dashboard");
    trigger.setAttribute("title", guestTitle);
    trigger.setAttribute("aria-label", guestTitle);
  }
}

function closeDropdown() {
  const dropdown = byId("account-dropdown");
  if (!dropdown) return;
  dropdown.style.display = "none";
  dropdown.classList.remove("open");
  dropdown.setAttribute("aria-hidden", "true");
  const trigger = firstAccountTrigger();
  if (trigger) trigger.setAttribute("aria-expanded", "false");
}

function ensureAccountMenuPositioning() {
  const dropdown = byId("account-dropdown");
  const trigger = firstAccountTrigger();
  if (!dropdown || !trigger) return;

  // Dropdown is a sibling of the button; pin positioning to nav-right (or button parent).
  const host = dropdown.parentElement;
  if (host && host instanceof HTMLElement) {
    const style = window.getComputedStyle(host);
    if (style.position === "static") {
      host.style.position = "relative";
    }
    host.style.zIndex = host.style.zIndex || "10050";
  }
  // Fixed coords so nothing in the page layout (overflow, order, wrap) clips it.
  const rect = trigger.getBoundingClientRect();
  dropdown.style.position = "fixed";
  dropdown.style.top = `${Math.round(rect.bottom + 8)}px`;
  dropdown.style.right = `${Math.max(8, Math.round(window.innerWidth - rect.right))}px`;
  dropdown.style.left = "auto";
  dropdown.style.zIndex = "10070";
}

function wireOpenAccount(currentSessionRef) {
  const trigger = firstAccountTrigger();
  const dropdown = byId("account-dropdown");

  if (!trigger) return;

  // Hit target + clickability even if page CSS is weird.
  trigger.style.pointerEvents = "auto";
  trigger.style.cursor = "pointer";
  trigger.style.position = trigger.style.position || "relative";
  trigger.style.zIndex = "10055";

  ensureAccountMenuPositioning();
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  if (dropdown) dropdown.setAttribute("aria-hidden", "true");

  // Capture phase so page handlers / Rocket Loader leftovers cannot swallow the click.
  trigger.addEventListener(
    "click",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (!dropdown) {
        window.location.href = currentSessionRef.value ? "/dashboard" : "/auth";
        return;
      }

      const isOpen = dropdown.style.display === "block" || dropdown.classList.contains("open");
      if (isOpen) {
        closeDropdown();
        return;
      }
      ensureAccountMenuPositioning();
      dropdown.style.display = "block";
      dropdown.classList.add("open");
      dropdown.setAttribute("aria-hidden", "false");
      trigger.setAttribute("aria-expanded", "true");
    },
    true
  );

  window.addEventListener(
    "resize",
    () => {
      if (dropdown && (dropdown.style.display === "block" || dropdown.classList.contains("open"))) {
        ensureAccountMenuPositioning();
      }
    },
    { passive: true }
  );
  window.addEventListener(
    "scroll",
    () => {
      if (dropdown && (dropdown.style.display === "block" || dropdown.classList.contains("open"))) {
        ensureAccountMenuPositioning();
      }
    },
    { passive: true }
  );
}

function wireLogout(currentSessionRef) {
  const oldLogout = byId("logout-link");
  if (!oldLogout) return;

  // Clone to remove any old inline listeners that were doing mock sign-out behavior.
  const logoutLink = oldLogout.cloneNode(true);
  oldLogout.replaceWith(logoutLink);

  logoutLink.addEventListener(
    "click",
    async (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();

      if (!currentSessionRef.value) {
        window.location.href = "/auth";
        return;
      }

      try {
        await signOut();
        showLogoutMessage();
        setTimeout(() => {
          window.location.href = "/auth?logout=success";
        }, 500);
      } catch (error) {
        // eslint-disable-next-line no-alert
        alert(error.message || t("nav.logout_error", "Unable to sign out right now."));
      }
    },
    { capture: true }
  );
}

function wireGlobalClose() {
  document.addEventListener("click", (event) => {
    if (!event.target.closest("#account-btn") && !event.target.closest("#user-btn") && !event.target.closest("#login-btn") && !event.target.closest("#account-dropdown")) {
      closeDropdown();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeDropdown();
    }
  });
}

function wireDirectLoginLinks() {
  const loginLikeButtons = document.querySelectorAll("[id='login-btn'], .login-link");
  loginLikeButtons.forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      window.location.href = "/auth";
    });
  });
}

async function initNavAuth() {
  const currentSessionRef = { value: null };

  const refresh = async () => {
    try {
      const session = await getSession();
      currentSessionRef.value = session;
      document.body.dataset.authed = session ? 'true' : 'false';
      setManageLink(session);
      setLogoutVisibility(session);
      setAccountTooltip(session);
      setAdminLinkVisibility(session);
    } catch (error) {
      console.error("Unable to refresh nav auth session.", error);
      currentSessionRef.value = null;
      document.body.dataset.authed = 'false';
      setManageLink(null);
      setLogoutVisibility(null);
      setAccountTooltip(null);
      setAdminLinkVisibility(null);
    }
  };

  wireOpenAccount(currentSessionRef);
  wireGlobalClose();
  wireDirectLoginLinks();
  wireLogout(currentSessionRef);

  await refresh();

  onAuthStateChange((session) => {
    currentSessionRef.value = session;
    setManageLink(session);
    setLogoutVisibility(session);
    setAccountTooltip(session);
    setAdminLinkVisibility(session).catch(console.error);
    if (!session) closeDropdown();
  });
}

initNavAuth();