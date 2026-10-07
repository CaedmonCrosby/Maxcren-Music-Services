import { 
  getSubscriptionStatusSnapshot,
  getSession, 
  requireAuth, 
  updateUserPassword,
  signInWithEmail,
  signOut,
  signOutAllDevices,
  supabase,
  getProfile,
  getNewsletterSubscription,
  setEmailPreferences,
  upsertProfile,
  getEmailMfaStatus,
  sendEmailMfaCode,
  verifyEmailMfaCode,
  trustCurrentMfaDevice,
  revokeMfaDevices,
  getPasskeyMfaStatus,
  invokePasskeyMfa,
  getMfaMethodPriority,
  saveMfaMethodPriority,
  normalizeMfaMethodPriority,
} from "./supabase-client.js?v=20261007s";
import { createPasskeyCredential, getPasskeyAssertion, isPasskeyUserCancel, passkeyErrorMessage, passkeysAreSupported } from "./passkey-mfa-client.js?v=20260912b";
import { hashBackupCode } from "./backup-code-hash.js";
import { renderFeedbackMessage } from "./error-reporting.js?v=20260912b";
import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const emailDisplay = document.getElementById("email-display");
const billingEmail = document.getElementById("billing-email");
const billingPrimaryMethod = document.getElementById("billing-primary-method");
const accountCreated = document.getElementById("account-created");
const lastLogin = document.getElementById("last-login");
const accountStatus = document.getElementById("account-status");
const planBadge = document.getElementById("plan-badge");
const freePlanStatus = document.getElementById("free-plan-status");
const proPlanStatus = document.getElementById("pro-plan-status");
const manageSubscriptionBtn = document.getElementById("manage-subscription-btn");
const upgradeStudioBtn = document.getElementById("upgrade-studio-btn");
const paymentMethodBtn = document.getElementById("payment-method-btn");
const billingOpenBtn = document.getElementById("billing-open-btn");
const billingRefreshBtn = document.getElementById("billing-refresh-btn");
const billingFeedback = document.getElementById("billing-feedback");
const orderHistoryBtn = document.getElementById("order-history-btn");
const referralCenterBtn = document.getElementById("referral-center-btn");
const appearanceCenterBtn = document.getElementById("appearance-center-btn");
const historyLastEntry = document.getElementById("history-last-entry");
const historyTotalRequests = document.getElementById("history-total-requests");
const referralStatus = document.getElementById("referral-status");
const referralLink = document.getElementById("referral-link");
const copyReferralBtn = document.getElementById("copy-referral-btn");
const shareTwitterBtn = document.getElementById("share-twitter-btn");
const shareFacebookBtn = document.getElementById("share-facebook-btn");
const emailNotifications = document.getElementById("email-notifications");
const marketingEmails = document.getElementById("marketing-emails");
const newsletterSubscription = document.getElementById("newsletter-subscription");
const articleEmails = document.getElementById("article-emails");
const updatePreferencesBtn = document.getElementById("update-preferences-btn");
const communicationsFeedback = document.getElementById("communications-feedback");
const currentPasswordInput = document.getElementById("current-password");
const changePasswordInput = document.getElementById("change-password");
const confirmChangePasswordInput = document.getElementById("confirm-change-password");
const passwordUpdateMfaField = document.getElementById("password-update-mfa-field");
const passwordUpdateMfaInput = document.getElementById("password-update-mfa");
const updatePasswordBtn = document.getElementById("update-password-btn");
const passwordUpdateFeedback = document.getElementById("password-update-feedback");
const exportDataBtn = document.getElementById("export-data-btn");
const settingsFeedback = document.getElementById("settings-feedback");
const subscriptionFeedback = document.getElementById("subscription-feedback");
const subscriptionBenefitsNote = document.getElementById("subscription-benefits-note");
const subscriptionStatusField = document.getElementById("subscription-status-field");
const subscriptionNextBillingField = document.getElementById("subscription-next-billing-field");
const strategyConsultationBtn = document.getElementById("strategy-consultation-btn");
const subscriptionModal = document.getElementById("subscription-modal");
const cancelSubscriptionBtn = document.getElementById("cancel-subscription-btn");
const startSubscriptionBtn = document.getElementById("start-subscription-btn");
const themeStatus = document.getElementById("theme-status");
const themeAccentInput = document.getElementById("theme-accent");
const themeGlowInput = document.getElementById("theme-glow");
const themePanelInput = document.getElementById("theme-panel");
const saveThemeBtn = document.getElementById("save-theme-btn");
const resetThemeBtn = document.getElementById("reset-theme-btn");
const appearanceFeedback = document.getElementById("appearance-feedback");
const deleteAccountBtn = document.getElementById("delete-account-btn");
const signOutBtn = document.getElementById("sign-out-btn");

const profileForm = document.getElementById("profile-form");
const profileSaveBtn = document.getElementById("profile-save-btn");
const profileFeedback = document.getElementById("profile-feedback");

const notesInput = document.getElementById("notes-input");
const saveNotesBtn = document.getElementById("save-notes-btn");
const clearNotesBtn = document.getElementById("clear-notes-btn");
const notesFeedback = document.getElementById("notes-feedback");
const notesList = document.getElementById("notes-list");
const notesCenterBtn = document.getElementById("notes-center-btn");

const deleteModal = document.getElementById("delete-modal");
const confirmEmailInput = document.getElementById("confirm-email");
const confirmPasswordInput = document.getElementById("confirm-password");
const confirmMfaInput = document.getElementById("confirm-mfa-code");
const deleteMfaField = document.getElementById("delete-mfa-field");
const confirmDeleteBtn = document.getElementById("confirm-delete-btn");
const cancelDeleteBtn = document.getElementById("cancel-delete-btn");
const deleteFeedback = document.getElementById("delete-feedback");
const navLinks = Array.from(document.querySelectorAll(".nav-link"));
const themeOptionButtons = Array.from(document.querySelectorAll("[data-theme-option]"));

let currentUserEmail = "";
let currentUserId = "";
const THEME_STORAGE_KEY = "maxcren-account-theme-v1";
const LOCAL_PREFS_KEY_PREFIX = "maxcren-account-local-prefs";
const DEFAULT_SUBSCRIPTION_SNAPSHOT = {
  active: false,
  status: "free",
  planCode: "",
  planName: "Free",
  monthlyAmountCents: 0,
  nextBillingAt: null,
  cancelAtPeriodEnd: false,
  customerExists: false,
  paymentMethodLabel: "No payment method on file",
  benefits: null,
};

const THEME_LABELS = {
  midnight: "Midnight",
  graphite: "Graphite",
  aurora: "Aurora",
  light: "Studio Light",
  custom: "Custom Studio",
};

const THEME_PRESETS = {
  midnight: {
    accent: "#58d0ff",
    glow: "#50f4d2",
    panel: "#162236",
  },
  graphite: {
    accent: "#ffb56b",
    glow: "#7b82ff",
    panel: "#241f29",
  },
  aurora: {
    accent: "#4decc6",
    glow: "#726fff",
    panel: "#102d39",
  },
  light: {
    accent: "#1a5cff",
    glow: "#8ac7ff",
    panel: "#f6f9ff",
  },
  custom: {
    accent: "#58d0ff",
    glow: "#50f4d2",
    panel: "#162236",
  },
};

let selectedTheme = "midnight";
let navProgressFrame = 0;
let currentSubscriptionSnapshot = { ...DEFAULT_SUBSCRIPTION_SNAPSHOT };

function setFeedback(element, message, type = "success") {
  if (!element) return;
  const text = String(message || "");
  const isSoftValidation = /write something before saving|there are no notes to clear|send a code first|enter the 6-digit code/i.test(text);
  renderFeedbackMessage(element, message, {
    isError: type === "error",
    reportable: isSoftValidation ? false : "auto",
    source: "Account settings",
  });
  element.style.display = message ? "block" : "none";
  element.className = `feedback ${type}`;
}

function formatDate(dateString) {
  if (!dateString) return "Never";
  return new Date(dateString).toLocaleDateString();
}

function formatDateTime(dateString) {
  if (!dateString) return "Not available";
  return new Date(dateString).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getActionErrorMessage(error, fallbackMessage) {
  const message = String(error?.message || "").trim();
  const normalized = message.toLowerCase();

  if (!message) {
    return fallbackMessage;
  }

  if (
    normalized.includes("failed to send a request to the edge function")
    || normalized.includes("edge function returned a non-2xx status code")
  ) {
    return fallbackMessage;
  }

  return message;
}

function normalizeSubscriptionSnapshot(snapshot = {}) {
  const active = Boolean(snapshot.active);
  return {
    active,
    status: String(snapshot.status || (active ? "active" : "free")),
    planCode: String(snapshot.plan_code || ""),
    planName: String(snapshot.plan_name || (active ? "Paid plan" : "Free")),
    monthlyAmountCents: Number(snapshot.monthly_amount_cents || 0),
    nextBillingAt: snapshot.next_billing_at || null,
    cancelAtPeriodEnd: Boolean(snapshot.cancel_at_period_end),
    customerExists: Boolean(snapshot.customer_exists),
    paymentMethodLabel: String(snapshot.payment_method_label || "No payment method on file"),
    benefits: snapshot.benefits || null,
  };
}

function openSubscriptionModal() {
  subscriptionModal?.classList.add("active");
  subscriptionModal?.setAttribute("aria-hidden", "false");
  if (subscriptionModal) {
    lockBodyScroll();
    trapOverlayScroll(subscriptionModal);
  }
}

function closeSubscriptionModal() {
  subscriptionModal?.classList.remove("active");
  subscriptionModal?.setAttribute("aria-hidden", "true");
  unlockBodyScroll();
}

function getSubscriptionStatusLabel(snapshot = currentSubscriptionSnapshot) {
  if (!snapshot.active) {
    return snapshot.customerExists ? "No active subscription" : "Free plan";
  }

  if (snapshot.cancelAtPeriodEnd && snapshot.nextBillingAt) {
    return `Cancels on ${formatDate(snapshot.nextBillingAt)}`;
  }

  switch (snapshot.status) {
    case "trialing":
      return "Trialing";
    case "past_due":
      return "Past due";
    case "unpaid":
      return "Payment needed";
    case "incomplete":
      return "Payment confirmation required";
    default:
      return "Active";
  }
}

function updateSubscriptionUi(snapshot = currentSubscriptionSnapshot) {
  const benefits = snapshot?.benefits || {};
  const hasStrategyConsultation = Boolean(snapshot.active && (benefits.monthly_strategy_consultation || benefits.monthlyStrategyConsultation));
  const discountPercent = Number(benefits.discount_percent || benefits.discountPercent || 0);

  if (planBadge) {
    planBadge.textContent = snapshot.active ? (snapshot.planName || "Paid") : "Free";
  }

  if (freePlanStatus) {
    freePlanStatus.textContent = snapshot.active ? "Available" : "Active now";
  }

  if (proPlanStatus) {
    const nextLabel = snapshot.active
      ? (snapshot.cancelAtPeriodEnd && snapshot.nextBillingAt
        ? `Ends ${formatDate(snapshot.nextBillingAt)}`
        : "Active plan")
      : "Available";
    proPlanStatus.textContent = nextLabel;
    proPlanStatus.style.display = snapshot.active ? "inline-flex" : "none";
  }

  if (subscriptionStatusField) {
    subscriptionStatusField.value = getSubscriptionStatusLabel(snapshot);
  }

  if (subscriptionNextBillingField) {
    subscriptionNextBillingField.value = snapshot.nextBillingAt
      ? formatDate(snapshot.nextBillingAt)
      : "Not scheduled";
  }

  if (billingPrimaryMethod) {
    billingPrimaryMethod.value = snapshot.paymentMethodLabel || "No payment method on file";
  }

  if (manageSubscriptionBtn) {
    manageSubscriptionBtn.textContent = snapshot.active
      ? "Manage Pro Plan"
      : "Upgrade to Pro";
  }

  if (billingOpenBtn) {
    billingOpenBtn.textContent = snapshot.customerExists
      ? "Open Billing Portal"
      : "Update Payment Method";
  }

  if (paymentMethodBtn) {
    paymentMethodBtn.textContent = snapshot.customerExists ? "Open Portal" : "Set Up";
  }

  if (startSubscriptionBtn) {
    startSubscriptionBtn.textContent = snapshot.customerExists
      ? "Resume secure checkout"
      : "Start secure checkout";
  }

  if (subscriptionBenefitsNote) {
    if (snapshot.active) {
      const noteParts = [];
      if (discountPercent > 0) {
        noteParts.push(`${discountPercent}% service discounts now apply automatically at checkout.`);
      }
      if (benefits.priority_queue) {
        noteParts.push("New requests are tagged into the priority queue.");
      }
      if (benefits.dedicated_track_manager) {
        noteParts.push("Dedicated track manager assignment is now attached to new requests.");
      }
      subscriptionBenefitsNote.textContent = noteParts.join(" ") || `${snapshot.planName || "Paid"} benefits are active.`;
      subscriptionBenefitsNote.style.display = "block";
    } else {
      subscriptionBenefitsNote.style.display = "none";
      subscriptionBenefitsNote.textContent = "";
    }
  }

  if (strategyConsultationBtn) {
    strategyConsultationBtn.hidden = !hasStrategyConsultation;
  }
}

async function runButtonAction(button, busyLabel, action) {
  const originalText = button?.textContent || "";

  if (button) {
    button.disabled = true;
    button.textContent = busyLabel;
  }

  try {
    return await action();
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}

async function loadSubscriptionStatus({ sessionId = "" } = {}) {
  try {
    currentSubscriptionSnapshot = normalizeSubscriptionSnapshot(
      await getSubscriptionStatusSnapshot({ sessionId }) || {}
    );
    updateSubscriptionUi(currentSubscriptionSnapshot);
    if (!sessionId) {
      setFeedback(subscriptionFeedback, "", "success");
    }
    return {
      ok: true,
      snapshot: currentSubscriptionSnapshot,
      errorMessage: "",
    };
  } catch (error) {
    console.error("Error loading subscription status:", error);
    currentSubscriptionSnapshot = { ...DEFAULT_SUBSCRIPTION_SNAPSHOT };
    updateSubscriptionUi(currentSubscriptionSnapshot);
    const errorMessage = getActionErrorMessage(
      error,
      "Subscription tools are unavailable right now. Deploy the Stripe subscription Edge Functions and refresh this page.",
    );
    setFeedback(
      subscriptionFeedback,
      errorMessage,
      "error",
    );
    return {
      ok: false,
      snapshot: currentSubscriptionSnapshot,
      errorMessage,
    };
  }
}

async function openBillingPortal(button = billingOpenBtn) {
  if (!currentSubscriptionSnapshot.customerExists) {
    openSubscriptionModal();
    setFeedback(billingFeedback, "Start a subscription first to add a saved payment method.", "error");
    return;
  }

  setFeedback(billingFeedback, "", "success");

  try {
    await runButtonAction(button, "Opening billing portal...", async () => {
      const { data, error } = await supabase.functions.invoke("create-billing-portal-session", {
        body: {},
      });

      if (error) {
        throw new Error(error.message || "Unable to open the Stripe billing portal.");
      }

      const portalUrl = String(data?.url || "").trim();
      if (!portalUrl) {
        throw new Error("Stripe billing portal did not return a URL.");
      }

      window.location.href = portalUrl;
    });
  } catch (error) {
    setFeedback(
      billingFeedback,
      getActionErrorMessage(
        error,
        "Billing tools are unavailable right now. Deploy create-billing-portal-session and refresh this page.",
      ),
      "error",
    );
  }
}

async function startSubscriptionCheckout(button = startSubscriptionBtn, planCode = "pro") {
  if (currentSubscriptionSnapshot.active) {
    closeSubscriptionModal();
    await openBillingPortal(manageSubscriptionBtn || billingOpenBtn || button);
    return;
  }

  setFeedback(subscriptionFeedback, "", "success");

  try {
    await runButtonAction(button, "Opening secure checkout...", async () => {
      const { data, error } = await supabase.functions.invoke("create-subscription-intent", {
        body: {
          plan_code: planCode,
        },
      });

      if (error) {
        throw new Error(error.message || "Unable to start secure checkout.");
      }

      const checkoutUrl = String(data?.checkout_url || "").trim();
      if (!checkoutUrl) {
        throw new Error("Stripe Checkout did not return a URL.");
      }

      window.location.href = checkoutUrl;
    });
  } catch (error) {
    setFeedback(
      subscriptionFeedback,
      getActionErrorMessage(
        error,
        "Subscription checkout is unavailable right now. Deploy create-subscription-intent and refresh this page.",
      ),
      "error",
    );
  }
}

async function refreshBillingStatus(button = billingRefreshBtn) {
  try {
    await runButtonAction(button, "Refreshing...", async () => {
      const result = await loadSubscriptionStatus();
      if (!result?.ok) {
        throw new Error(result?.errorMessage || "Unable to refresh billing details right now.");
      }
    });

    setFeedback(subscriptionFeedback, "", "success");
    setFeedback(billingFeedback, "Billing details refreshed.", "success");
  } catch (error) {
    setFeedback(
      billingFeedback,
      getActionErrorMessage(error, "Unable to refresh billing details right now."),
      "error",
    );
  }
}

function handleAccountReturnState() {
  const params = new URLSearchParams(window.location.search);
  const subscriptionState = String(params.get("subscription") || "").trim();
  const billingState = String(params.get("billing") || "").trim();

  if (subscriptionState === "success") {
    setFeedback(
      subscriptionFeedback,
      currentSubscriptionSnapshot.active
        ? `${currentSubscriptionSnapshot.planName} subscription is active.`
        : "Checkout completed. Your subscription status is still syncing. Refresh once if it does not update.",
      "success",
    );
  } else if (subscriptionState === "cancelled") {
    setFeedback(subscriptionFeedback, "Subscription checkout was canceled before activation.", "error");
  }

  if (billingState === "updated") {
    setFeedback(billingFeedback, "Billing details updated.", "success");
  }

  if (!params.has("subscription") && !params.has("billing") && !params.has("session_id")) {
    return;
  }

  params.delete("subscription");
  params.delete("billing");
  params.delete("session_id");

  const search = params.toString();
  const nextUrl = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash || ""}`;
  window.history.replaceState({}, "", nextUrl);
}

function getUserLocalPrefs(userId) {
  try {
    return JSON.parse(localStorage.getItem(`${LOCAL_PREFS_KEY_PREFIX}-${userId}`) || "{}");
  } catch {
    return {};
  }
}

function saveUserLocalPrefs(userId, updates) {
  const next = {
    ...getUserLocalPrefs(userId),
    ...updates,
  };

  try {
    localStorage.setItem(`${LOCAL_PREFS_KEY_PREFIX}-${userId}`, JSON.stringify(next));
  } catch {
    // Ignore storage failures and keep the in-memory UI state.
  }

  return next;
}

function hexToRgb(hex) {
  const sanitized = (hex || "").replace("#", "").trim();
  if (sanitized.length !== 6) return null;

  const value = Number.parseInt(sanitized, 16);
  if (Number.isNaN(value)) return null;

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function rgbaFromHex(hex, alpha) {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(88, 208, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function shadeHex(hex, multiplier = 1) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;

  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
  const next = [rgb.r, rgb.g, rgb.b]
    .map((value) => clamp(value * multiplier))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");

  return `#${next}`;
}

function readStoredTheme() {
  try {
    return JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || "null");
  } catch {
    return null;
  }
}

function writeStoredTheme(theme, custom) {
  try {
    localStorage.setItem(
      THEME_STORAGE_KEY,
      JSON.stringify({
        theme,
        custom,
      })
    );
  } catch {
    // Ignore storage failures and leave the preview applied for the session.
  }
}

function normalizeAppearanceTheme(themePreference) {
  if (!themePreference || typeof themePreference !== "object") {
    return null;
  }

  const themeKey = THEME_LABELS[themePreference.theme] ? themePreference.theme : null;
  if (!themeKey) {
    return null;
  }

  const custom = themePreference.custom && typeof themePreference.custom === "object"
    ? {
        accent: themePreference.custom.accent || THEME_PRESETS.custom.accent,
        glow: themePreference.custom.glow || THEME_PRESETS.custom.glow,
        panel: themePreference.custom.panel || THEME_PRESETS.custom.panel,
      }
    : null;

  return {
    theme: themeKey,
    custom: themeKey === "custom" ? custom || { ...THEME_PRESETS.custom } : null,
  };
}

function setThemeInputs(colors = THEME_PRESETS.midnight) {
  if (themeAccentInput) themeAccentInput.value = colors.accent;
  if (themeGlowInput) themeGlowInput.value = colors.glow;
  if (themePanelInput) themePanelInput.value = colors.panel;
}

function readThemeInputs() {
  return {
    accent: themeAccentInput?.value || THEME_PRESETS.midnight.accent,
    glow: themeGlowInput?.value || THEME_PRESETS.midnight.glow,
    panel: themePanelInput?.value || THEME_PRESETS.midnight.panel,
  };
}

function buildAppearanceTheme(themeKey = selectedTheme, customColors = readThemeInputs()) {
  return normalizeAppearanceTheme({
    theme: THEME_LABELS[themeKey] ? themeKey : "midnight",
    custom: themeKey === "custom" ? customColors : null,
  }) || {
    theme: "midnight",
    custom: null,
  };
}

function clearCustomThemeProperties() {
  const root = document.documentElement;
  [
    "--accent",
    "--accent-strong",
    "--accent-soft",
    "--border",
    "--panel",
    "--panel-soft",
    "--panel-elevated",
    "--bg-accent-1",
    "--bg-accent-2",
    "--topbar-bg",
    "--stat-bg",
  ].forEach((property) => root.style.removeProperty(property));
}

function applyCustomTheme(colors) {
  const root = document.documentElement;
  const accent = colors?.accent || THEME_PRESETS.custom.accent;
  const glow = colors?.glow || THEME_PRESETS.custom.glow;
  const panel = colors?.panel || THEME_PRESETS.custom.panel;

  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-strong", shadeHex(accent, 0.88));
  root.style.setProperty("--accent-soft", rgbaFromHex(accent, 0.16));
  root.style.setProperty("--border", rgbaFromHex(accent, 0.18));
  root.style.setProperty("--panel", rgbaFromHex(panel, 0.9));
  root.style.setProperty("--panel-soft", rgbaFromHex(panel, 0.94));
  root.style.setProperty("--panel-elevated", rgbaFromHex(panel, 0.98));
  root.style.setProperty("--bg-accent-1", rgbaFromHex(glow, 0.22));
  root.style.setProperty("--bg-accent-2", rgbaFromHex(accent, 0.16));
  root.style.setProperty("--topbar-bg", rgbaFromHex(panel, 0.82));
  root.style.setProperty("--stat-bg", rgbaFromHex(accent, 0.08));
}

function setActiveThemeButton(themeKey) {
  themeOptionButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.themeOption === themeKey);
  });
}

function setThemeStatus(themeKey) {
  if (themeStatus) {
    themeStatus.value = THEME_LABELS[themeKey] || THEME_LABELS.midnight;
  }
}

function applyTheme(themeKey, { customColors = null } = {}) {
  const nextTheme = THEME_LABELS[themeKey] ? themeKey : "midnight";
  const root = document.documentElement;
  selectedTheme = nextTheme;
  root.dataset.theme = nextTheme;

  if (nextTheme === "custom") {
    applyCustomTheme(customColors || readThemeInputs());
  } else {
    clearCustomThemeProperties();
  }

  setThemeStatus(nextTheme);
  setActiveThemeButton(nextTheme);
}

function applyAppearanceTheme(themePreference, { persistLocally = true } = {}) {
  const normalizedTheme = normalizeAppearanceTheme(themePreference);
  const nextTheme = normalizedTheme?.theme || "midnight";
  const nextCustomColors = normalizedTheme?.custom || { ...THEME_PRESETS.custom };

  if (nextTheme === "custom") {
    setThemeInputs({
      ...THEME_PRESETS.custom,
      ...nextCustomColors,
    });
  } else {
    setThemeInputs(THEME_PRESETS[nextTheme] || THEME_PRESETS.midnight);
  }

  applyTheme(nextTheme, { customColors: nextCustomColors });

  if (persistLocally) {
    writeStoredTheme(nextTheme, nextTheme === "custom" ? nextCustomColors : null);
  }

  return buildAppearanceTheme(nextTheme, nextCustomColors);
}

function getAppearanceSyncFallbackMessage() {
  return "Appearance saved on this device. Run the appearance theme migration to sync it across devices.";
}

async function saveAppearanceTheme(themeKey, customColors, successMessage) {
  const appearanceTheme = applyAppearanceTheme(buildAppearanceTheme(themeKey, customColors));

  if (!currentUserId) {
    setFeedback(appearanceFeedback, "Appearance saved for this device.", "success");
    return;
  }

  try {
    const result = await upsertProfile(currentUserId, {
      appearance_theme: appearanceTheme,
    });

    if (result?.ignoredColumns?.includes("appearance_theme")) {
      setFeedback(appearanceFeedback, getAppearanceSyncFallbackMessage(), "error");
      return;
    }

    setFeedback(appearanceFeedback, successMessage, "success");
  } catch (error) {
    setFeedback(
      appearanceFeedback,
      getActionErrorMessage(error, getAppearanceSyncFallbackMessage()),
      "error"
    );
  }
}

function loadAppearancePreferences() {
  applyAppearanceTheme(readStoredTheme(), { persistLocally: false });
}

function scheduleNavProgressUpdate() {
  if (navProgressFrame) return;
  navProgressFrame = window.requestAnimationFrame(() => {
    navProgressFrame = 0;
    navLinks.forEach((link) => {
      const target = link.getAttribute("href");
      if (!target || !target.startsWith("#")) return;

      const section = document.querySelector(target);
      if (!section) return;

      const rect = section.getBoundingClientRect();
      const height = Math.max(section.offsetHeight, 1);
      const seen = window.innerHeight * 0.72 - rect.top;
      const progress = Math.max(0, Math.min(100, (seen / height) * 100));
      link.style.setProperty("--progress", progress.toFixed(2));
    });
  });
}

function setActiveNavLink(sectionId) {
  navLinks.forEach((link) => {
    const isActive = link.getAttribute("href") === `#${sectionId}`;
    link.classList.toggle("active", isActive);
    if (isActive) {
      link.setAttribute("aria-current", "true");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function initSectionNav() {
  if (!navLinks.length) return;

  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const target = link.getAttribute("href");
      if (!target || !target.startsWith("#")) return;
      event.preventDefault();
      const section = document.querySelector(target);
      if (section) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
        setActiveNavLink(target.slice(1));
      }
    });
  });

  const sections = navLinks
    .map((link) => link.getAttribute("href"))
    .filter((href) => href && href.startsWith("#"))
    .map((href) => document.querySelector(href))
    .filter(Boolean);

  if (!sections.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (visible?.target?.id) {
        setActiveNavLink(visible.target.id);
      }
    },
    {
      root: null,
      rootMargin: "-20% 0px -60% 0px",
      threshold: [0.2, 0.5, 0.8],
    }
  );

  sections.forEach((section) => observer.observe(section));
  scheduleNavProgressUpdate();
  window.addEventListener("scroll", scheduleNavProgressUpdate, { passive: true });
  window.addEventListener("resize", scheduleNavProgressUpdate, { passive: true });
}

async function loadAccountOverview(session) {
  try {
    // Account creation date
    if (accountCreated && session.user?.created_at) {
      accountCreated.value = formatDate(session.user.created_at);
    }

    // Supabase exposes the actual last sign-in timestamp on the user record.
    if (lastLogin) {
      lastLogin.value = formatDateTime(
        session.user?.last_sign_in_at || session.user?.confirmed_at || session.user?.created_at || null
      );
    }

    if (billingEmail && currentUserEmail) {
      billingEmail.value = currentUserEmail;
    }

    // Account status is always "Active" for now
    // Could be expanded to check for suspended accounts, etc.
  } catch (error) {
    console.error("Error loading account overview:", error);
  }
}

async function loadProfileSection(userId) {
  if (!profileForm) return;
  try {
    const profile = await getProfile(userId);
    const fullNameInput = profileForm.elements.namedItem("full_name");
    const usernameInput = profileForm.elements.namedItem("username");
    const preferredContactInput = profileForm.elements.namedItem("preferred_contact");
    if (fullNameInput) fullNameInput.value = profile?.full_name || "";
    if (usernameInput) usernameInput.value = profile?.username || "";
    if (preferredContactInput) preferredContactInput.value = profile?.preferred_contact || "email";
  } catch (error) {
    console.error("Error loading profile section:", error);
  }
}

async function handleProfileSave(event) {
  event.preventDefault();
  if (!profileForm || !currentUserId) return;
  setFeedback(profileFeedback, "", "success");
  const saveBtn = profileSaveBtn;
  const originalText = saveBtn?.textContent || "Save Profile";
  try {
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Saving..."; }
    const formData = new FormData(profileForm);
    const allowedContacts = new Set(["email", "email_portal", "portal"]);
    const preferredContact = String(formData.get("preferred_contact") || "email").trim();
    await upsertProfile(currentUserId, {
      full_name: String(formData.get("full_name") || "").trim() || null,
      username: String(formData.get("username") || "").trim() || null,
      preferred_contact: allowedContacts.has(preferredContact) ? preferredContact : "email",
    });
    setFeedback(profileFeedback, "Profile updated.", "success");
  } catch (error) {
    setFeedback(profileFeedback, error.message || "Unable to save profile.", "error");
  } finally {
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = originalText; }
  }
}

async function loadCommunicationPreferences(userId) {
  try {
    // Load newsletter subscription status
    const newsletterData = await getNewsletterSubscription(userId);
    if (newsletterSubscription) {
      // No row means the user never opted in. Default to unchecked so saving other
      // preferences never subscribes someone without an explicit choice.
      newsletterSubscription.checked = newsletterData?.subscribed === true;
    }
    if (articleEmails) {
      articleEmails.checked = newsletterData?.articles === true;
    }

    // Load profile preferences
    const profile = await getProfile(userId);
    if (emailNotifications) {
      emailNotifications.checked = profile?.notify_by_email ?? true;
    }

    if (profile?.appearance_theme) {
      applyAppearanceTheme(profile.appearance_theme);
    }

    // Load marketing email preferences from profile
    if (marketingEmails) {
      marketingEmails.checked = profile?.marketing_emails ?? false;
    }
  } catch (error) {
    console.error("Error loading communication preferences:", error);
  }
}

async function updateCommunicationPreferences(userId) {
  try {
    updatePreferencesBtn.disabled = true;
    updatePreferencesBtn.textContent = "Updating...";

    // Newsletter and new-article emails (also synced to Resend by email-subscribe)
    const emailLists = await setEmailPreferences({
      newsletter: newsletterSubscription?.checked ?? false,
      articles: articleEmails?.checked ?? false,
    });
    const pendingLists = Array.isArray(emailLists?.pending) ? emailLists.pending : [];

    // Update profile preferences
    const emailNotify = emailNotifications.checked;
    const marketingEmailPrefs = marketingEmails?.checked ?? false;
    await upsertProfile(userId, {
      notify_by_email: emailNotify,
      marketing_emails: marketingEmailPrefs
    });

    setFeedback(
      communicationsFeedback,
      pendingLists.length
        ? "Preferences saved. Check your inbox and click the link from Maxcren to confirm your email list signup."
        : "Communication preferences updated.",
      "success"
    );
  } catch (error) {
    setFeedback(communicationsFeedback, error.message || "Failed to update preferences.", "error");
  } finally {
    updatePreferencesBtn.disabled = false;
    updatePreferencesBtn.textContent = "Update Preferences";
  }
}

async function loadHistorySnapshot(userId) {
  try {
    const { data: requests, error } = await supabase
      .from("service_requests")
      .select("title, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(25);

    if (error) throw error;

    const total = requests?.length || 0;
    if (historyTotalRequests) {
      historyTotalRequests.value = String(total);
    }

    const latest = requests?.[0];
    if (historyLastEntry) {
      historyLastEntry.value = latest
        ? `${latest.title || "Untitled request"} (${latest.status || "pending"})`
        : "No recent request activity";
    }
  } catch (error) {
    console.error("Error loading history snapshot:", error);
  }
}

function getReferralSignupUrl(code) {
  if (!code) {
    return "";
  }

  const url = new URL("/auth", window.location.origin);
  url.searchParams.set("mode", "signup");
  url.searchParams.set("ref", code);
  return url.toString();
}

function createFallbackReferralCode(userId) {
  const normalizedUserId = String(userId || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  const prefix = (normalizedUserId.slice(0, 4) || "MAXC").padEnd(4, "X");
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, "X");
  return `${prefix}${randomPart}`.slice(0, 8);
}

function formatReferralStatus(status) {
  const normalizedStatus = String(status || "pending").trim().toLowerCase();
  if (!normalizedStatus) {
    return "Pending";
  }

  return normalizedStatus.replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function isMissingReferralHistoryColumn(error, columnName) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes(String(columnName || "").toLowerCase()) && message.includes("column");
}

function isMissingReferralTable(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("referral_codes") || message.includes("referral_uses") || message.includes("could not find the table");
}

async function ensureReferralCode(userId) {
  const { data: existingCode, error: lookupError } = await supabase
    .from("referral_codes")
    .select("id, code")
    .eq("user_id", userId)
    .maybeSingle();

  if (lookupError && !isMissingReferralTable(lookupError)) {
    throw lookupError;
  }

  if (existingCode?.code) {
    return existingCode;
  }

  if (lookupError && isMissingReferralTable(lookupError)) {
    return null;
  }

  let code = "";

  try {
    const { data: generatedCode, error: rpcError } = await supabase.rpc("generate_referral_code");
    if (!rpcError && generatedCode) {
      code = String(generatedCode).trim().toUpperCase();
    }
  } catch {
    code = "";
  }

  if (!code) {
    code = createFallbackReferralCode(userId);
  }

  const { data: insertedCode, error: insertError } = await supabase
    .from("referral_codes")
    .insert({
      user_id: userId,
      code,
    })
    .select("id, code")
    .single();

  if (!insertError && insertedCode?.code) {
    return insertedCode;
  }

  const { data: retryCode, error: retryError } = await supabase
    .from("referral_codes")
    .select("id, code")
    .eq("user_id", userId)
    .maybeSingle();

  if (retryError && !isMissingReferralTable(retryError)) {
    throw insertError || retryError;
  }

  return retryCode || null;
}

async function loadReferralStats(userId) {
  try {
    const { data: profile, error } = await supabase
      .from('profiles')
      .select('referral_count, earned_credits')
      .eq('id', userId)
      .single();

    if (error) throw error;

    const referralCountEl = document.getElementById('referral-count');
    const earnedCreditsEl = document.getElementById('earned-credits');

    if (referralCountEl) {
      referralCountEl.value = profile.referral_count || 0;
    }
    if (earnedCreditsEl) {
      earnedCreditsEl.value = `$${parseFloat(profile.earned_credits || 0).toFixed(2)}`;
    }
  } catch (error) {
    console.error('Failed to load referral stats:', error);
  }
}

async function loadReferralHistory(userId) {
  try {
    const referralCodeId = await getReferralCodeId(userId);
    const tbody = document.getElementById('referral-history-body');

    if (!referralCodeId) {
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-soft);">No referrals yet</td></tr>';
      }
      return;
    }

    let historyQuery = await supabase
      .from('referral_uses')
      .select('used_at, status, referred_user_id, commission_amount')
      .eq('referral_code_id', referralCodeId)
      .order('used_at', { ascending: false });

    if (historyQuery.error && isMissingReferralHistoryColumn(historyQuery.error, 'commission_amount')) {
      historyQuery = await supabase
        .from('referral_uses')
        .select('used_at, status, referred_user_id')
        .eq('referral_code_id', referralCodeId)
        .order('used_at', { ascending: false });
    }

    const { data: history, error } = historyQuery;

    if (error) throw error;

    if (!tbody) return;

    if (!history || history.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--text-soft);">No referrals yet</td></tr>';
      return;
    }

    const referredUserIds = history
      .map((item) => item.referred_user_id)
      .filter(Boolean);

    let usernameById = new Map();

    if (referredUserIds.length > 0) {
      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id, username')
        .in('id', referredUserIds);

      if (profileError) throw profileError;

      usernameById = new Map((profiles || []).map((profile) => [profile.id, profile.username]));
    }

    tbody.innerHTML = history.map(item => `
      <tr>
        <td>${new Date(item.used_at).toLocaleDateString()}</td>
        <td>${esc(usernameById.get(item.referred_user_id) || 'Unknown')}</td>
        <td>${esc(formatReferralStatus(item.status))}</td>
        <td>${item.status === 'completed' ? `$${Number(item.commission_amount || 0).toFixed(2)}` : '-'}</td>
      </tr>
    `).join('');
  } catch (error) {
    console.error('Failed to load referral history:', error);
  }
}

async function loadLeaderboard() {
  try {
    const { data: leaders, error } = await supabase
      .from('profiles')
      .select('username, referral_count')
      .order('referral_count', { ascending: false })
      .limit(10);

    if (error) throw error;

    const leaderboardEl = document.getElementById('leaderboard-list');
    if (!leaderboardEl) return;

    if (!leaders || leaders.length === 0) {
      leaderboardEl.innerHTML = '<div class="leaderboard-item">No data available</div>';
      return;
    }

    leaderboardEl.innerHTML = leaders.map((leader, index) => `
      <div class="leaderboard-item">
        <span class="rank">#${index + 1}</span>
        <span class="name">${esc(leader.username || 'Anonymous')}</span>
        <span class="count">${Number(leader.referral_count || 0)} referrals</span>
      </div>
    `).join('');
  } catch (error) {
    console.error('Failed to load leaderboard:', error);
  }
}

async function loadReferralSnapshot(userId) {
  try {
    const referralCode = await ensureReferralCode(userId);
    const signupUrl = getReferralSignupUrl(referralCode?.code || "");

    if (referralStatus) {
      referralStatus.value = referralCode?.code ? "Program active" : "Program available";
    }

    if (referralLink) {
      referralLink.value = signupUrl;
    }
  } catch (error) {
    console.error("Failed to prepare referral link:", error);
    if (referralStatus) {
      referralStatus.value = "Program setup needed";
    }
    if (referralLink) {
      referralLink.value = "";
    }
  }

  await Promise.allSettled([
    loadReferralStats(userId),
    loadReferralHistory(userId),
    loadLeaderboard(),
  ]);
}

async function getReferralCodeId(userId) {
  const { data: codeData, error } = await supabase
    .from('referral_codes')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) return null;
  return codeData?.id || null;
}

function initAppearanceStudio() {
  loadAppearancePreferences();

  themeOptionButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      const themeKey = button.dataset.themeOption;
      if (!themeKey) return;

      if (themeKey === "custom") {
        const customColors = readThemeInputs();
        await saveAppearanceTheme("custom", customColors, "Custom studio theme synced to your account.");
        return;
      }

      setThemeInputs(THEME_PRESETS[themeKey] || THEME_PRESETS.midnight);
      await saveAppearanceTheme(
        themeKey,
        readThemeInputs(),
        `${THEME_LABELS[themeKey]} theme applied across your account.`
      );
    });
  });

  [themeAccentInput, themeGlowInput, themePanelInput].forEach((input) => {
    input?.addEventListener("input", () => {
      applyTheme("custom", { customColors: readThemeInputs() });
      setFeedback(appearanceFeedback, "Previewing custom studio theme. Save it when you like the result.", "success");
    });
  });

  saveThemeBtn?.addEventListener("click", async () => {
    const customColors = readThemeInputs();
    await saveAppearanceTheme("custom", customColors, "Custom studio theme synced to your account.");
  });

  resetThemeBtn?.addEventListener("click", async () => {
    setThemeInputs(THEME_PRESETS.midnight);
    await saveAppearanceTheme("midnight", THEME_PRESETS.midnight, "Appearance reset to Midnight across your account.");
  });
}

async function exportUserData(userId) {
  try {
    exportDataBtn.disabled = true;
    exportDataBtn.textContent = "Preparing...";

    // Get user profile
    const profile = await getProfile(userId);
    
    // Get user's requests
    const { data: requests, error: requestsError } = await supabase
      .from("service_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (requestsError) throw requestsError;

    // Create export data object
    const exportData = {
      exportDate: new Date().toISOString(),
      userId: userId,
      email: currentUserEmail,
      profile: profile,
      requests: requests || [],
      subscription: {
        plan: currentSubscriptionSnapshot.planName || "Free",
        status: getSubscriptionStatusLabel(currentSubscriptionSnapshot),
        nextBilling: currentSubscriptionSnapshot.nextBillingAt
          ? formatDate(currentSubscriptionSnapshot.nextBillingAt)
          : "N/A",
      }
    };

    // Create and download JSON file
    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(dataBlob);

    const link = document.createElement("a");
    link.href = url;
    link.download = `maxcren-account-data-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setFeedback(settingsFeedback, "Data export completed. Check your downloads.", "success");
  } catch (error) {
    setFeedback(settingsFeedback, error.message || "Failed to export data.", "error");
  } finally {
    exportDataBtn.disabled = false;
    exportDataBtn.textContent = "Export My Data";
  }
}

let deleteStepUp = { totp: false, passkey: false, email: false };

async function showModal() {
  deleteModal.classList.add("active");
  lockBodyScroll();
  trapOverlayScroll(deleteModal);
  confirmEmailInput.focus();
  deleteStepUp = { totp: false, passkey: false, email: false };

  try {
    const { data: factorData } = await supabase.auth.mfa.listFactors();
    const passkey = await getPasskeyMfaStatus();
    const emailMfa = await getEmailMfaStatus();
    deleteStepUp.totp = (factorData?.totp || []).some((f) => f.status === "verified");
    deleteStepUp.passkey = Boolean(passkey.enabled);
    deleteStepUp.email = Boolean(emailMfa.enabled);
    const showCode = deleteStepUp.totp || (deleteStepUp.email && !deleteStepUp.passkey);
    if (deleteMfaField) deleteMfaField.style.display = showCode ? "" : "none";
    if (confirmMfaInput) confirmMfaInput.value = "";
    if (showCode && !deleteStepUp.totp) {
      const label = deleteMfaField?.querySelector("label");
      if (label) label.textContent = "Email code";
      if (confirmMfaInput) confirmMfaInput.placeholder = "6-digit code from your email";
      try {
        await sendEmailMfaCode("login");
        setFeedback(deleteFeedback, "Enter the code we just sent to your email.", "success");
      } catch (error) {
        setFeedback(deleteFeedback, error.message || "Send a code first, then enter it to confirm deletion.", "error");
      }
    }
  } catch {
    if (deleteMfaField) deleteMfaField.style.display = "none";
  }
}

function hideModal() {
  deleteModal.classList.remove("active");
  unlockBodyScroll();
  confirmEmailInput.value = "";
  confirmPasswordInput.value = "";
  if (confirmMfaInput) confirmMfaInput.value = "";
  if (deleteMfaField) deleteMfaField.style.display = "none";
  setFeedback(deleteFeedback, "", "");
}

function passwordUpdateMessage(message, type) {
  const el = passwordUpdateFeedback || settingsFeedback;
  setFeedback(el, message, type);
  el?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
}

async function confirmPasswordChangeMfa(totpCode) {
  const { data: factorData, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) throw listError;
  const totp = (factorData?.totp || []).find(
    (factor) => String(factor?.status || "").toLowerCase() === "verified"
  );
  if (!totp) return;

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel === "aal2") return;

  if (passwordUpdateMfaField) passwordUpdateMfaField.style.display = "";
  const code = String(totpCode || passwordUpdateMfaInput?.value || "").trim();
  if (!code) {
    const err = new Error("Enter the 6-digit code from your authenticator app to confirm this change.");
    err.needsMfa = true;
    throw err;
  }

  const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
    factorId: totp.id,
  });
  if (challengeError) throw challengeError;

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId: totp.id,
    challengeId: challengeData.id,
    code,
  });
  if (verifyError) throw new Error("Incorrect authenticator code.");
}

async function handlePasswordUpdate() {
  const currentPassword = String(currentPasswordInput?.value || "");
  const newPassword = String(changePasswordInput?.value || "");
  const confirmPassword = String(confirmChangePasswordInput?.value || "");
  const totpCode = String(passwordUpdateMfaInput?.value || "").trim();

  if (passwordUpdateMfaField && passwordUpdateMfaField.style.display !== "none" && !totpCode) {
    passwordUpdateMessage("Enter the 6-digit code from your authenticator app.", "error");
    passwordUpdateMfaInput?.focus();
    return;
  }

  if (!currentPassword) {
    passwordUpdateMessage("Enter your current password.", "error");
    currentPasswordInput?.focus();
    return;
  }

  if (!newPassword) {
    passwordUpdateMessage("Enter a new password.", "error");
    changePasswordInput?.focus();
    return;
  }

  if (newPassword.length < 8) {
    passwordUpdateMessage("New password must be at least 8 characters.", "error");
    changePasswordInput?.focus();
    return;
  }

  if (newPassword.length > 72) {
    passwordUpdateMessage("New password cannot be longer than 72 characters.", "error");
    changePasswordInput?.focus();
    return;
  }

  if (confirmPassword !== newPassword) {
    passwordUpdateMessage("New password and confirmation do not match.", "error");
    confirmChangePasswordInput?.focus();
    return;
  }

  if (newPassword === currentPassword) {
    passwordUpdateMessage("Choose a new password that is different from the current one.", "error");
    changePasswordInput?.focus();
    return;
  }

  try {
    if (updatePasswordBtn) {
      updatePasswordBtn.disabled = true;
      updatePasswordBtn.textContent = "Verifying...";
    }

    try {
      await signInWithEmail({
        email: currentUserEmail,
        password: currentPassword,
      });
    } catch (signInError) {
      const msg = String(signInError?.message || "").toLowerCase();
      if (/mfa|aal|factor|challenge/i.test(msg)) {
        await confirmPasswordChangeMfa(totpCode);
      } else {
        throw new Error("Current password is incorrect.");
      }
    }

    await confirmPasswordChangeMfa(totpCode);

    if (updatePasswordBtn) updatePasswordBtn.textContent = "Updating...";
    await updateUserPassword(newPassword);
    passwordUpdateMessage("Password updated.", "success");
    if (currentPasswordInput) currentPasswordInput.value = "";
    if (changePasswordInput) changePasswordInput.value = "";
    if (confirmChangePasswordInput) confirmChangePasswordInput.value = "";
    if (passwordUpdateMfaInput) passwordUpdateMfaInput.value = "";
    if (passwordUpdateMfaField) passwordUpdateMfaField.style.display = "none";
  } catch (error) {
    if (error?.needsMfa && passwordUpdateMfaField) {
      passwordUpdateMfaField.style.display = "";
      passwordUpdateMfaInput?.focus();
    }
    passwordUpdateMessage(error.message || "Could not update the password. Try again.", "error");
  } finally {
    if (updatePasswordBtn) {
      updatePasswordBtn.disabled = false;
      updatePasswordBtn.textContent = "Update password";
    }
  }
}

async function deleteAccount() {
  const email = confirmEmailInput.value.trim();
  const password = confirmPasswordInput.value;
  const totpCode = confirmMfaInput ? confirmMfaInput.value.trim().replace(/\s/g, "") : "";
  const mfaVisible = deleteMfaField && deleteMfaField.style.display !== "none";

  if (!email || !password) {
    setFeedback(deleteFeedback, "Please enter both email and password.", "error");
    return;
  }

  if (mfaVisible && !totpCode) {
    setFeedback(
      deleteFeedback,
      deleteStepUp.totp
        ? "Please enter your authenticator code."
        : "Send a code first, then enter it to confirm deletion.",
      "error",
    );
    return;
  }

  // Verify email matches
  if (email !== currentUserEmail) {
    setFeedback(deleteFeedback, "Email does not match your account.", "error");
    return;
  }

  try {
    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = "Deleting...";
    setFeedback(deleteFeedback, "", "");

    if (deleteStepUp.passkey) {
      if (!passkeysAreSupported() && !deleteStepUp.totp && !deleteStepUp.email) {
        setFeedback(deleteFeedback, "Use a device that can confirm your passkey before deleting this account.", "error");
        return;
      }
      if (passkeysAreSupported()) {
        confirmDeleteBtn.textContent = "Waiting for passkey...";
        const optionsData = await invokePasskeyMfa({ action: "auth-options" });
        const credential = await getPasskeyAssertion(optionsData.options);
        await invokePasskeyMfa({ action: "auth-verify", credential });
        confirmDeleteBtn.textContent = "Deleting...";
      }
    }

    // Get current session
    const session = await getSession();
    
    if (!session || !session.user) {
      setFeedback(deleteFeedback, "Session expired. Please sign in again.", "error");
      return;
    }

    const userId = session.user.id;

    const payload = {
      userId,
      email,
      password,
      totpCode: deleteStepUp.totp ? (totpCode || undefined) : undefined,
      emailCode: deleteStepUp.email && !deleteStepUp.passkey && !deleteStepUp.totp ? (totpCode || undefined) : undefined,
    };
    const { data: fnData, error: fnError } = await supabase.functions.invoke("delete-user", {
      body: payload,
    });
    let data = fnData;
    if (fnError && !fnData?.success) {
      const response = await fetch("/api/delete-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payload),
      });
      data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || fnError.message || "Failed to delete account");
      }
    }
    if (data?.error) {
      throw new Error(data.error);
    }
    if (!data?.success && !data?.ok) {
      throw new Error("Failed to delete account");
    }

    // Sign out and redirect
    await signOut();
    setFeedback(deleteFeedback, "Account deleted successfully. Redirecting...", "success");
    setTimeout(() => {
      window.location.href = "/auth";
    }, 2000);
  } catch (error) {
    if (isPasskeyUserCancel(error)) {
      setFeedback(deleteFeedback, "Passkey verification was cancelled.", "error");
    } else {
      setFeedback(deleteFeedback, passkeyErrorMessage(error, error.message || "Failed to delete account. Password may be incorrect."), "error");
    }
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = "Delete permanently";
  }
}

// ── MFA / 2FA ────────────────────────────────────────────────────────────────

function generateBackupCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let part = (len) => Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  return `${part(4)}-${part(4)}`;
}

async function loadMfaStatus(userId) {
  const mfaStatus = document.getElementById("mfa-status");
  const startBtn = document.getElementById("start-mfa-btn");
  const disableBtn = document.getElementById("disable-mfa-btn");
  const generateCodesBtn = document.getElementById("generate-backup-codes-btn");

  try {
    const { data: factorData } = await supabase.auth.mfa.listFactors();
    const verified = (factorData?.totp || []).some(
      (f) => String(f?.status || "").toLowerCase() === "verified"
    );

    if (mfaStatus) mfaStatus.value = verified ? "Enabled" : "Not enabled";
    if (startBtn) startBtn.style.display = verified ? "none" : "";
    if (disableBtn) disableBtn.style.display = verified ? "" : "none";
    if (passwordUpdateMfaField) passwordUpdateMfaField.style.display = verified ? "" : "none";
    if (generateCodesBtn) generateCodesBtn.disabled = !verified;
    if (generateCodesBtn && !verified) {
      generateCodesBtn.title = "Enable 2FA first to generate backup codes.";
    }
  } catch {
    if (mfaStatus) mfaStatus.value = "Unable to check";
  }
}

function setMfaSetupMethod(method) {
  const useKey = method === "key";
  const qrPanel = document.getElementById("mfa-qr-method");
  const keyPanel = document.getElementById("mfa-key-method");
  const qrBtn = document.getElementById("mfa-method-qr");
  const keyBtn = document.getElementById("mfa-method-key");
  if (qrPanel) qrPanel.style.display = useKey ? "none" : "";
  if (keyPanel) keyPanel.style.display = useKey ? "" : "none";
  if (qrBtn) qrBtn.classList.toggle("primary", !useKey);
  if (keyBtn) keyBtn.classList.toggle("primary", useKey);
}

async function copyFieldValue(inputId, button) {
  const value = String(document.getElementById(inputId)?.value || "").trim();
  if (!value) return;
  const original = button?.textContent;
  try {
    await navigator.clipboard.writeText(value);
    if (button) button.textContent = "Copied";
  } catch {
    const field = document.getElementById(inputId);
    field?.select?.();
    if (button) button.textContent = "Select and copy";
  }
  window.setTimeout(() => {
    if (button && original) button.textContent = original;
  }, 1600);
}

async function startMfaEnrollment() {
  const mfaSetupPanel = document.getElementById("mfa-setup-panel");
  const mfaQrCode = document.getElementById("mfa-qr-code");
  const mfaSecret = document.getElementById("mfa-secret");
  const mfaFeedback = document.getElementById("mfa-feedback");
  const startBtn = document.getElementById("start-mfa-btn");

  try {
    if (startBtn) { startBtn.disabled = true; startBtn.textContent = "Setting up…"; }
    setFeedback(mfaFeedback, "", "");

    const { data: existingFactors } = await supabase.auth.mfa.listFactors();
    const verified = (existingFactors?.totp || []).filter(
      (factor) => String(factor?.status || "").toLowerCase() === "verified"
    );
    if (verified.length) {
      await loadMfaStatus(currentUserId);
      setFeedback(mfaFeedback, "Authenticator 2FA is already enabled on this account.", "success");
      if (startBtn) { startBtn.disabled = false; startBtn.textContent = "Set up authenticator app"; }
      return;
    }

    const seen = new Set();
    const candidates = [...(existingFactors?.all || []), ...(existingFactors?.totp || [])];
    for (const factor of candidates) {
      if (!factor?.id || seen.has(factor.id)) continue;
      seen.add(factor.id);
      const status = String(factor?.status || "").toLowerCase();
      const friendly = String(factor?.friendly_name || factor?.friendlyName || "").trim();
      if (status !== "verified" || !friendly) {
        await supabase.auth.mfa.unenroll({ factorId: factor.id }).catch(() => {});
      }
    }

    const friendlyName = `Maxcren-${Date.now().toString(36)}`;
    let data = null;
    let error = null;
    ({ data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      issuer: "Maxcren Music Services",
      friendlyName,
    }));
    if (error && /friendly name/i.test(String(error.message || ""))) {
      ({ data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "Maxcren Music Services",
        friendlyName: `Authenticator ${crypto.randomUUID().slice(0, 8)}`,
      }));
    }
    if (error) throw error;

    const qr = String(data?.totp?.qr_code || "");
    if (mfaQrCode) {
      if (qr.includes("<svg") && !qr.startsWith("data:")) {
        mfaQrCode.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`;
      } else {
        mfaQrCode.src = qr;
      }
    }
    const secret = String(data?.totp?.secret || "").replace(/\s/g, "");
    const uri = String(data?.totp?.uri || "").trim()
      || (secret
        ? `otpauth://totp/${encodeURIComponent("Maxcren Music Services")}:${encodeURIComponent(currentUserEmail || "Maxcren")}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent("Maxcren Music Services")}&digits=6&period=30`
        : "");
    if (mfaSecret) mfaSecret.value = secret;
    const mfaUri = document.getElementById("mfa-setup-uri");
    if (mfaUri) mfaUri.value = uri;
    const mfaAccount = document.getElementById("mfa-account-name");
    if (mfaAccount) mfaAccount.value = currentUserEmail || "Maxcren Music Services";
    setMfaSetupMethod("qr");

    // Store factor ID for verification step
    document.getElementById("mfa-setup-panel")?.setAttribute("data-factor-id", data.id);

    if (mfaSetupPanel) mfaSetupPanel.style.display = "block";
    document.getElementById("mfa-enroll-code")?.focus();
  } catch (error) {
    const msg = String(error.message || "");
    setFeedback(
      mfaFeedback,
      /mfa is not enabled|not enabled for this project|feature not enabled/i.test(msg)
        ? "Authenticator 2FA is turned off in Supabase Auth. Enable TOTP under Authentication → Multi-Factor, then try again."
        : (msg || "Unable to start 2FA setup."),
      "error"
    );
    if (startBtn) { startBtn.disabled = false; startBtn.textContent = "Set up authenticator app"; }
  }
}

async function verifyMfaEnrollment(userId) {
  const mfaSetupPanel = document.getElementById("mfa-setup-panel");
  const mfaEnrollCode = document.getElementById("mfa-enroll-code");
  const mfaFeedback = document.getElementById("mfa-feedback");
  const verifyBtn = document.getElementById("verify-mfa-btn");
  const factorId = mfaSetupPanel?.getAttribute("data-factor-id");

  const code = String(mfaEnrollCode?.value || "").trim();
  if (!code) {
    setFeedback(mfaFeedback, "Enter the 6-digit code from your authenticator app.", "error");
    mfaEnrollCode?.focus();
    return;
  }
  if (!factorId) {
    setFeedback(mfaFeedback, "Setup session expired. Please start over.", "error");
    return;
  }

  try {
    if (verifyBtn) { verifyBtn.disabled = true; verifyBtn.textContent = "Verifying…"; }

    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
    if (challengeError) throw challengeError;

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challengeData.id,
      code,
    });
    if (verifyError) throw verifyError;

    if (mfaSetupPanel) mfaSetupPanel.style.display = "none";
    await loadMfaStatus(userId);
    try {
      await generateAndShowBackupCodes(userId, mfaFeedback, true);
    } catch (backupError) {
      setFeedback(
        mfaFeedback,
        "2FA is enabled. Backup codes could not be saved automatically — generate them below.",
        "success"
      );
      console.warn("Backup code generation failed after 2FA enroll:", backupError);
    }
  } catch (error) {
    setFeedback(mfaFeedback, error.message || "Verification failed. Check the code and try again.", "error");
    if (verifyBtn) { verifyBtn.disabled = false; verifyBtn.textContent = "Enable 2FA"; }
  }
}

async function disableMfa(userId) {
  const mfaDisableCode = document.getElementById("mfa-disable-code");
  const mfaFeedback = document.getElementById("mfa-feedback");
  const disableBtn = document.getElementById("disable-mfa-btn");

  const code = String(mfaDisableCode?.value || "").trim();
  if (!code) {
    setFeedback(mfaFeedback, "Enter your current authenticator code to confirm.", "error");
    mfaDisableCode?.focus();
    return;
  }

  try {
    if (disableBtn) { disableBtn.disabled = true; disableBtn.textContent = "Disabling…"; }

    const { data: factorData, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) throw listError;

    const verifiedFactor = (factorData?.totp || []).find(
      (f) => String(f?.status || "").toLowerCase() === "verified"
    );
    if (!verifiedFactor) throw new Error("No active 2FA factor found on this account.");

    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: verifiedFactor.id });
    if (challengeError) throw challengeError;

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: verifiedFactor.id,
      challengeId: challengeData.id,
      code,
    });
    if (verifyError) throw verifyError;

    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: verifiedFactor.id });
    if (unenrollError) throw unenrollError;

    // Delete stored backup codes
    await supabase.from("mfa_backup_codes").delete().eq("user_id", userId);
    await revokeMfaDevices();

    if (mfaDisableCode) mfaDisableCode.value = "";
    setFeedback(mfaFeedback, "Two-factor authentication has been disabled.", "success");
    await loadMfaStatus(userId);
  } catch (error) {
    setFeedback(mfaFeedback, error.message || "Unable to disable 2FA. Check the code and try again.", "error");
  } finally {
    if (disableBtn) { disableBtn.disabled = false; disableBtn.textContent = "Disable 2FA"; }
  }
}

async function generateAndShowBackupCodes(userId, feedbackEl, isFirstTime = false) {
  const backupCodesPanel = document.getElementById("backup-codes-panel");
  const backupCodesList = document.getElementById("backup-codes-list");
  const backupCodesFeedback = feedbackEl || document.getElementById("backup-codes-feedback");
  const generateBtn = document.getElementById("generate-backup-codes-btn");

  try {
    if (generateBtn) { generateBtn.disabled = true; generateBtn.textContent = "Generating…"; }

    // Generate 8 fresh codes
    const codes = Array.from({ length: 8 }, generateBackupCode);

    // Delete old codes and insert new ones
    await supabase.from("mfa_backup_codes").delete().eq("user_id", userId);
    const rows = [];
    for (const code of codes) {
      rows.push({
        user_id: userId,
        code_hash: await hashBackupCode(code),
        used: false,
      });
    }
    const { error: insertError } = await supabase.from("mfa_backup_codes").insert(rows);
    if (insertError) throw insertError;

    // Display codes
    if (backupCodesList) {
      backupCodesList.innerHTML = "";
      codes.forEach((code) => {
        const el = document.createElement("code");
        el.textContent = code;
        el.style.cssText = "display:block; padding:0.4rem 0.6rem; background:color-mix(in srgb,var(--panel) 80%,transparent); border:1px solid var(--border); border-radius:8px; font-size:0.92rem; letter-spacing:0.05em; text-align:center;";
        backupCodesList.appendChild(el);
      });
    }

    if (backupCodesPanel) backupCodesPanel.style.display = "block";

    const msg = isFirstTime
      ? "2FA enabled! Save these backup codes — they let you sign in if you lose your phone."
      : "New backup codes generated. Your old codes are now invalid. Save these somewhere safe.";
    setFeedback(backupCodesFeedback, msg, "success");
  } catch (error) {
    setFeedback(backupCodesFeedback, error.message || "Unable to generate backup codes.", "error");
  } finally {
    if (generateBtn) { generateBtn.disabled = false; generateBtn.textContent = "Generate backup codes"; }
  }
}

let emailMfaPendingPurpose = "";

async function loadEmailMfaStatus() {
  const statusEl = document.getElementById("email-mfa-status");
  const enableBtn = document.getElementById("enable-email-mfa-btn");
  const disableBtn = document.getElementById("disable-email-mfa-btn");
  try {
    const status = await getEmailMfaStatus();
    if (statusEl) statusEl.value = status.enabled ? "Enabled" : "Not enabled";
    if (enableBtn) enableBtn.style.display = status.enabled ? "none" : "";
    if (disableBtn) disableBtn.style.display = status.enabled ? "" : "none";
  } catch {
    if (statusEl) statusEl.value = "Unable to check";
  }
}

async function startEmailMfaChange(purpose) {
  const feedback = document.getElementById("email-mfa-feedback");
  const sendBtn = document.getElementById(purpose === "disable" ? "disable-email-mfa-btn" : "enable-email-mfa-btn");
  const original = sendBtn?.textContent;
  try {
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = "Sending…";
    }
    await sendEmailMfaCode(purpose);
    emailMfaPendingPurpose = purpose;
    document.getElementById("email-mfa-code")?.focus();
    setFeedback(
      feedback,
      purpose === "disable"
        ? "We emailed a code to confirm turning email 2FA off. Enter it and click Verify email code."
        : "We emailed a code to enable email 2FA. Enter it and click Verify email code.",
      "success"
    );
  } catch (error) {
    setFeedback(feedback, error.message || "Unable to send the email code.", "error");
  } finally {
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.textContent = original || sendBtn.textContent;
    }
  }
}

async function confirmEmailMfaChange() {
  const feedback = document.getElementById("email-mfa-feedback");
  const codeInput = document.getElementById("email-mfa-code");
  const verifyBtn = document.getElementById("verify-email-mfa-btn");
  const code = String(codeInput?.value || "").trim();
  if (!emailMfaPendingPurpose) {
    setFeedback(feedback, "Send a code first to turn email 2FA on or off.", "info");
    return;
  }
  if (!/^\d{6}$/.test(code)) {
    setFeedback(feedback, "Enter the 6-digit code from your email.", "error");
    codeInput?.focus();
    return;
  }
  try {
    if (verifyBtn) {
      verifyBtn.disabled = true;
      verifyBtn.textContent = "Verifying…";
    }
    await verifyEmailMfaCode(code, emailMfaPendingPurpose);
    if (codeInput) codeInput.value = "";
    const enabled = emailMfaPendingPurpose === "enable";
    emailMfaPendingPurpose = "";
    if (enabled) await trustCurrentMfaDevice();
    else await revokeMfaDevices();
    await loadEmailMfaStatus();
    setFeedback(
      feedback,
      enabled ? "Email verification 2FA is now enabled." : "Email verification 2FA has been turned off.",
      "success"
    );
  } catch (error) {
    setFeedback(feedback, error.message || "That code could not be verified.", "error");
  } finally {
    if (verifyBtn) {
      verifyBtn.disabled = false;
      verifyBtn.textContent = "Verify email code";
    }
  }
}

async function loadPasskeyMfaStatus() {
  const statusEl = document.getElementById("passkey-mfa-status");
  const listEl = document.getElementById("passkey-mfa-list");
  const addBtn = document.getElementById("add-passkey-mfa-btn");
  if (!passkeysAreSupported()) {
    if (statusEl) statusEl.value = "Not supported in this browser";
    if (addBtn) addBtn.disabled = true;
    return;
  }
  const status = await getPasskeyMfaStatus();
  if (statusEl) {
    statusEl.value = status.enabled
      ? `${status.count} passkey${status.count === 1 ? "" : "s"} registered`
      : "Not enabled";
  }
  if (listEl) {
    listEl.replaceChildren();
    (status.passkeys || []).forEach((item) => {
      const li = document.createElement("li");
      li.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:0.75rem;margin:0 0 0.5rem;";
      const label = document.createElement("span");
      label.textContent = item.friendly_name || "Passkey";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button ghost";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => removePasskeyMfa(item.id));
      li.append(label, remove);
      listEl.appendChild(li);
    });
  }
}

let passkeyRegisterCache = { at: 0, options: null };
let passkeyRegisterInFlight = null;
const PASSKEY_OPTIONS_TTL_MS = 90_000;

async function prefetchPasskeyRegisterOptions() {
  if (passkeyRegisterCache.options && Date.now() - passkeyRegisterCache.at < PASSKEY_OPTIONS_TTL_MS) {
    return passkeyRegisterCache.options;
  }
  if (passkeyRegisterInFlight) return passkeyRegisterInFlight;
  passkeyRegisterInFlight = invokePasskeyMfa({ action: "register-options" })
    .then((data) => {
      passkeyRegisterCache = { at: Date.now(), options: data.options };
      return data.options;
    })
    .finally(() => {
      passkeyRegisterInFlight = null;
    });
  return passkeyRegisterInFlight;
}

function takePasskeyRegisterOptions() {
  if (passkeyRegisterCache.options && Date.now() - passkeyRegisterCache.at < PASSKEY_OPTIONS_TTL_MS) {
    const options = passkeyRegisterCache.options;
    passkeyRegisterCache = { at: 0, options: null };
    return options;
  }
  return null;
}

async function addPasskeyMfa() {
  const feedback = document.getElementById("passkey-mfa-feedback");
  const addBtn = document.getElementById("add-passkey-mfa-btn");
  try {
    setFeedback(feedback, "", "");
    let options = takePasskeyRegisterOptions();
    if (!options) {
      await prefetchPasskeyRegisterOptions();
      setFeedback(feedback, "Windows Hello is ready. Click Add a passkey again.", "info");
      return;
    }
    try { window.focus(); addBtn?.focus(); } catch { /* ignore */ }
    const credential = await createPasskeyCredential(options);
    if (addBtn) {
      addBtn.disabled = true;
      addBtn.textContent = "Saving passkey…";
    }
    await invokePasskeyMfa({ action: "register-verify", credential, friendly_name: "Windows Hello" });
    await trustCurrentMfaDevice();
    await loadPasskeyMfaStatus();
    setFeedback(feedback, "Passkey 2FA is now enabled with Windows Hello on this device.", "success");
  } catch (error) {
    if (isPasskeyUserCancel(error)) {
      setFeedback(feedback, "Passkey setup was cancelled.", "info");
    } else {
      setFeedback(feedback, passkeyErrorMessage(error, "Unable to add a passkey."), "error");
    }
  } finally {
    if (addBtn) {
      addBtn.disabled = false;
      addBtn.textContent = "Add a passkey";
    }
  }
}

async function removePasskeyMfa(id) {
  const feedback = document.getElementById("passkey-mfa-feedback");
  const ok = window.confirm("Remove this passkey? You will need another 2FA method to sign in if this was your only passkey.");
  if (!ok) return;
  try {
    await invokePasskeyMfa({ action: "delete", id });
    await loadPasskeyMfaStatus();
    setFeedback(feedback, "Passkey removed.", "success");
  } catch (error) {
    setFeedback(feedback, error.message || "Unable to remove that passkey.", "error");
  }
}

function initPasskeyMfa() {
  loadPasskeyMfaStatus();
  const addBtn = document.getElementById("add-passkey-mfa-btn");
  addBtn?.addEventListener("pointerdown", () => {
    if (!passkeyRegisterCache.options) prefetchPasskeyRegisterOptions().catch(() => {});
  });
  addBtn?.addEventListener("click", addPasskeyMfa);
  prefetchPasskeyRegisterOptions().catch(() => {});
}

function initEmailMfa() {
  loadEmailMfaStatus();
  document.getElementById("enable-email-mfa-btn")?.addEventListener("click", () => startEmailMfaChange("enable"));
  document.getElementById("disable-email-mfa-btn")?.addEventListener("click", () => startEmailMfaChange("disable"));
  document.getElementById("verify-email-mfa-btn")?.addEventListener("click", confirmEmailMfaChange);
}

const MFA_PRIORITY_LABELS = {
  passkey: "Passkey (Windows Hello)",
  totp: "Authenticator app",
  email: "Email code",
};

function readMfaPriorityFromList() {
  return Array.from(document.querySelectorAll("#mfa-priority-list li[data-method]"))
    .map((row) => row.dataset.method);
}

function renderMfaPriorityList(order) {
  const list = document.getElementById("mfa-priority-list");
  if (!list) return;
  list.replaceChildren();
  normalizeMfaMethodPriority(order).forEach((method, index, all) => {
    const li = document.createElement("li");
    li.dataset.method = method;
    li.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:0.75rem;margin:0 0 0.45rem;";
    const label = document.createElement("span");
    label.textContent = `${index + 1}. ${MFA_PRIORITY_LABELS[method] || method}`;
    const actions = document.createElement("span");
    actions.style.cssText = "display:flex;gap:0.35rem;";
    const up = document.createElement("button");
    up.type = "button";
    up.className = "button ghost";
    up.textContent = "Up";
    up.disabled = index === 0;
    up.addEventListener("click", () => {
      const next = readMfaPriorityFromList();
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      renderMfaPriorityList(next);
    });
    const down = document.createElement("button");
    down.type = "button";
    down.className = "button ghost";
    down.textContent = "Down";
    down.disabled = index === all.length - 1;
    down.addEventListener("click", () => {
      const next = readMfaPriorityFromList();
      [next[index + 1], next[index]] = [next[index], next[index + 1]];
      renderMfaPriorityList(next);
    });
    actions.append(up, down);
    li.append(label, actions);
    list.appendChild(li);
  });
}

async function loadMfaPriority() {
  const order = await getMfaMethodPriority();
  renderMfaPriorityList(order);
}

async function saveMfaPriority(userId) {
  const feedback = document.getElementById("mfa-priority-feedback");
  try {
    await saveMfaMethodPriority(userId, readMfaPriorityFromList());
    setFeedback(feedback, "Saved. The next sign-in will use this order.", "success");
  } catch (error) {
    setFeedback(feedback, error.message || "Unable to save 2FA order.", "error");
  }
}

function initMfaPriority(userId) {
  loadMfaPriority().catch(() => renderMfaPriorityList([]));
  document.getElementById("save-mfa-priority-btn")?.addEventListener("click", () => saveMfaPriority(userId));
}

function initMfa(userId) {
  loadMfaStatus(userId);
  initEmailMfa();
  initPasskeyMfa();
  initMfaPriority(userId);

  const mfaFeedback = document.getElementById("mfa-feedback");
  const startBtn = document.getElementById("start-mfa-btn");
  const verifyBtn = document.getElementById("verify-mfa-btn");
  const cancelBtn = document.getElementById("cancel-mfa-btn");
  const disableBtn = document.getElementById("disable-mfa-btn");
  const generateBtn = document.getElementById("generate-backup-codes-btn");
  const copyCodesBtn = document.getElementById("copy-backup-codes-btn");
  const closeCodesBtn = document.getElementById("close-backup-codes-btn");
  const backupCodesFeedback = document.getElementById("backup-codes-feedback");

  startBtn?.addEventListener("click", startMfaEnrollment);
  document.getElementById("mfa-method-qr")?.addEventListener("click", () => setMfaSetupMethod("qr"));
  document.getElementById("mfa-method-key")?.addEventListener("click", () => setMfaSetupMethod("key"));
  verifyBtn?.addEventListener("click", () => verifyMfaEnrollment(userId));
  cancelBtn?.addEventListener("click", () => {
    const panel = document.getElementById("mfa-setup-panel");
    if (panel) panel.style.display = "none";
    document.getElementById("start-mfa-btn").disabled = false;
    document.getElementById("start-mfa-btn").textContent = "Set up authenticator app";
    setFeedback(mfaFeedback, "", "");
  });
  disableBtn?.addEventListener("click", () => disableMfa(userId));
  generateBtn?.addEventListener("click", () => generateAndShowBackupCodes(userId));
  copyCodesBtn?.addEventListener("click", async () => {
    const codes = Array.from(
      document.getElementById("backup-codes-list")?.querySelectorAll("code") || []
    ).map((el) => el.textContent).join("\n");
    try {
      await navigator.clipboard.writeText(codes);
      copyCodesBtn.textContent = "✓ Copied!";
      setTimeout(() => { copyCodesBtn.textContent = "Copy all codes"; }, 2000);
    } catch {
      setFeedback(backupCodesFeedback, "Copy failed — select and copy the codes manually.", "error");
    }
  });
  closeCodesBtn?.addEventListener("click", () => {
    const panel = document.getElementById("backup-codes-panel");
    if (panel) panel.style.display = "none";
  });
}

async function loadNotes() {
  if (!currentUserId) return;
  const { data, error } = await supabase
    .from("dashboard_notes")
    .select("id, body, created_at")
    .eq("user_id", currentUserId)
    .order("created_at", { ascending: false });
  if (error) {
    setFeedback(notesFeedback, "Could not load notes. Try refreshing the page.", "error");
    return;
  }
  renderNotes(data || []);
}

function renderNotes(notes) {
  if (!notesList) return;
  if (!notes.length) {
    notesList.innerHTML = "<p style=\"text-align:center;opacity:0.5;padding:1rem 0;\">No notes yet. Write something above and hit Save.</p>";
    return;
  }
  notesList.innerHTML = notes
    .map((note) => {
      const dateStr = new Date(note.created_at).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      return (
        `<div class="note-item" data-note-id="${esc(String(note.id))}">` +
        `<div class="note-meta">` +
        `<span style="font-size:0.78rem;opacity:0.55;">${esc(dateStr)}</span>` +
        `<button class="note-delete-btn" aria-label="Delete note" data-delete-note="${esc(String(note.id))}">&#x2715;</button>` +
        `</div>` +
        `<p style="margin:0.4rem 0 0;white-space:pre-wrap;">${esc(note.body)}</p>` +
        `</div>`
      );
    })
    .join("");
  notesList.querySelectorAll("[data-delete-note]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const noteId = btn.getAttribute("data-delete-note");
      if (noteId) deleteNote(Number(noteId));
    });
  });
}

async function saveNote() {
  if (!currentUserId || !notesInput) return;
  const body = notesInput.value.trim();
  if (!body) {
    setFeedback(notesFeedback, "Write something before saving.", "error");
    return;
  }
  if (saveNotesBtn) {
    saveNotesBtn.disabled = true;
    saveNotesBtn.textContent = "Saving\u2026";
  }
  const { error } = await supabase
    .from("dashboard_notes")
    .insert({ user_id: currentUserId, body });
  if (error) {
    setFeedback(notesFeedback, "Could not save note. Please try again.", "error");
  } else {
    notesInput.value = "";
    setFeedback(notesFeedback, "Note saved.", "success");
    await loadNotes();
  }
  if (saveNotesBtn) {
    saveNotesBtn.disabled = false;
    saveNotesBtn.textContent = "Save Note";
  }
}

async function deleteNote(noteId) {
  if (!currentUserId) return;
  const { error } = await supabase
    .from("dashboard_notes")
    .delete()
    .eq("id", noteId)
    .eq("user_id", currentUserId);
  if (error) {
    setFeedback(notesFeedback, "Could not delete note. Please try again.", "error");
    return;
  }
  await loadNotes();
}

async function clearAllNotes() {
  if (!currentUserId) return;
  if (!window.confirm("Delete all notes? This cannot be undone.")) return;
  if (clearNotesBtn) {
    clearNotesBtn.disabled = true;
    clearNotesBtn.textContent = "Clearing\u2026";
  }
  const { error } = await supabase
    .from("dashboard_notes")
    .delete()
    .eq("user_id", currentUserId);
  if (error) {
    setFeedback(notesFeedback, "Could not clear notes. Please try again.", "error");
  } else {
    setFeedback(notesFeedback, "All notes cleared.", "success");
    renderNotes([]);
  }
  if (clearNotesBtn) {
    clearNotesBtn.disabled = false;
    clearNotesBtn.textContent = "Clear All";
  }
}

async function init() {
  initAppearanceStudio();

  const session = await requireAuth("/auth");
  if (!session) return;

  // Display and store user's email
  currentUserEmail = session.user?.email || "";
  if (emailDisplay) {
    emailDisplay.value = currentUserEmail;
  }

  const userId = session.user?.id;
  if (!userId) {
    setFeedback(settingsFeedback, "Unable to load account data. Please try refreshing.", "error");
    return;
  }

  currentUserId = userId;

  const returnParams = new URLSearchParams(window.location.search);
  const returnedSessionId = String(returnParams.get("session_id") || "").trim();

  // Load all account data
  await Promise.allSettled([
    loadAccountOverview(session),
    loadSubscriptionStatus({ sessionId: returnedSessionId }),
    loadCommunicationPreferences(userId),
    loadHistorySnapshot(userId),
    loadProfileSection(userId),
    loadNotes(),
  ]);

  handleAccountReturnState();

  loadReferralSnapshot(userId);
  initSectionNav();
  initMfa(userId);

  // Event listeners
  updatePasswordBtn?.addEventListener("click", handlePasswordUpdate);
  currentPasswordInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });
  changePasswordInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });
  confirmChangePasswordInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });

  profileForm?.addEventListener("submit", handleProfileSave);
  updatePreferencesBtn.addEventListener("click", () => updateCommunicationPreferences(userId));
  exportDataBtn.addEventListener("click", () => exportUserData(userId));

  manageSubscriptionBtn?.addEventListener("click", async () => {
    if (currentSubscriptionSnapshot.active) {
      await openBillingPortal(manageSubscriptionBtn);
      return;
    }

    openSubscriptionModal();
  });

  cancelSubscriptionBtn?.addEventListener("click", () => {
    closeSubscriptionModal();
  });

  startSubscriptionBtn?.addEventListener("click", async () => {
    await startSubscriptionCheckout(startSubscriptionBtn, "pro");
  });

  upgradeStudioBtn?.addEventListener("click", async () => {
    await startSubscriptionCheckout(upgradeStudioBtn, "studio");
  });

  strategyConsultationBtn?.addEventListener("click", () => {
    window.location.href = "/dashboard?request=strategy";
  });

  subscriptionModal?.addEventListener("click", (e) => {
    if (e.target === subscriptionModal) {
      closeSubscriptionModal();
    }
  });

  paymentMethodBtn?.addEventListener("click", async () => {
    if (currentSubscriptionSnapshot.customerExists) {
      await openBillingPortal(paymentMethodBtn);
      return;
    }

    document.querySelector("#subscription")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("subscription");
    openSubscriptionModal();
    setFeedback(billingFeedback, "Start secure checkout to add a saved payment method.", "error");
  });

  appearanceCenterBtn?.addEventListener("click", () => {
    document.querySelector("#appearance")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("appearance");
  });

  billingOpenBtn?.addEventListener("click", async () => {
    await openBillingPortal(billingOpenBtn);
  });

  billingRefreshBtn?.addEventListener("click", async () => {
    await refreshBillingStatus(billingRefreshBtn);
  });

  orderHistoryBtn?.addEventListener("click", () => {
    window.location.href = "/dashboard#history-feedback";
  });

  referralCenterBtn?.addEventListener("click", () => {
    document.querySelector("#referrals")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("referrals");
  });

  copyReferralBtn?.addEventListener("click", async () => {
    if (!referralLink?.value) return;
    const originalText = copyReferralBtn.textContent;
    try {
      await navigator.clipboard.writeText(referralLink.value);
      copyReferralBtn.textContent = "\u2713 Copied!";
      copyReferralBtn.disabled = true;
      copyReferralBtn.style.borderColor = "var(--accent)";
      copyReferralBtn.style.color = "var(--accent)";
      setTimeout(() => {
        copyReferralBtn.textContent = originalText;
        copyReferralBtn.disabled = false;
        copyReferralBtn.style.borderColor = "";
        copyReferralBtn.style.color = "";
      }, 2200);
    } catch {
      copyReferralBtn.textContent = "Copy failed";
      setTimeout(() => {
        copyReferralBtn.textContent = originalText;
      }, 2000);
    }
  });

  shareTwitterBtn?.addEventListener("click", () => {
    const url = encodeURIComponent(referralLink?.value || '');
    const text = encodeURIComponent("Join me on Maxcren Music Services. Use my referral link to get started, and I can earn referral credits when you book your first service.");
    window.open(`https://twitter.com/intent/tweet?url=${url}&text=${text}`, '_blank');
  });

  shareFacebookBtn?.addEventListener("click", () => {
    const url = encodeURIComponent(referralLink?.value || '');
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}`, '_blank');
  });

  saveNotesBtn?.addEventListener("click", saveNote);
  clearNotesBtn?.addEventListener("click", clearAllNotes);
  notesCenterBtn?.addEventListener("click", () => {
    document.querySelector("#notes")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("notes");
  });

  deleteAccountBtn.addEventListener("click", showModal);
  cancelDeleteBtn.addEventListener("click", hideModal);
  confirmDeleteBtn.addEventListener("click", deleteAccount);
  signOutBtn.addEventListener("click", async () => {
    await signOut();
    window.location.href = "/auth";
  });

  document.getElementById("sign-out-all-btn")?.addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    const feedback = document.getElementById("sessions-feedback");
    const confirmed = window.confirm(
      window.i18n?.t("settings.sign_out_all_confirm", "This signs you out on every device, including this one. Continue?")
      || "This signs you out on every device, including this one. Continue?",
    );
    if (!confirmed) return;
    const original = btn.textContent;
    try {
      btn.disabled = true;
      btn.textContent = "Signing out…";
      await signOutAllDevices();
      window.location.href = "/auth";
    } catch (error) {
      setFeedback(feedback, error.message || "Unable to sign out of all devices.", "error");
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  // Close modal when clicking outside
  deleteModal.addEventListener("click", (e) => {
    if (e.target === deleteModal) hideModal();
  });
}

init().catch((error) => {
  console.error("Failed to initialize account settings:", error);
});
