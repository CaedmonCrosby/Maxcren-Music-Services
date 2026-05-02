import { 
  clearDashboardNotes,
  createDashboardNote,
  getSubscriptionStatusSnapshot,
  getSession, 
  requireAuth, 
  updateUserPassword,
  signInWithEmail,
  signOut,
  supabase,
  listDashboardNotes,
  getProfile,
  getNewsletterSubscription,
  setNewsletterSubscription,
  upsertProfile,
  deleteDashboardNote as deleteDashboardNoteRecord,
} from "./supabase-client.js";
import { formatLocalDate, formatLocalDateTime } from "./date-formatting.js";
import { renderFeedbackMessage } from "./error-reporting.js";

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
const paymentMethodBtn = document.getElementById("payment-method-btn");
const billingOpenBtn = document.getElementById("billing-open-btn");
const billingRefreshBtn = document.getElementById("billing-refresh-btn");
const billingFeedback = document.getElementById("billing-feedback");
const orderHistoryBtn = document.getElementById("order-history-btn");
const referralCenterBtn = document.getElementById("referral-center-btn");
const appearanceCenterBtn = document.getElementById("appearance-center-btn");
const profileCenterBtn = document.getElementById("profile-center-btn");
const notesCenterBtn = document.getElementById("notes-center-btn");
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
const updatePreferencesBtn = document.getElementById("update-preferences-btn");
const communicationsFeedback = document.getElementById("communications-feedback");
const currentPasswordInput = document.getElementById("current-password");
const changePasswordInput = document.getElementById("change-password");
const updatePasswordBtn = document.getElementById("update-password-btn");
const mfaStatusInput = document.getElementById("mfa-status");
const mfaDisableCodeInput = document.getElementById("mfa-disable-code");
const mfaSetupPanel = document.getElementById("mfa-setup-panel");
const mfaQrCode = document.getElementById("mfa-qr-code");
const mfaSecretInput = document.getElementById("mfa-secret");
const mfaEnrollCodeInput = document.getElementById("mfa-enroll-code");
const startMfaBtn = document.getElementById("start-mfa-btn");
const verifyMfaBtn = document.getElementById("verify-mfa-btn");
const cancelMfaBtn = document.getElementById("cancel-mfa-btn");
const disableMfaBtn = document.getElementById("disable-mfa-btn");
const mfaFeedback = document.getElementById("mfa-feedback");
const exportDataBtn = document.getElementById("export-data-btn");
const settingsFeedback = document.getElementById("settings-feedback");
const subscriptionFeedback = document.getElementById("subscription-feedback");
const subscriptionBenefitsNote = document.getElementById("subscription-benefits-note");
const subscriptionStatusField = document.getElementById("subscription-status-field");
const subscriptionNextBillingField = document.getElementById("subscription-next-billing-field");
const profileForm = document.getElementById("profile-form");
const profileFeedback = document.getElementById("profile-feedback");
const notesInput = document.getElementById("notes-input");
const notesList = document.getElementById("notes-list");
const notesSyncStatus = document.getElementById("notes-sync-status");
const notesFeedback = document.getElementById("notes-feedback");
const saveNotesBtn = document.getElementById("save-notes-btn");
const clearNotesBtn = document.getElementById("clear-notes-btn");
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

const deleteModal = document.getElementById("delete-modal");
const confirmEmailInput = document.getElementById("confirm-email");
const confirmPasswordInput = document.getElementById("confirm-password");
const confirmDeleteBtn = document.getElementById("confirm-delete-btn");
const cancelDeleteBtn = document.getElementById("cancel-delete-btn");
const deleteFeedback = document.getElementById("delete-feedback");
const navLinks = Array.from(document.querySelectorAll(".nav-link"));
const themeOptionButtons = Array.from(document.querySelectorAll("[data-theme-option]"));

let currentUserEmail = "";
let currentUserId = "";
let currentMfaFactor = null;
let pendingMfaFactor = null;
let currentMfaLevel = "aal1";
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
let syncedAppearanceTheme = null;
let navProgressFrame = 0;
let currentSubscriptionSnapshot = { ...DEFAULT_SUBSCRIPTION_SNAPSHOT };
let accountNotes = [];
let accountNotesStorageMode = "cloud";

function setFeedback(element, message, type = "success") {
  if (!element) return;
  renderFeedbackMessage(element, message, {
    isError: type === "error",
    source: "Account settings",
  });
  element.style.display = message ? "block" : "none";
  element.className = `feedback ${type}`;
}

function formatDate(dateString) {
  return formatLocalDate(dateString, {}, "Never");
}

function formatDateTime(dateString) {
  return formatLocalDateTime(dateString, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }, "Not available");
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

function normalizeMfaQrCode(qrCode) {
  const value = String(qrCode || "").trim();
  if (!value) {
    return "";
  }

  if (value.startsWith("data:") || value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }

  if (value.startsWith("<svg")) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(value)}`;
  }

  return value;
}

function getTotpFactors(factorData) {
  const totpFactors = Array.isArray(factorData?.totp) ? factorData.totp : [];
  const verified = totpFactors.find((factor) => String(factor?.status || "").toLowerCase() === "verified") || null;
  const pending = verified
    ? null
    : totpFactors.find((factor) => String(factor?.status || "").toLowerCase() !== "verified") || null;

  return { verified, pending };
}

function renderMfaState() {
  if (mfaStatusInput) {
    if (currentMfaFactor) {
      mfaStatusInput.value = currentMfaLevel === "aal2"
        ? "Enabled and verified for this session"
        : "Enabled";
    } else if (pendingMfaFactor) {
      mfaStatusInput.value = "Setup in progress";
    } else {
      mfaStatusInput.value = "Not enabled";
    }
  }

  if (startMfaBtn) {
    startMfaBtn.disabled = Boolean(currentMfaFactor || pendingMfaFactor);
    startMfaBtn.textContent = currentMfaFactor
      ? "Authenticator app connected"
      : (pendingMfaFactor ? "Setup in progress" : "Set up authenticator app");
  }

  if (disableMfaBtn) {
    disableMfaBtn.disabled = !currentMfaFactor;
  }

  if (mfaSetupPanel) {
    mfaSetupPanel.style.display = pendingMfaFactor ? "block" : "none";
  }

  if (mfaQrCode) {
    const qrCodeSrc = normalizeMfaQrCode(pendingMfaFactor?.totp?.qr_code);
    if (qrCodeSrc) {
      mfaQrCode.src = qrCodeSrc;
      mfaQrCode.style.display = "block";
    } else {
      mfaQrCode.removeAttribute("src");
      mfaQrCode.style.display = "none";
    }
  }

  if (mfaSecretInput) {
    mfaSecretInput.value = pendingMfaFactor?.totp?.secret || "";
  }

  if (!pendingMfaFactor && mfaEnrollCodeInput) {
    mfaEnrollCodeInput.value = "";
  }
}

async function loadMfaState({ preserveFeedback = false } = {}) {
  try {
    const [factorsResponse, assuranceResponse] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);

    if (factorsResponse.error) throw factorsResponse.error;
    if (assuranceResponse.error) throw assuranceResponse.error;

    const { verified, pending } = getTotpFactors(factorsResponse.data);
    currentMfaFactor = verified;
    pendingMfaFactor = pending;
    currentMfaLevel = String(assuranceResponse.data?.currentLevel || "aal1");
    renderMfaState();

    if (!preserveFeedback) {
      setFeedback(mfaFeedback, "", "success");
    }
  } catch (error) {
    currentMfaFactor = null;
    pendingMfaFactor = null;
    currentMfaLevel = "aal1";
    renderMfaState();
    console.error("Error loading MFA state:", error);
    setFeedback(mfaFeedback, error.message || "Unable to load two-factor settings.", "error");
  }
}

async function startMfaEnrollment() {
  setFeedback(mfaFeedback, "", "success");

  if (currentMfaFactor) {
    setFeedback(mfaFeedback, "Two-factor authentication is already enabled for this account.", "success");
    return;
  }

  if (pendingMfaFactor?.id) {
    renderMfaState();
    setFeedback(mfaFeedback, "Finish setup by entering the current code from your authenticator app.", "success");
    mfaEnrollCodeInput?.focus();
    return;
  }

  try {
    await runButtonAction(startMfaBtn, "Preparing...", async () => {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Maxcren Authenticator",
      });

      if (error) throw error;

      pendingMfaFactor = data || null;
      renderMfaState();
      setFeedback(mfaFeedback, "Scan the QR code, then enter the current 6-digit code to finish enabling two-factor authentication.", "success");
      mfaEnrollCodeInput?.focus();
    });
  } catch (error) {
    setFeedback(mfaFeedback, error.message || "Unable to start two-factor setup.", "error");
  }
}

async function verifyMfaEnrollment() {
  const factorId = pendingMfaFactor?.id;
  const code = String(mfaEnrollCodeInput?.value || "").trim();

  if (!factorId) {
    setFeedback(mfaFeedback, "Start authenticator setup first.", "error");
    return;
  }

  if (!code) {
    setFeedback(mfaFeedback, "Enter the 6-digit code from your authenticator app.", "error");
    mfaEnrollCodeInput?.focus();
    return;
  }

  try {
    await runButtonAction(verifyMfaBtn, "Enabling...", async () => {
      const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challengeData?.id,
        code,
      });
      if (verifyError) throw verifyError;

      pendingMfaFactor = null;
      await loadMfaState({ preserveFeedback: true });
      setFeedback(mfaFeedback, "Two-factor authentication is now enabled for future sign-ins.", "success");
    });
  } catch (error) {
    setFeedback(mfaFeedback, error.message || "Unable to verify the authenticator code.", "error");
  }
}

async function cancelMfaEnrollment() {
  const factorId = pendingMfaFactor?.id;

  if (!factorId) {
    pendingMfaFactor = null;
    renderMfaState();
    return;
  }

  try {
    await runButtonAction(cancelMfaBtn, "Cancelling...", async () => {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;

      pendingMfaFactor = null;
      await loadMfaState({ preserveFeedback: true });
      setFeedback(mfaFeedback, "Authenticator app setup cancelled.", "success");
    });
  } catch (error) {
    setFeedback(mfaFeedback, error.message || "Unable to cancel authenticator setup.", "error");
  }
}

async function disableMfa() {
  const factorId = currentMfaFactor?.id;
  const code = String(mfaDisableCodeInput?.value || "").trim();

  if (!factorId) {
    setFeedback(mfaFeedback, "Two-factor authentication is not enabled on this account.", "error");
    return;
  }

  if (!code) {
    setFeedback(mfaFeedback, "Enter your current authenticator code to disable two-factor authentication.", "error");
    mfaDisableCodeInput?.focus();
    return;
  }

  try {
    await runButtonAction(disableMfaBtn, "Disabling...", async () => {
      const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challengeData?.id,
        code,
      });
      if (verifyError) throw verifyError;

      const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId });
      if (unenrollError) throw unenrollError;

      currentMfaFactor = null;
      currentMfaLevel = "aal1";
      if (mfaDisableCodeInput) {
        mfaDisableCodeInput.value = "";
      }

      await loadMfaState({ preserveFeedback: true });
      setFeedback(mfaFeedback, "Two-factor authentication has been turned off.", "success");
    });
  } catch (error) {
    setFeedback(mfaFeedback, error.message || "Unable to disable two-factor authentication.", "error");
  }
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
}

function closeSubscriptionModal() {
  subscriptionModal?.classList.remove("active");
  subscriptionModal?.setAttribute("aria-hidden", "true");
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
      : (snapshot.customerExists ? "Restart Pro" : "Upgrade to Pro");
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

function getNotesStorageKey(userId = currentUserId) {
  return userId ? `dashboard_notes_${userId}` : null;
}

function normalizeNotes(notes) {
  return (Array.isArray(notes) ? notes : [])
    .map((note) => ({
      id: String(note?.id ?? ""),
      text: String(note?.text ?? note?.body ?? "").trim(),
      created_at: note?.created_at || new Date().toISOString(),
    }))
    .filter((note) => note.id && note.text);
}

function getNoteSignature(note) {
  return `${note.text}::${note.created_at}`;
}

function readLocalNotes(userId = currentUserId) {
  const storageKey = getNotesStorageKey(userId);
  if (!storageKey) return [];

  try {
    return normalizeNotes(JSON.parse(localStorage.getItem(storageKey) || "[]"));
  } catch {
    return [];
  }
}

function writeLocalNotes(notes, userId = currentUserId) {
  const storageKey = getNotesStorageKey(userId);
  if (!storageKey) return;

  try {
    localStorage.setItem(storageKey, JSON.stringify(normalizeNotes(notes)));
  } catch {
    // Ignore storage failures and keep the in-memory state.
  }
}

function updateNotesSyncStatus() {
  if (!notesSyncStatus) return;

  notesSyncStatus.textContent = accountNotesStorageMode === "cloud"
    ? "Synced to your portal account and available on any signed-in device."
    : "Using browser-only fallback notes until the online notes table is available.";
}

function setNotesState(notes, storageMode = accountNotesStorageMode) {
  accountNotes = normalizeNotes(notes);
  accountNotesStorageMode = storageMode;
  updateNotesSyncStatus();
}

function renderNotes() {
  if (!notesList) return;

  notesList.innerHTML = "";

  if (!accountNotes.length) {
    notesList.innerHTML = `
      <div class="empty-state">
        <strong>No notes yet</strong>
        <p>Saved notes will appear here for quick reference across your signed-in devices.</p>
      </div>
    `;
    return;
  }

  accountNotes.forEach((note) => {
    const item = document.createElement("article");
    item.className = "note-item";

    const body = document.createElement("p");
    body.textContent = note.text;

    const meta = document.createElement("div");
    meta.className = "note-meta";

    const timestamp = document.createElement("span");
    timestamp.textContent = formatDateTime(note.created_at);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "note-delete-btn";
    removeButton.dataset.noteId = note.id;
    removeButton.textContent = "Delete";

    meta.append(timestamp, removeButton);
    item.append(body, meta);
    notesList.appendChild(item);
  });
}

function saveNoteLocally(text) {
  const nextNotes = normalizeNotes([
    {
      id: crypto.randomUUID(),
      text,
      created_at: new Date().toISOString(),
    },
    ...accountNotes,
  ]);

  writeLocalNotes(nextNotes);
  setNotesState(nextNotes, "local");
}

function deleteNoteLocally(noteId) {
  const nextNotes = accountNotes.filter((note) => note.id !== noteId);
  writeLocalNotes(nextNotes);
  setNotesState(nextNotes, "local");
}

function clearNotesLocally() {
  writeLocalNotes([]);
  setNotesState([], "local");
}

function populateProfileForm(profile = {}) {
  if (!profileForm) return;

  profileForm.full_name.value = profile?.full_name || "";
  profileForm.username.value = profile?.username || "";
  profileForm.preferred_contact.value = profile?.preferred_contact || "email";
}

async function loadWorkspaceNotes(userId) {
  const localNotes = readLocalNotes(userId);

  try {
    let remoteNotes = normalizeNotes(await listDashboardNotes(userId));

    if (localNotes.length) {
      const remoteSignatures = new Set(remoteNotes.map(getNoteSignature));
      const notesToImport = localNotes.filter((note) => !remoteSignatures.has(getNoteSignature(note)));

      if (notesToImport.length) {
        for (const note of notesToImport.slice().reverse()) {
          const createdNote = await createDashboardNote(userId, note.text, note.created_at);
          remoteNotes.unshift({
            id: createdNote.id,
            text: createdNote.body,
            created_at: createdNote.created_at,
          });
        }

        writeLocalNotes([], userId);
        setFeedback(notesFeedback, "Local notes were moved into your portal account.", "success");
      }
    }

    setNotesState(remoteNotes, "cloud");
    renderNotes();
  } catch (error) {
    console.warn("Account settings notes falling back to local storage.", error);
    setNotesState(localNotes, "local");
    renderNotes();
    setFeedback(
      notesFeedback,
      "Online notes are not available yet. Using this browser as a fallback until the notes table is available.",
      "error"
    );
  }
}

async function handleProfileSave(event) {
  event.preventDefault();

  if (!profileForm || !currentUserId) return;

  const submitButton = document.getElementById("profile-save-btn");
  const formData = new FormData(profileForm);
  const preferredContact = String(formData.get("preferred_contact") || "email").trim();
  const allowedContacts = new Set(["email", "email_portal", "portal"]);

  try {
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Saving...";
    }

    await upsertProfile(currentUserId, {
      full_name: String(formData.get("full_name") || "").trim() || null,
      username: String(formData.get("username") || "").trim() || null,
      preferred_contact: allowedContacts.has(preferredContact) ? preferredContact : "email",
    });

    const profile = await getProfile(currentUserId);
    populateProfileForm(profile);
    setFeedback(profileFeedback, "Profile updated.", "success");
  } catch (error) {
    setFeedback(profileFeedback, error.message || "Unable to save profile.", "error");
  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "Save Profile";
    }
  }
}

async function handleSaveNote() {
  if (!notesInput || !currentUserId) return;

  const value = notesInput.value.trim();
  if (!value) {
    setFeedback(notesFeedback, "Write a note before saving.", "error");
    return;
  }

  try {
    if (saveNotesBtn) {
      saveNotesBtn.disabled = true;
      saveNotesBtn.textContent = "Saving...";
    }

    if (accountNotesStorageMode === "cloud") {
      const createdNote = await createDashboardNote(currentUserId, value);
      setNotesState(
        [
          {
            id: createdNote.id,
            text: createdNote.body,
            created_at: createdNote.created_at,
          },
          ...accountNotes,
        ],
        "cloud"
      );
      renderNotes();
      setFeedback(notesFeedback, "Note saved to your portal account.", "success");
    } else {
      saveNoteLocally(value);
      renderNotes();
      setFeedback(notesFeedback, "Note saved in this browser.", "success");
    }

    notesInput.value = "";
  } catch (error) {
    console.warn("Cloud note save failed, switching to local notes.", error);
    saveNoteLocally(value);
    renderNotes();
    notesInput.value = "";
    setFeedback(
      notesFeedback,
      "Online notes are unavailable right now. Your note was saved in this browser instead.",
      "error"
    );
  } finally {
    if (saveNotesBtn) {
      saveNotesBtn.disabled = false;
      saveNotesBtn.textContent = "Save Note";
    }
  }
}

async function handleDeleteNote(noteId) {
  if (!noteId) return;

  try {
    if (accountNotesStorageMode === "cloud") {
      await deleteDashboardNoteRecord(noteId);
      setNotesState(accountNotes.filter((note) => note.id !== noteId), "cloud");
    } else {
      deleteNoteLocally(noteId);
    }

    renderNotes();
    setFeedback(notesFeedback, "Note removed.", "success");
  } catch (error) {
    console.warn("Cloud note delete failed, switching to local notes.", error);
    deleteNoteLocally(noteId);
    renderNotes();
    setFeedback(
      notesFeedback,
      "Online notes are unavailable right now. The note was removed from this browser only.",
      "error"
    );
  }
}

async function handleClearNotes() {
  if (!accountNotes.length || !currentUserId) {
    setFeedback(notesFeedback, "There are no notes to clear.", "error");
    return;
  }

  const noteCount = accountNotes.length;
  const storageLabel = accountNotesStorageMode === "cloud"
    ? "your portal account and synced devices"
    : "this browser";
  const confirmed = window.confirm(
    `Clear all ${noteCount} saved note${noteCount === 1 ? "" : "s"} from ${storageLabel}?\n\nThis cannot be undone.`
  );

  if (!confirmed) {
    return;
  }

  try {
    if (clearNotesBtn) {
      clearNotesBtn.disabled = true;
      clearNotesBtn.textContent = "Clearing...";
    }

    if (accountNotesStorageMode === "cloud") {
      await clearDashboardNotes(currentUserId);
      setNotesState([], "cloud");
    } else {
      clearNotesLocally();
    }

    renderNotes();
    setFeedback(notesFeedback, "All saved notes cleared.", "success");
  } catch (error) {
    console.warn("Cloud note clear failed, switching to local notes.", error);
    clearNotesLocally();
    renderNotes();
    setFeedback(
      notesFeedback,
      "Online notes are unavailable right now. Local notes were cleared in this browser only.",
      "error"
    );
  } finally {
    if (clearNotesBtn) {
      clearNotesBtn.disabled = false;
      clearNotesBtn.textContent = "Clear All";
    }
  }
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

function clearStoredTheme() {
  try {
    localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Ignore storage failures and fall back to the in-memory theme state.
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

function rememberSyncedAppearanceTheme(themePreference) {
  syncedAppearanceTheme = normalizeAppearanceTheme(themePreference);
  return syncedAppearanceTheme;
}

function getLastSyncedAppearanceTheme() {
  return syncedAppearanceTheme || normalizeAppearanceTheme(readStoredTheme()) || buildAppearanceTheme("midnight", THEME_PRESETS.midnight);
}

function resetAppearanceThemeToAccountDefault() {
  const defaultTheme = buildAppearanceTheme("midnight", THEME_PRESETS.midnight);
  rememberSyncedAppearanceTheme(defaultTheme);
  clearStoredTheme();
  applyAppearanceTheme(defaultTheme, { persistLocally: false });
  return defaultTheme;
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
  return "Appearance could not be synced to your account, so it was not saved.";
}

async function saveAppearanceTheme(themeKey, customColors, successMessage) {
  const appearanceTheme = buildAppearanceTheme(themeKey, customColors);
  const lastSyncedTheme = getLastSyncedAppearanceTheme();

  applyAppearanceTheme(appearanceTheme, { persistLocally: false });

  if (!currentUserId) {
    applyAppearanceTheme(lastSyncedTheme);
    setFeedback(appearanceFeedback, "Sign in to save an appearance theme to your account.", "error");
    return;
  }

  try {
    const result = await upsertProfile(currentUserId, {
      appearance_theme: appearanceTheme,
    });

    if (result?.ignoredColumns?.includes("appearance_theme")) {
      applyAppearanceTheme(lastSyncedTheme);
      setFeedback(appearanceFeedback, getAppearanceSyncFallbackMessage(), "error");
      return;
    }

    rememberSyncedAppearanceTheme(appearanceTheme);
    writeStoredTheme(
      appearanceTheme.theme,
      appearanceTheme.theme === "custom" ? appearanceTheme.custom : null
    );
    setFeedback(appearanceFeedback, successMessage, "success");
  } catch (error) {
    applyAppearanceTheme(lastSyncedTheme);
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

async function loadCommunicationPreferences(userId) {
  try {
    // Load newsletter subscription status
    const newsletterData = await getNewsletterSubscription(userId);
    if (newsletterSubscription) {
      newsletterSubscription.checked = newsletterData?.subscribed ?? false;
    }

    // Load profile preferences
    const profile = await getProfile(userId);
    if (emailNotifications) {
      emailNotifications.checked = profile?.notify_by_email ?? true;
    }

    populateProfileForm(profile);

    if (profile?.appearance_theme) {
      rememberSyncedAppearanceTheme(profile.appearance_theme);
      applyAppearanceTheme(profile.appearance_theme);
    } else {
      resetAppearanceThemeToAccountDefault();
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

    // Update newsletter subscription
    const newsletterSubscribed = newsletterSubscription.checked;
    await setNewsletterSubscription(newsletterSubscribed);

    // Update profile preferences
    const emailNotify = emailNotifications.checked;
    const marketingEmailPrefs = marketingEmails?.checked ?? false;
    await upsertProfile(userId, {
      notify_by_email: emailNotify,
      marketing_emails: marketingEmailPrefs
    });

    setFeedback(communicationsFeedback, "Communication preferences updated.", "success");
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
        <td>${formatDate(item.used_at)}</td>
        <td>${usernameById.get(item.referred_user_id) || 'Unknown'}</td>
        <td>${formatReferralStatus(item.status)}</td>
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
        <span class="name">${leader.username || 'Anonymous'}</span>
        <span class="count">${leader.referral_count || 0} referrals</span>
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

function showModal() {
  deleteModal.classList.add("active");
  confirmEmailInput.focus();
}

function hideModal() {
  deleteModal.classList.remove("active");
  confirmEmailInput.value = "";
  confirmPasswordInput.value = "";
  setFeedback(deleteFeedback, "", "");
}

async function handlePasswordUpdate() {
  const currentPassword = currentPasswordInput.value;
  const newPassword = changePasswordInput.value.trim();

  if (!currentPassword) {
    setFeedback(settingsFeedback, "Please enter your current password.", "error");
    return;
  }

  if (!newPassword) {
    setFeedback(settingsFeedback, "Please enter a new password.", "error");
    return;
  }

  if (newPassword.length < 6) {
    setFeedback(settingsFeedback, "New password must be at least 6 characters.", "error");
    return;
  }

  try {
    updatePasswordBtn.disabled = true;
    updatePasswordBtn.textContent = "Verifying...";

    // First, verify the current password by attempting to sign in
    const { error: signInError } = await signInWithEmail({ 
      email: currentUserEmail, 
      password: currentPassword 
    });
    
    if (signInError) {
      setFeedback(settingsFeedback, "Current password is incorrect.", "error");
      return;
    }

    updatePasswordBtn.textContent = "Updating...";
    await updateUserPassword(newPassword);
    setFeedback(settingsFeedback, "Password updated successfully.", "success");
    currentPasswordInput.value = "";
    changePasswordInput.value = "";
  } catch (error) {
    setFeedback(settingsFeedback, error.message || "Failed to update password.", "error");
  } finally {
    updatePasswordBtn.disabled = false;
    updatePasswordBtn.textContent = "Update password";
  }
}

async function deleteAccount() {
  const email = confirmEmailInput.value.trim();
  const password = confirmPasswordInput.value;

  if (!email || !password) {
    setFeedback(deleteFeedback, "Please enter both email and password.", "error");
    return;
  }

  // Verify email matches
  if (email !== currentUserEmail) {
    setFeedback(deleteFeedback, "Email does not match your account.", "error");
    return;
  }

  try {
    confirmDeleteBtn.disabled = true;
    confirmDeleteBtn.textContent = "Verifying...";
    setFeedback(deleteFeedback, "", "");

    await signInWithEmail({
      email: currentUserEmail,
      password,
    });

    // Get current session
    const session = await getSession();
    
    if (!session || !session.user) {
      setFeedback(deleteFeedback, "Session expired. Please sign in again.", "error");
      return;
    }

    const userId = session.user.id;

    confirmDeleteBtn.textContent = "Deleting...";

    const response = await fetch("/api/delete-user", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ userId }),
    });

    const responseText = await response.text();
    const contentType = response.headers.get("content-type") || "";
    let data = {};

    if (responseText) {
      if (contentType.includes("application/json")) {
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error("Delete account service returned invalid JSON.");
        }
      } else if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
        throw new Error("Account deletion is not available from the static local preview. Use the deployed site or Netlify Dev.");
      } else if (!response.ok) {
        throw new Error("Delete account service is unavailable right now. Please try again later.");
      }
    }

    if (!response.ok) {
      throw new Error(data.error || "Failed to delete account");
    }

    // Sign out and redirect
    await signOut();
    setFeedback(deleteFeedback, "Account deleted successfully. Redirecting...", "success");
    setTimeout(() => {
      window.location.href = "/auth";
    }, 2000);
  } catch (error) {
    setFeedback(deleteFeedback, error.message || "Failed to delete account. Password may be incorrect.", "error");
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = "Delete permanently";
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
    loadMfaState(),
    loadHistorySnapshot(userId),
    loadWorkspaceNotes(userId),
  ]);

  handleAccountReturnState();

  loadReferralSnapshot(userId);
  initSectionNav();

  // Event listeners
  updatePasswordBtn.addEventListener("click", handlePasswordUpdate);
  currentPasswordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });
  changePasswordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handlePasswordUpdate();
  });

  startMfaBtn?.addEventListener("click", startMfaEnrollment);
  verifyMfaBtn?.addEventListener("click", verifyMfaEnrollment);
  cancelMfaBtn?.addEventListener("click", cancelMfaEnrollment);
  disableMfaBtn?.addEventListener("click", disableMfa);
  mfaEnrollCodeInput?.addEventListener("keypress", (e) => {
    if (e.key === "Enter") verifyMfaEnrollment();
  });
  mfaDisableCodeInput?.addEventListener("keypress", (e) => {
    if (e.key === "Enter") disableMfa();
  });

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

  profileCenterBtn?.addEventListener("click", () => {
    document.querySelector("#profile")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("profile");
  });

  notesCenterBtn?.addEventListener("click", () => {
    document.querySelector("#notes")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setActiveNavLink("notes");
  });

  billingOpenBtn?.addEventListener("click", async () => {
    await openBillingPortal(billingOpenBtn);
  });

  billingRefreshBtn?.addEventListener("click", async () => {
    await refreshBillingStatus(billingRefreshBtn);
  });

  orderHistoryBtn?.addEventListener("click", () => {
    window.location.href = "/dashboard#request-history";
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

  profileForm?.addEventListener("submit", handleProfileSave);
  saveNotesBtn?.addEventListener("click", handleSaveNote);
  clearNotesBtn?.addEventListener("click", handleClearNotes);

  notesInput?.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      handleSaveNote();
    }
  });

  notesList?.addEventListener("click", (event) => {
    const button = event.target.closest(".note-delete-btn");
    if (!button) return;
    handleDeleteNote(button.dataset.noteId);
  });

  deleteAccountBtn.addEventListener("click", showModal);
  cancelDeleteBtn.addEventListener("click", hideModal);
  confirmDeleteBtn.addEventListener("click", deleteAccount);
  signOutBtn.addEventListener("click", async () => {
    await signOut();
    window.location.href = "/auth";
  });

  // Close modal when clicking outside
  deleteModal.addEventListener("click", (e) => {
    if (e.target === deleteModal) hideModal();
  });
}

init().catch((error) => {
  console.error("Failed to initialize account settings:", error);
});
