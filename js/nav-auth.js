import { getSession, isAdmin, onAuthStateChange, signOut } from "./supabase-client.js?v=20261026b";

/**
 * Session-aware account menu enhancements.
 * Open/close UI is owned by js/account-menu.js (plain script) so the button
 * still works if this module fails to load.
 */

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

function closeDropdown() {
  if (window.MaxcrenAccountMenu?.close) {
    window.MaxcrenAccountMenu.close();
    return;
  }
  const dropdown = byId("account-dropdown");
  if (!dropdown) return;
  dropdown.style.display = "none";
  dropdown.classList.remove("open");
  dropdown.setAttribute("aria-hidden", "true");
  const trigger = firstAccountTrigger();
  if (trigger) trigger.setAttribute("aria-expanded", "false");
}

function setManageLink(session) {
  const manageLink = byId("manage-account-link");
  if (!manageLink) return;

  manageLink.textContent = t("nav.manage.dashboard", "Dashboard");
  manageLink.href = "/dashboard";

  const adminLink = byId("nav-admin-link");
  if (adminLink) {
    const href = adminLink.getAttribute("href") || "";
    if (!href.startsWith("/")) adminLink.setAttribute("href", "/admin");
  }
}

function setLogoutVisibility(session) {
  document.body.dataset.authed = session ? "true" : "false";
  const logoutLink = byId("logout-link");
  if (!logoutLink) return;
  logoutLink.style.display = session ? "block" : "none";
  logoutLink.hidden = !session;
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
  try {
    const admin = await isAdmin();
    adminLink.style.display = admin ? "block" : "none";
  } catch (error) {
    console.warn("Unable to resolve admin link visibility.", error);
    adminLink.style.display = "none";
  }
}

function setAccountTooltip(session) {
  const trigger = firstAccountTrigger();
  if (!trigger) return;

  if (session) {
    trigger.setAttribute(
      "title",
      t("nav.account.signed_in_title", "Signed in as {email}", { email: session.user.email })
    );
    trigger.setAttribute("aria-label", t("nav.account.default_aria", "Account"));
  } else {
    const guestTitle = t("nav.manage.dashboard", "Dashboard");
    trigger.setAttribute("title", guestTitle);
    trigger.setAttribute("aria-label", guestTitle);
  }
}

function wireLogout(currentSessionRef) {
  const oldLogout = byId("logout-link");
  if (!oldLogout) return;

  // Clone to drop any stale listeners.
  const logoutLink = oldLogout.cloneNode(true);
  oldLogout.replaceWith(logoutLink);

  logoutLink.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();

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
  });
}

function wireDirectLoginLinks() {
  document.querySelectorAll("[id='login-btn'], .login-link").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      window.location.href = "/auth";
    });
  });
}

async function initNavAuth() {
  const currentSessionRef = { value: null };
  document.body.dataset.authed = document.body.dataset.authed || "false";
  setLogoutVisibility(null);

  const refresh = async () => {
    try {
      const session = await getSession();
      currentSessionRef.value = session;
      document.body.dataset.authed = session ? "true" : "false";
      setManageLink(session);
      setLogoutVisibility(session);
      setAccountTooltip(session);
      await setAdminLinkVisibility(session);
    } catch (error) {
      console.error("Unable to refresh nav auth session.", error);
      currentSessionRef.value = null;
      document.body.dataset.authed = "false";
      setManageLink(null);
      setLogoutVisibility(null);
      setAccountTooltip(null);
      setAdminLinkVisibility(null);
    }
  };

  // Menu open/close is handled by account-menu.js. Only wire auth-dependent bits here.
  wireDirectLoginLinks();
  wireLogout(currentSessionRef);

  await refresh();

  onAuthStateChange((session) => {
    currentSessionRef.value = session;
    document.body.dataset.authed = session ? "true" : "false";
    setManageLink(session);
    setLogoutVisibility(session);
    setAccountTooltip(session);
    setAdminLinkVisibility(session).catch(console.error);
    if (!session) closeDropdown();
  });
}

initNavAuth().catch((error) => {
  console.error("nav-auth failed to initialize.", error);
});
