import { renderFeedbackMessage } from "./error-reporting.js?v=20260912b";
import { getSession, getEmailMfaStatus, getMfaMethodPriority, getPasskeyMfaStatus, invokePasskeyMfa, onAuthEvent, persistAccessTokenCookie, resendSignupConfirmation, resetPasswordForEmail, sendEmailMfaCode, sessionNeedsSecondFactor, signInWithEmail, signUpWithEmail, supabase, trustCurrentMfaDevice, updateUserPassword, verifyEmailMfaCode } from "./supabase-client.js?v=20261026b";
import { getPasskeyAssertion, isPasskeyUserCancel, passkeyErrorMessage, passkeysAreSupported } from "./passkey-mfa-client.js?v=20261010b";
import { hashBackupCode } from "./backup-code-hash.js";

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const forgotLink = document.getElementById("forgot-link");
const loginError = document.getElementById("login-error");
const loginSuccess = document.getElementById("login-success");
const loginStatus = document.getElementById("login-status");
const resendVerificationSection = document.getElementById("resend-verification-section");
const resendVerificationBtn = document.getElementById("resend-verification-btn");
const resendVerificationMessage = document.getElementById("resend-verification-message");
const signupError = document.getElementById("signup-error");
const signupSuccess = document.getElementById("signup-success");
const logoutSuccess = document.getElementById("logout-success");
const tabs = document.querySelectorAll("[data-auth-tab]");
const panels = document.querySelectorAll("[data-auth-panel]");
const resetPasswordPanel = document.getElementById("reset-password-panel");
const resetPasswordForm = document.getElementById("reset-password-form");
const resetError = document.getElementById("reset-error");
const resetSuccess = document.getElementById("reset-success");
const mfaPanel = document.getElementById("mfa-panel");
const mfaForm = document.getElementById("mfa-form");
const mfaCodeInput = document.getElementById("mfa-code");
const mfaBackupCodeInput = document.getElementById("mfa-backup-code");
const mfaTotpField = document.getElementById("mfa-totp-field");
const mfaBackupField = document.getElementById("mfa-backup-field");
const mfaUseBackupBtn = document.getElementById("mfa-use-backup");
const mfaUseTotpBtn = document.getElementById("mfa-use-totp");
const mfaUseEmailBtn = document.getElementById("mfa-use-email");
const mfaUsePasskeyBtn = document.getElementById("mfa-use-passkey");
const mfaResendEmailBtn = document.getElementById("mfa-resend-email");
const mfaEmailField = document.getElementById("mfa-email-field");
const mfaEmailCodeInput = document.getElementById("mfa-email-code");
const mfaEmailHint = document.getElementById("mfa-email-hint");
const mfaError = document.getElementById("mfa-error");
const mfaSuccess = document.getElementById("mfa-success");
const mfaCancelBtn = document.getElementById("mfa-cancel");
const tabsContainer = document.querySelector(".tabs");
const loginSubmitBtn = loginForm?.querySelector('button[type="submit"]');
const signupSubmitBtn = signupForm?.querySelector('button[type="submit"]');
const mfaSubmitBtn = mfaForm?.querySelector('button[type="submit"]');
// applyMfaMode() sets this button's label and the hint for each 2FA method.
// Without this, translations.js re-applies the data-key text ("Verify and
// continue" and the authenticator hint) on top of the passkey wording.
mfaSubmitBtn?.removeAttribute("data-key");
mfaEmailHint?.removeAttribute("data-key");
const resetSubmitBtn = resetPasswordForm?.querySelector('button[type="submit"]');

let mfaMode = "totp";
let mfaHasTotp = true;
let mfaHasEmail = false;
let mfaHasPasskey = false;
let mfaPanelOpen = false;

let isRecoveryFlow = false;
let redirectInProgress = false;
let autoRedirectSuppressed = false;
let authSubmissionInProgress = false;
let sessionCheckSettled = false;
let abandonAutoContinuation = false;
let sessionContinuation = null;
const authPanelRoot = document.querySelector("section.panel");
const sessionCheck = document.getElementById("auth-session-check");
const RECENT_REDIRECT_KEY = "auth:recent-redirect";
const RECENT_REDIRECT_WINDOW_MS = 15000;
const REDIRECT_RETRY_KEY = "auth:redirect-retried";

function getNormalizedPathname(pathname = window.location.pathname || "/auth") {
  let normalizedPath = String(pathname || "/auth").trim() || "/auth";
  normalizedPath = normalizedPath === "/"
    ? "/"
    : normalizedPath.replace(/\/+$|\.html$/gi, "");

  if (!normalizedPath || normalizedPath === "/index") {
    return "/";
  }

  return normalizedPath.startsWith("/") ? normalizedPath : `/${normalizedPath}`;
}

function clearRecentRedirectTarget() {
  try {
    sessionStorage.removeItem(RECENT_REDIRECT_KEY);
  } catch {
    // Ignore sessionStorage access failures.
  }
}

function markRecentRedirectTarget(targetPath) {
  try {
    sessionStorage.setItem(RECENT_REDIRECT_KEY, JSON.stringify({
      targetPath,
      at: Date.now(),
    }));
  } catch {
    // Ignore sessionStorage access failures.
  }
}

function hasRecentRedirectTarget(targetPath) {
  try {
    const rawValue = sessionStorage.getItem(RECENT_REDIRECT_KEY);
    if (!rawValue) {
      return false;
    }

    const parsed = JSON.parse(rawValue);
    if (!parsed?.targetPath || typeof parsed.at !== "number") {
      clearRecentRedirectTarget();
      return false;
    }

    if (Date.now() - parsed.at >= RECENT_REDIRECT_WINDOW_MS) {
      clearRecentRedirectTarget();
      return false;
    }

    return parsed.targetPath === targetPath;
  } catch {
    clearRecentRedirectTarget();
    return false;
  }
}

function setMessage(element, message, extra = {}) {
  if (!element) return;
  renderFeedbackMessage(element, message, {
    isError: /error/i.test(element.id || ""),
    source: "Authentication",
    reportable: extra.reportable ?? "auto",
    reportContext: extra.reportContext || null,
  });
  element.style.display = message ? "block" : "none";
}

function authText(key, fallback) {
  if (window.i18n && typeof window.i18n.t === "function") {
    return window.i18n.t(key, fallback);
  }
  return fallback;
}

function setLoginStatus(message) {
  if (!loginStatus) return;
  loginStatus.textContent = message || "";
  loginStatus.hidden = !message;
}

function setFormBusy(btn, busy, message) {
  if (!btn) return;
  if (busy) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    if (btn.hasAttribute("data-key") && !btn.dataset.keySuspended) {
      btn.dataset.keySuspended = btn.getAttribute("data-key");
      btn.removeAttribute("data-key");
    }
    btn.textContent = message || "Please wait\u2026";
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    return;
  }

  btn.textContent = btn.dataset.label || btn.textContent;
  delete btn.dataset.label;
  if (btn.dataset.keySuspended) {
    btn.setAttribute("data-key", btn.dataset.keySuspended);
    delete btn.dataset.keySuspended;
  }
  btn.disabled = false;
  btn.removeAttribute("aria-busy");
}

function getAuthEmailErrorMessage(error) {
  const rawMessage = String(error?.message || "").trim();
  const normalizedMessage = rawMessage.toLowerCase();

  if (!normalizedMessage) {
    return "Unable to send reset email right now. Please try again.";
  }

  if (normalizedMessage.includes("not configured")) {
    return `${rawMessage} Configure the send-password-reset-email function and its delivery secrets before retrying.`;
  }

  if (normalizedMessage.includes("email address not authorized")) {
    return "Password reset email delivery is not configured for general delivery yet. Configure custom delivery before recovery emails can reach customer inboxes.";
  }

  if (normalizedMessage.includes("rate limit") || normalizedMessage.includes("too many requests")) {
    return "Password reset email is temporarily rate-limited. Wait a few minutes, then try again.";
  }

  if (normalizedMessage.includes("edge function") || normalizedMessage.includes("resend")) {
    return rawMessage;
  }

  if (normalizedMessage.includes("smtp") || normalizedMessage.includes("mailer") || normalizedMessage.includes("email") || normalizedMessage.includes("send")) {
    return `${rawMessage} Check the custom reset-email function deployment, sender-domain verification, and spam filtering.`;
  }

  return rawMessage;
}

function sanitizeNextPath(value) {
  const fallbackPath = "/dashboard";
  const nextPath = String(value || "").trim();

  if (!nextPath) {
    return fallbackPath;
  }

  if (/^[a-z]+:/i.test(nextPath) || nextPath.startsWith("//") || nextPath.startsWith("\\\\")) {
    return fallbackPath;
  }

  const [pathAndQuery, hashFragment] = nextPath.split("#");
  const [rawPath, queryString] = pathAndQuery.split("?");

  let normalizedPath = rawPath.replace(/^\/+/, "").replace(/\/+$/, "");
  const hadHtmlSuffix = normalizedPath.toLowerCase().endsWith(".html");
  if (hadHtmlSuffix) {
    normalizedPath = normalizedPath.slice(0, -5);
  }
  if (normalizedPath.toLowerCase() === "index") {
    normalizedPath = "";
  }

  const finalPath = normalizedPath ? `/${normalizedPath}` : "/";

  const candidatePath = `${finalPath}${queryString ? `?${queryString}` : ""}${hashFragment ? `#${hashFragment}` : ""}`;

  if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?(?:\?[^\s#]*)?(?:#[^\s]*)?$/i.test(candidatePath)) {
    return fallbackPath;
  }

  return candidatePath;
}

function getNextPath() {
  const params = new URLSearchParams(window.location.search);
  return sanitizeNextPath(params.get("next"));
}

function isSessionAccessTokenExpired(session) {
  if (!session?.access_token) return true;
  try {
    const parts = session.access_token.split(".");
    if (parts.length !== 3) return true;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const { exp } = JSON.parse(atob(padded));
    // Treat as expired if fewer than 30 s remain so the edge function
    // never receives an about-to-expire JWT.
    return typeof exp !== "number" || exp < Math.floor(Date.now() / 1000) + 30;
  } catch {
    return true;
  }
}

async function redirectToNextPath(sessionOverride = null) {
  if (isRecoveryFlow || redirectInProgress || autoRedirectSuppressed) {
    return;
  }

  const nextPath = getNextPath();
  if (getNormalizedPathname(nextPath) === getNormalizedPathname()) {
    return;
  }

  let session = sessionOverride || await getSession();
  if (!session) {
    await resetInvalidSessionState("Your saved sign-in is not available on this site. Sign in again to continue.");
    return;
  }

  // Force a refresh only when there is no fresh session override, or when
  // the session's access token is already expired.  A recently issued token
  // (from signInWithPassword / mfa.verify) must never be re-refreshed here
  // because Supabase rotates refresh tokens on every call and the second call
  // would fail with "invalid refresh token".
  const shouldForceRefresh = !sessionOverride || isSessionAccessTokenExpired(session);
  if (shouldForceRefresh) {
    try {
      const { data, error } = await supabase.auth.refreshSession({
        refresh_token: session.refresh_token,
      });
      if (error || !data?.session) {
        await resetInvalidSessionState("Your saved sign-in is no longer valid here. If you switched domains or the session expired, sign in again on this site.");
        return;
      }
      session = data.session;
    } catch {
      await resetInvalidSessionState("Your saved sign-in is no longer valid here. If you switched domains or the session expired, sign in again on this site.");
      return;
    }
  }

  await persistAccessTokenCookie(session);

  redirectInProgress = true;
  markRecentRedirectTarget(nextPath);
  window.location.replace(nextPath);
}

function showResetPanel() {
  isRecoveryFlow = true;
  autoRedirectSuppressed = true;
  clearSessionCheckHold();
  if (tabsContainer) tabsContainer.style.display = "none";
  panels.forEach((p) => { p.style.display = "none"; });
  if (mfaPanel) mfaPanel.style.display = "none";
  if (resetPasswordPanel) resetPasswordPanel.style.display = "block";
}

function autoContinuationAbandoned() {
  return abandonAutoContinuation && !authSubmissionInProgress;
}

function clearSessionCheckHold() {
  authPanelRoot?.removeAttribute("data-session-check");
  if (sessionCheck) sessionCheck.style.display = "none";
}

function holdSessionCheck() {
  if (isRecoveryFlow || window.location.hash.includes("type=recovery")) return;
  authPanelRoot?.setAttribute("data-session-check", "pending");
  if (tabsContainer) tabsContainer.style.display = "none";
  panels.forEach((panel) => { panel.style.display = "none"; });
  if (mfaPanel) mfaPanel.style.display = "none";
  if (resetPasswordPanel) resetPasswordPanel.style.display = "none";
  if (sessionCheck) sessionCheck.style.display = "";
}

function revealSignedOutUi() {
  if (mfaPanelOpen || isRecoveryFlow) return;
  const params = new URLSearchParams(window.location.search);
  restorePrimaryAuthView(params.get("mode") === "signup" ? "signup" : "login");
}

function userEditedAuthForm() {
  return loginForm?.dataset.userEdited === "1" || signupForm?.dataset.userEdited === "1";
}

function markAuthDraft(event) {
  if (!sessionCheckSettled) return;
  if (event.currentTarget) event.currentTarget.dataset.userEdited = "1";
}

function beginSessionContinuation(session) {
  if (sessionContinuation) return sessionContinuation;
  abandonAutoContinuation = false;
  holdSessionCheck();
  sessionContinuation = continueAfterPrimarySignIn(session).catch((error) => {
    if (!autoContinuationAbandoned() && !mfaPanelOpen && !redirectInProgress) {
      revealSignedOutUi();
    }
    throw error;
  });
  return sessionContinuation;
}

function restorePrimaryAuthView(panelName = "login") {
  isRecoveryFlow = false;
  mfaPanelOpen = false;
  clearSessionCheckHold();
  if (tabsContainer) tabsContainer.style.display = "";
  if (resetPasswordPanel) resetPasswordPanel.style.display = "none";
  if (mfaPanel) mfaPanel.style.display = "none";
  switchPanel(panelName);
}

function applyMfaMode(mode, session = null) {
  mfaMode = mode;
  const email = session?.user?.email || "";
  if (mfaTotpField) mfaTotpField.style.display = mode === "totp" ? "" : "none";
  if (mfaBackupField) mfaBackupField.style.display = mode === "backup" ? "" : "none";
  if (mfaEmailField) mfaEmailField.style.display = mode === "email" ? "" : "none";
  if (mfaUseBackupBtn) mfaUseBackupBtn.style.display = mode !== "backup" && mfaHasTotp ? "" : "none";
  if (mfaUseTotpBtn) mfaUseTotpBtn.style.display = mode !== "totp" && mfaHasTotp ? "" : "none";
  if (mfaUseEmailBtn) mfaUseEmailBtn.style.display = mode !== "email" && mfaHasEmail ? "" : "none";
  if (mfaUsePasskeyBtn) mfaUsePasskeyBtn.style.display = mode !== "passkey" && mfaHasPasskey && passkeysAreSupported() ? "" : "none";
  if (mfaResendEmailBtn) mfaResendEmailBtn.style.display = mode === "email" ? "" : "none";
  if (mfaSubmitBtn) {
    mfaSubmitBtn.disabled = false;
    mfaSubmitBtn.textContent = mode === "passkey" ? "Continue with passkey" : "Verify and continue";
  }

  if (mfaEmailHint) {
    if (mode === "email") {
      mfaEmailHint.textContent = email
        ? `We sent a 6-digit code to ${email}. Enter it to finish signing in.`
        : "We sent a 6-digit code to your email. Enter it to finish signing in.";
    } else if (mode === "backup") {
      mfaEmailHint.textContent = "Enter one of your saved backup codes to sign in.";
    } else if (mode === "passkey") {
      mfaEmailHint.textContent = "Use Face ID, Windows Hello, or your security key to finish signing in.";
    } else {
      mfaEmailHint.textContent = email
        ? `Enter the 6-digit code from your authenticator app for ${email}.`
        : "Enter the 6-digit code from your authenticator app to finish signing in.";
    }
  }
}

async function showMfaPanel(session = null, needs = { totp: true, email: false, passkey: false }) {
  if (autoContinuationAbandoned()) return;
  if (mfaPanelOpen) return;
  autoRedirectSuppressed = true;
  restorePrimaryAuthView("login");
  mfaPanelOpen = true;
  clearSessionCheckHold();
  if (tabsContainer) tabsContainer.style.display = "none";
  panels.forEach((panel) => { panel.style.display = "none"; });
  if (mfaPanel) mfaPanel.style.display = "block";

  mfaHasTotp = Boolean(needs.totp);
  mfaHasEmail = Boolean(needs.email);
  mfaHasPasskey = Boolean(needs.passkey) && passkeysAreSupported();
  const available = {
    totp: mfaHasTotp,
    email: mfaHasEmail,
    passkey: mfaHasPasskey,
  };
  const priority = Array.isArray(needs.priority) && needs.priority.length
    ? needs.priority
    : ["passkey", "totp", "email"];
  const startMode = priority.find((method) => available[method])
    || (mfaHasPasskey ? "passkey" : (mfaHasEmail ? "email" : "totp"));

  if (mfaForm) {
    mfaForm.reset();
  }

  applyMfaMode(startMode, session);

  setMessage(mfaError, "");
  setMessage(mfaSuccess, "");
  setMessage(loginError, "");
  setMessage(
    loginSuccess,
    startMode === "email"
      ? "Two-factor verification required. Check your email for a code."
      : startMode === "passkey"
        ? "Two-factor verification required. Use your passkey to continue."
        : "Two-factor verification required. Enter your authenticator code to continue."
  );

  if (startMode === "passkey") {
    notePasskeyPreparation();
    mfaSubmitBtn?.focus();
  } else if (startMode === "email") {
    mfaEmailCodeInput?.focus();
    const sentKey = "email-mfa-sent-at";
    let alreadySent = 0;
    try { alreadySent = Number(sessionStorage.getItem(sentKey) || 0); } catch { /* ignore */ }
    if (!alreadySent || Date.now() - alreadySent > 90 * 1000) {
      try { sessionStorage.setItem(sentKey, String(Date.now())); } catch { /* ignore */ }
      try {
        const result = await sendEmailMfaCode("login");
        if (result?.sent === false) {
          try { sessionStorage.setItem(sentKey, String(Date.now())); } catch { /* ignore */ }
        }
      } catch (error) {
        try { sessionStorage.removeItem(sentKey); } catch { /* ignore */ }
        setMessage(mfaError, error.message || "Unable to send the email code.");
      }
    }
  } else {
    mfaCodeInput?.focus();
  }
}

async function getSecondFactorNeeds() {
  let totp = false;
  try {
    totp = await requiresSecondFactor();
  } catch (mfaCheckError) {
    console.warn("MFA check failed after login:", mfaCheckError);
    try {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      totp = aalData?.nextLevel === "aal2" && aalData?.currentLevel !== "aal2";
    } catch {
      totp = false;
    }
  }

  let email = false;
  let emailEnabled = false;
  try {
    const status = await getEmailMfaStatus();
    emailEnabled = Boolean(status?.enabled);
    email = Boolean(status?.enabled && !status?.approved);
  } catch {
    email = false;
  }

  let passkey = false;
  try {
    const status = await getPasskeyMfaStatus();
    passkey = Boolean(status?.enabled && !status?.approved);
  } catch {
    passkey = false;
  }

  let priority = ["passkey", "totp", "email"];
  try {
    priority = await getMfaMethodPriority();
  } catch {
    // Keep the default order if the profile column is missing.
  }

  // Reconcile with the same gate protected pages use (requireAuth ->
  // sessionNeedsSecondFactor). If this page thinks no second factor is
  // needed but the gate disagrees, redirecting would bounce straight back
  // here and loop. Ask for a code instead of redirecting.
  if (!totp && !email && !passkey) {
    let gateNeedsMfa = false;
    try {
      gateNeedsMfa = await sessionNeedsSecondFactor();
    } catch {
      gateNeedsMfa = false;
    }
    if (gateNeedsMfa) {
      if (emailEnabled) email = true;
      else totp = true;
    }
  }

  return { totp, email, passkey, priority };
}

function getPrimaryTotpFactor(factorData) {
  const totpFactors = Array.isArray(factorData?.totp) ? factorData.totp : [];
  // Never challenge an unfinished enrollment factor — only verified TOTP.
  return totpFactors.find((factor) => String(factor?.status || "").toLowerCase() === "verified")
    || null;
}

async function requiresSecondFactor() {
  const { data: factorData } = await supabase.auth.mfa.listFactors();
  const hasVerifiedTotp = (factorData?.totp || []).some(
    (factor) => String(factor?.status || "").toLowerCase() === "verified"
  );
  if (!hasVerifiedTotp) return false;

  try {
    const { data: aalData, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError) return true;
    if (aalData?.currentLevel === "aal2") return false;
    return true;
  } catch {
    return true;
  }
}

async function continueAfterPrimarySignIn(session = null) {
  const needs = await getSecondFactorNeeds();
  if (autoContinuationAbandoned()) return;
  if (needs.totp || needs.email || needs.passkey) {
    // Release the redirect lock — we're showing the MFA panel, not navigating.
    redirectInProgress = false;
    await showMfaPanel(session, needs);
    return;
  }

  try {
    await supabase.rpc("claim_guest_service_requests");
  } catch {
    // Best-effort: attach guest submissions that used this verified email.
  }

  await redirectToNextPath(session);
}

function suppressAutoRedirect(message) {
  redirectInProgress = false;
  autoRedirectSuppressed = true;
  clearRecentRedirectTarget();

  if (message) {
    setMessage(loginError, message);
  }
}

async function resetInvalidSessionState(message) {
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Ignore local cleanup failures and continue resetting page state.
  }

  await persistAccessTokenCookie(null);

  authSubmissionInProgress = false;
  redirectInProgress = false;
  autoRedirectSuppressed = false;
  clearRecentRedirectTarget();
  restorePrimaryAuthView("login");

  if (mfaForm) {
    mfaForm.reset();
  }

  try {
    sessionStorage.removeItem(REDIRECT_RETRY_KEY);
  } catch {
    // Ignore sessionStorage access failures.
  }

  setMessage(loginSuccess, "");
  setMessage(loginError, message);
}

function switchPanel(panelName) {
  tabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.authTab === panelName);
  });

  panels.forEach((panel) => {
    panel.style.display = panel.dataset.authPanel === panelName ? "block" : "none";
  });
}

function wireTabs() {
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      setMessage(loginError, "");
      setMessage(loginSuccess, "");
      setMessage(signupError, "");
      setMessage(signupSuccess, "");
      switchPanel(tab.dataset.authTab);
    });
  });
}

async function redirectIfLoggedIn() {
  holdSessionCheck();
  try {
    const session = await getSession();
    if (session) {
      const nextPath = getNextPath();
      if (hasRecentRedirectTarget(nextPath)) {
        // A redirect we just attempted bounced back (edge-function rejected
        // the cookie).  Retry once with a forced refresh.  If the second
        // attempt also bounces, sign out so the user can re-authenticate
        // cleanly instead of being stuck in a loop.
        let alreadyRetried = false;
        try { alreadyRetried = sessionStorage.getItem(REDIRECT_RETRY_KEY) === "1"; } catch { /* ignore */ }

        if (alreadyRetried) {
          await resetInvalidSessionState("This saved sign-in does not match the current site anymore. Sign in again on this domain to continue.");
          return;
        }

        try { sessionStorage.setItem(REDIRECT_RETRY_KEY, "1"); } catch { /* ignore */ }
        clearRecentRedirectTarget();
        // Fall through to redirectToNextPath which will refresh + sync + redirect
      } else {
        // Normal path — clear any stale retry state
        try { sessionStorage.removeItem(REDIRECT_RETRY_KEY); } catch { /* ignore */ }
      }

      await beginSessionContinuation(session);
      return;
    }

    redirectInProgress = false;
    autoRedirectSuppressed = false;
    clearRecentRedirectTarget();
    try { sessionStorage.removeItem(REDIRECT_RETRY_KEY); } catch { /* ignore */ }
    if (!sessionContinuation) revealSignedOutUi();
  } finally {
    sessionCheckSettled = true;
  }
}

async function handleLogin(event) {
  event.preventDefault();
  setMessage(loginError, "");
  setMessage(loginSuccess, "");
  if (resendVerificationSection) resendVerificationSection.style.display = "none";

  const formData = new FormData(loginForm);
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  try {
    authSubmissionInProgress = true;
    abandonAutoContinuation = false;
    setFormBusy(loginSubmitBtn, true, authText("auth.login_checking_btn", "Checking sign-in\u2026"));
    setLoginStatus(authText("auth.login_checking", "Checking your email and password."));
    clearRecentRedirectTarget();
    try { sessionStorage.removeItem(REDIRECT_RETRY_KEY); } catch { /* ignore */ }

    const result = await signInWithEmail({ email, password });
    const session = result?.session;

    if (!session) {
      setMessage(loginError, "Login succeeded but no session was returned. Please try again.");
      return;
    }

    const needs = await getSecondFactorNeeds();
    if (needs.totp || needs.email || needs.passkey) {
      await showMfaPanel(session, needs);
      return;
    }

    // Navigate directly — cookie is already written by signInWithEmail.
    // Avoid going through redirectToNextPath so there is no extra
    // refreshSession call that can race with the SIGNED_IN event.
    setLoginStatus(authText("auth.login_opening", "Sign-in worked. Opening your account\u2026"));
    setFormBusy(loginSubmitBtn, true, authText("auth.login_opening_btn", "Opening your account\u2026"));
    redirectInProgress = true;

    // Fire login-alert with keepalive so it survives the navigation
    try {
      const fnUrl = `${(window.__SUPABASE_CONFIG__?.url || "").replace(/\/$/, "")}/functions/v1/notify-login-alert`;
      fetch(fnUrl, {
        method: "POST",
        keepalive: true,
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
          apikey: window.__SUPABASE_CONFIG__?.anonKey || "",
        },
        body: "{}",
      }).catch(() => {});
    } catch (_) {}

    window.location.replace(getNextPath());

  } catch (error) {
    redirectInProgress = false;
    const errMsg = error.message || "Login failed. Please try again.";
    setMessage(loginError, errMsg);
    // Show resend verification option if the account is unconfirmed
    if (resendVerificationSection && /email.*not.*confirm|not.*confirm|confirm.*email/i.test(errMsg)) {
      resendVerificationSection.style.display = "block";
    }
  } finally {
    authSubmissionInProgress = false;
    if (!redirectInProgress) {
      setFormBusy(loginSubmitBtn, false);
      setLoginStatus("");
    }
  }
}

async function handleMfaChallenge(event) {
  event.preventDefault();
  setMessage(mfaError, "");
  setMessage(mfaSuccess, "");

  if (mfaMode === "backup") {
    await handleBackupCodeChallenge();
    return;
  }

  if (mfaMode === "email") {
    await handleEmailMfaChallenge();
    return;
  }

  if (mfaMode === "passkey") {
    await handlePasskeyChallenge();
    return;
  }

  const code = String(new FormData(mfaForm).get("code") || "").trim();
  if (!code) {
    setMessage(mfaError, "Enter the 6-digit code from your authenticator app.");
    mfaCodeInput?.focus();
    return;
  }

  try {
    authSubmissionInProgress = true;
    setFormBusy(mfaSubmitBtn, true);

    const { data: factorData, error: factorError } = await supabase.auth.mfa.listFactors();
    if (factorError) throw factorError;

    const factor = getPrimaryTotpFactor(factorData);
    if (!factor?.id) {
      throw new Error("No authenticator app factor is available for this account.");
    }

    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
      factorId: factor.id,
    });
    if (challengeError) throw challengeError;

    const { data: verifyData, error: verifyError } = await supabase.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challengeData?.id,
      code,
    });
    if (verifyError) throw verifyError;

    await trustCurrentMfaDevice();

    // Prefer session from verify response when Supabase returns it (AAL2).
    let session = verifyData?.session || null;
    if (!session) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      session = refreshed?.session || (await getSession());
    }

    setMessage(mfaSuccess, "Verification successful. Redirecting...");
    autoRedirectSuppressed = false;
    await redirectToNextPath(session);
  } catch (error) {
    setMessage(mfaError, error.message || "Two-factor verification failed. Please try again.");
  } finally {
    authSubmissionInProgress = false;
    setFormBusy(mfaSubmitBtn, false);
  }
}

async function handleBackupCodeChallenge() {
  const rawCode = String(mfaBackupCodeInput?.value || "").trim().replace(/-/g, "").toUpperCase();
  if (!rawCode) {
    setMessage(mfaError, "Enter a backup code.");
    mfaBackupCodeInput?.focus();
    return;
  }

  try {
    authSubmissionInProgress = true;
    setFormBusy(mfaSubmitBtn, true);
    const session = await getSession();
    if (!session) throw new Error("No active session found. Please sign in again.");

    const codeHash = await hashBackupCode(rawCode);
    const { data: codeRow, error: lookupError } = await supabase
      .from("mfa_backup_codes")
      .select("id")
      .eq("user_id", session.user.id)
      .eq("code_hash", codeHash)
      .eq("used", false)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (!codeRow) {
      throw new Error("Invalid or already-used backup code. Check the code and try again.");
    }

    const { error: markError } = await supabase
      .from("mfa_backup_codes")
      .update({ used: true, used_at: new Date().toISOString() })
      .eq("id", codeRow.id);

    if (markError) throw markError;

    await trustCurrentMfaDevice();
    setMessage(mfaSuccess, "Backup code accepted. Redirecting...");
    autoRedirectSuppressed = false;
    await redirectToNextPath(await getSession());
  } catch (error) {
    setMessage(mfaError, error.message || "Backup code verification failed. Please try again.");
  } finally {
    authSubmissionInProgress = false;
    setFormBusy(mfaSubmitBtn, false);
  }
}

function switchMfaToBackup() {
  applyMfaMode("backup");
  mfaBackupCodeInput?.focus();
}

function switchMfaToTotp() {
  applyMfaMode("totp");
  mfaCodeInput?.focus();
}

async function switchMfaToEmail() {
  applyMfaMode("email", await getSession());
  mfaEmailCodeInput?.focus();
  setMessage(mfaError, "");
  try {
    const result = await sendEmailMfaCode("login");
    setMessage(
      mfaSuccess,
      result?.cooldown
        ? "Use the code already in your inbox. Wait a minute before requesting another."
        : "A new code was sent to your email.",
    );
  } catch (error) {
    setMessage(mfaError, error.message || "Unable to send the email code.");
  }
}

async function resendEmailMfaCode() {
  setMessage(mfaError, "");
  setMessage(mfaSuccess, "");
  try {
    if (mfaResendEmailBtn) mfaResendEmailBtn.disabled = true;
    const result = await sendEmailMfaCode("login");
    setMessage(
      mfaSuccess,
      result?.cooldown
        ? "Use the code already in your inbox. Wait a minute before requesting another."
        : "A new code was sent to your email.",
    );
  } catch (error) {
    setMessage(mfaError, error.message || "Unable to resend the email code.");
  } finally {
    if (mfaResendEmailBtn) mfaResendEmailBtn.disabled = false;
  }
}

let passkeyAuthCache = { at: 0, options: null };
let passkeyAuthInFlight = null;
const PASSKEY_AUTH_TTL_MS = 90_000;

async function prefetchPasskeyAuthOptions() {
  if (passkeyAuthCache.options && Date.now() - passkeyAuthCache.at < PASSKEY_AUTH_TTL_MS) {
    return passkeyAuthCache.options;
  }
  if (passkeyAuthInFlight) return passkeyAuthInFlight;
  passkeyAuthInFlight = invokePasskeyMfa({ action: "auth-options" })
    .then((data) => {
      passkeyAuthCache = { at: Date.now(), options: data.options };
      return data.options;
    })
    .finally(() => {
      passkeyAuthInFlight = null;
    });
  return passkeyAuthInFlight;
}

function takePasskeyAuthOptions() {
  if (passkeyAuthCache.options && Date.now() - passkeyAuthCache.at < PASSKEY_AUTH_TTL_MS) {
    const options = passkeyAuthCache.options;
    passkeyAuthCache = { at: 0, options: null };
    return options;
  }
  return null;
}

function showPasskeyPreparing() {
  if (mfaMode !== "passkey") return;
  if (mfaSubmitBtn) {
    mfaSubmitBtn.disabled = true;
    mfaSubmitBtn.textContent = "Getting your passkey ready…";
  }
  setMessage(mfaError, "");
  setMessage(mfaSuccess, "Getting your passkey ready…");
}

function showPasskeyReady() {
  if (mfaMode !== "passkey") return;
  if (mfaSubmitBtn) {
    mfaSubmitBtn.disabled = false;
    mfaSubmitBtn.textContent = "Continue with passkey";
  }
  setMessage(mfaError, "");
  setMessage(mfaSuccess, "Your passkey is ready.");
}

function notePasskeyPreparation() {
  if (passkeyAuthCache.options && Date.now() - passkeyAuthCache.at < PASSKEY_AUTH_TTL_MS) {
    showPasskeyReady();
    return;
  }
  showPasskeyPreparing();
  prefetchPasskeyAuthOptions()
    .then((options) => {
      if (!options) throw new Error("Passkey challenge was empty.");
      showPasskeyReady();
    })
    .catch(() => {
      if (mfaMode !== "passkey") return;
      if (mfaSubmitBtn) {
        mfaSubmitBtn.disabled = false;
        mfaSubmitBtn.textContent = "Continue with passkey";
      }
      setMessage(mfaSuccess, "");
      setMessage(mfaError, "Your passkey couldn't be prepared. Try again.");
    });
}

async function handlePasskeyChallenge() {
  setMessage(mfaError, "");
  setMessage(mfaSuccess, "");
  const options = takePasskeyAuthOptions();
  if (!options) {
    notePasskeyPreparation();
    return;
  }
  let verified = false;
  try {
    if (mfaSubmitBtn) mfaSubmitBtn.textContent = "Waiting for your passkey…";
    try { window.focus(); mfaSubmitBtn?.focus(); } catch { /* ignore */ }
    const credential = await getPasskeyAssertion(options);
    if (mfaSubmitBtn) mfaSubmitBtn.textContent = "Continue with passkey";
    authSubmissionInProgress = true;
    setFormBusy(mfaSubmitBtn, true);
    await invokePasskeyMfa({ action: "auth-verify", credential });
    verified = true;
    await trustCurrentMfaDevice();
    setMessage(mfaSuccess, "Verification successful. Redirecting...");
    autoRedirectSuppressed = false;
    await redirectToNextPath(await getSession());
  } catch (error) {
    if (!verified) passkeyAuthCache = { at: Date.now(), options };
    if (isPasskeyUserCancel(error)) {
      setMessage(mfaError, "Passkey verification was cancelled.");
    } else {
      setMessage(mfaError, passkeyErrorMessage(error, "Passkey verification failed. Please try again."), {
        reportable: true,
        reportContext: { action: "passkey_auth", error: String(error?.message || "").slice(0, 400) },
      });
    }
  } finally {
    authSubmissionInProgress = false;
    setFormBusy(mfaSubmitBtn, false);
    if (mfaMode === "passkey" && mfaSubmitBtn) {
      mfaSubmitBtn.disabled = false;
      mfaSubmitBtn.textContent = "Continue with passkey";
    }
  }
}

async function switchMfaToPasskey() {
  applyMfaMode("passkey", await getSession());
  setMessage(mfaError, "");
  notePasskeyPreparation();
}

async function handleEmailMfaChallenge() {
  const code = String(mfaEmailCodeInput?.value || "").trim();
  if (!code) {
    setMessage(mfaError, "Enter the 6-digit code from your email.");
    mfaEmailCodeInput?.focus();
    return;
  }

  try {
    authSubmissionInProgress = true;
    setFormBusy(mfaSubmitBtn, true);
    await verifyEmailMfaCode(code, "login");
    await trustCurrentMfaDevice();
    setMessage(mfaSuccess, "Verification successful. Redirecting...");
    autoRedirectSuppressed = false;
    await redirectToNextPath(await getSession());
  } catch (error) {
    setMessage(mfaError, error.message || "Email verification failed. Please try again.");
  } finally {
    authSubmissionInProgress = false;
    setFormBusy(mfaSubmitBtn, false);
  }
}

async function cancelMfaChallenge() {
  await resetInvalidSessionState("Two-factor verification was cancelled. Sign in again to continue.");
}

async function handleResetPassword(event) {
  event.preventDefault();
  setMessage(resetError, "");
  setMessage(resetSuccess, "");

  const formData = new FormData(resetPasswordForm);
  const newPassword = String(formData.get("newPassword") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (newPassword !== confirmPassword) {
    setMessage(resetError, "Passwords do not match.");
    return;
  }

  try {
    setFormBusy(resetSubmitBtn, true);
    await updateUserPassword(newPassword);
    setMessage(resetSuccess, "Password updated successfully. Redirecting to login\u2026");
    resetPasswordForm.reset();
    const resetRedirectTimer = setTimeout(() => { window.location.href = "/auth"; }, 1500);
    window.addEventListener("pagehide", () => clearTimeout(resetRedirectTimer), { once: true });
  } catch (error) {
    setMessage(resetError, error.message || "Unable to update password. Please try again.");
  } finally {
    setFormBusy(resetSubmitBtn, false);
  }
}

async function handleForgotPassword() {
  setMessage(loginError, "");
  setMessage(loginSuccess, "");

  const emailInput = document.getElementById("login-email");
  const email = String(emailInput?.value || "").trim();

  if (!email) {
    setMessage(loginError, "Enter your account email first, then click Forgot password.");
    emailInput?.focus();
    return;
  }

  try {
    await resetPasswordForEmail(email);
    setMessage(loginSuccess, "If an account exists for this email, a password reset link has been sent. Check your inbox and spam folder.");
  } catch (error) {
    setMessage(loginError, getAuthEmailErrorMessage(error));
  }
}

async function handleSignup(event) {
  event.preventDefault();
  setMessage(signupError, "");
  setMessage(signupSuccess, "");

  const formData = new FormData(signupForm);
  const username = String(formData.get("username") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const confirmPassword = String(formData.get("confirmPassword") || "");

  if (!username) {
    setMessage(signupError, "Enter your name.");
    document.getElementById("signup-username")?.focus();
    return;
  }

  if (password !== confirmPassword) {
    setMessage(signupError, "Passwords do not match.");
    return;
  }

  if (password.length > 72) {
    setMessage(signupError, "Password cannot be longer than 72 characters.");
    return;
  }

  // Get referral code from localStorage
  const referralCode = localStorage.getItem('referralCode');

  try {
    authSubmissionInProgress = true;
    setFormBusy(signupSubmitBtn, true);
    autoRedirectSuppressed = false;
    const result = await signUpWithEmail({ email, password, username, referralCode });

    try {
      localStorage.removeItem("referralCode");
    } catch {
      // Ignore localStorage cleanup failures.
    }

    if (result.session) {
      if (result.referralFailed) {
        try { sessionStorage.setItem('signup:referral-failed', '1'); } catch { /* ignore */ }
      }
      try {
        await supabase.rpc("claim_guest_service_requests");
      } catch {
        // Best-effort claim of guest submissions by verified email
      }
      await continueAfterPrimarySignIn(result.session);
      return;
    }

    let verificationMessage = result.autoConfirmed
      ? "Account created. You can sign in now with the password you chose."
      : result.verificationEmailSent
      ? "Account created. We sent a verification email. Check inbox/spam, then log in after confirming."
      : "Account created. Check your email to confirm your account, then log in. If you do not get a message, check spam and verify your inbox in Supabase Auth settings.";
    if (result.referralFailed) {
      verificationMessage += " Note: your referral code could not be applied automatically. Contact support to have it credited.";
    }
    setMessage(signupSuccess, verificationMessage);
    signupForm.reset();
  } catch (error) {
    const msg = String(error?.message || "").toLowerCase();
    const isDuplicate = msg.includes("already registered") || msg.includes("already exists") || msg.includes("user already");
    if (isDuplicate) {
      setMessage(signupError, "An account with this email already exists. Try logging in, or use Forgot password to reset your password.");
    } else {
      setMessage(signupError, error.message || "Signup failed. Please try again.");
    }
  } finally {
    authSubmissionInProgress = false;
    setFormBusy(signupSubmitBtn, false);
  }
}

function init() {
  wireTabs();

  const params = new URLSearchParams(window.location.search);
  if (params.get("mode") === "signup") {
    switchPanel("signup");
  }

  if (params.get("logout") === "success") {
    clearRecentRedirectTarget();
    setMessage(logoutSuccess, "You have been logged out successfully.");
  }

  if (loginForm) {
    loginForm.addEventListener("submit", handleLogin);
  }

  if (resendVerificationBtn) {
    resendVerificationBtn.addEventListener("click", async () => {
      const emailInput = document.getElementById("login-email");
      const email = emailInput?.value?.trim() || "";
      if (!email) {
        if (resendVerificationMessage) {
          resendVerificationMessage.textContent = "Enter your email in the login form first.";
          resendVerificationMessage.style.color = "#ff6b6b";
        }
        return;
      }
      resendVerificationBtn.disabled = true;
      resendVerificationBtn.textContent = "Sending...";
      if (resendVerificationMessage) resendVerificationMessage.textContent = "";
      try {
        await resendSignupConfirmation(email);
        if (resendVerificationMessage) {
          resendVerificationMessage.textContent = "Verification email sent — check your inbox and spam folder.";
          resendVerificationMessage.style.color = "#6ee7b7";
        }
      } catch (err) {
        if (resendVerificationMessage) {
          resendVerificationMessage.textContent = err.message || "Could not resend the verification email.";
          resendVerificationMessage.style.color = "#ff6b6b";
        }
      } finally {
        resendVerificationBtn.disabled = false;
        resendVerificationBtn.textContent = "Resend verification email";
      }
    });
  }

  if (forgotLink) {
    forgotLink.addEventListener("click", (event) => {
      event.preventDefault();
      handleForgotPassword();
    });
  }

  if (signupForm) {
    signupForm.addEventListener("submit", handleSignup);
  }

  if (mfaForm) {
    mfaForm.addEventListener("submit", handleMfaChallenge);
  }

  if (mfaCancelBtn) {
    mfaCancelBtn.addEventListener("click", () => {
      cancelMfaChallenge().catch((error) => {
        setMessage(mfaError, error.message || "Unable to cancel two-factor verification.");
      });
    });
  }

  if (mfaUseBackupBtn) {
    mfaUseBackupBtn.addEventListener("click", switchMfaToBackup);
  }

  if (mfaUseTotpBtn) {
    mfaUseTotpBtn.addEventListener("click", switchMfaToTotp);
  }

  if (mfaUseEmailBtn) {
    mfaUseEmailBtn.addEventListener("click", () => {
      switchMfaToEmail().catch((error) => {
        setMessage(mfaError, error.message || "Unable to send an email code.");
      });
    });
  }

  mfaUsePasskeyBtn?.addEventListener("pointerdown", () => {
    if (!passkeyAuthCache.options) prefetchPasskeyAuthOptions().catch(() => {});
  });
  mfaUsePasskeyBtn?.addEventListener("click", () => {
    switchMfaToPasskey().catch((error) => {
      setMessage(mfaError, error.message || "Unable to start passkey verification.");
    });
  });
  mfaSubmitBtn?.addEventListener("pointerdown", () => {
    if (mfaMode === "passkey" && !passkeyAuthCache.options) prefetchPasskeyAuthOptions().catch(() => {});
  });

  if (mfaResendEmailBtn) {
    mfaResendEmailBtn.addEventListener("click", () => {
      resendEmailMfaCode().catch((error) => {
        setMessage(mfaError, error.message || "Unable to resend the email code.");
      });
    });
  }



  // Detect recovery flow from URL hash before checking session
  if (window.location.hash.includes("type=recovery")) {
    showResetPanel();
  } else {
    redirectIfLoggedIn().catch((error) => {
      if (!mfaPanelOpen && !redirectInProgress) revealSignedOutUi();
      setMessage(loginError, error.message || "Unable to verify your session.");
    });
  }

  loginForm?.addEventListener("input", markAuthDraft);
  signupForm?.addEventListener("input", markAuthDraft);

  onAuthEvent((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      showResetPanel();
    } else if (event === "SIGNED_OUT") {
      abandonAutoContinuation = true;
      sessionContinuation = null;
      authSubmissionInProgress = false;
      redirectInProgress = false;
      autoRedirectSuppressed = false;
      restorePrimaryAuthView("login");
      clearRecentRedirectTarget();
      try { sessionStorage.removeItem(REDIRECT_RETRY_KEY); } catch { /* ignore */ }
    } else if (event === "SIGNED_IN" && session && !isRecoveryFlow && !redirectInProgress && !authSubmissionInProgress) {
      if (mfaPanelOpen || (mfaPanel && mfaPanel.style.display === "block")) return;
      if (sessionCheckSettled && userEditedAuthForm()) return;
      beginSessionContinuation(session).catch((error) => {
        if (!mfaPanelOpen && !redirectInProgress) revealSignedOutUi();
        setMessage(loginError, error.message || "Unable to finish sign-in.");
      });
    }
  });

  if (resetPasswordForm) {
    resetPasswordForm.addEventListener("submit", handleResetPassword);
  }

  // Password visibility toggle
  document.querySelectorAll('.toggle-password').forEach(button => {
    button.addEventListener('click', function() {
      const targetId = this.dataset.target;
      const input = document.getElementById(targetId);
      if (!input) return;
      if (input.type === 'password') {
        input.type = 'text';
        this.innerHTML = '<i class="fas fa-eye-slash"></i>';
      } else {
        input.type = 'password';
        this.innerHTML = '<i class="fas fa-eye"></i>';
      }
    });
  });

  window.__AUTH_PAGE_READY = true;
}

init();
