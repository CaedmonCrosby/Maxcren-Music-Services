import { getSession, onAuthEvent, resetPasswordForEmail, signInWithEmail, signUpWithEmail, supabase, updateUserPassword } from "./supabase-client.js";

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const forgotLink = document.getElementById("forgot-link");
const loginError = document.getElementById("login-error");
const loginSuccess = document.getElementById("login-success");
const signupError = document.getElementById("signup-error");
const signupSuccess = document.getElementById("signup-success");
const logoutSuccess = document.getElementById("logout-success");
const tabs = document.querySelectorAll("[data-auth-tab]");
const panels = document.querySelectorAll("[data-auth-panel]");
const resetPasswordPanel = document.getElementById("reset-password-panel");
const resetPasswordForm = document.getElementById("reset-password-form");
const resetError = document.getElementById("reset-error");
const resetSuccess = document.getElementById("reset-success");
const tabsContainer = document.querySelector(".tabs");

let isRecoveryFlow = false;
let redirectInProgress = false;
let autoRedirectSuppressed = false;
let authSubmissionInProgress = false;
const ACCESS_TOKEN_COOKIE_NAME = "sb-access-token";
const RECENT_REDIRECT_KEY = "auth:recent-redirect";
const RECENT_REDIRECT_WINDOW_MS = 8000;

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

    if (Date.now() - parsed.at > RECENT_REDIRECT_WINDOW_MS) {
      clearRecentRedirectTarget();
      return false;
    }

    return parsed.targetPath === targetPath;
  } catch {
    clearRecentRedirectTarget();
    return false;
  }
}

function getAccessTokenCookieValue() {
  const prefix = `${ACCESS_TOKEN_COOKIE_NAME}=`;
  const cookies = document.cookie ? document.cookie.split(";") : [];

  for (const rawCookie of cookies) {
    const cookie = rawCookie.trim();
    if (cookie.startsWith(prefix)) {
      return decodeURIComponent(cookie.slice(prefix.length));
    }
  }

  return "";
}

async function waitForAccessTokenCookie(accessToken, timeoutMs = 1800) {
  if (!accessToken) {
    return false;
  }

  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (getAccessTokenCookieValue() === accessToken) {
      return true;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }

  return getAccessTokenCookieValue() === accessToken;
}

function setMessage(element, message) {
  if (!element) return;
  element.textContent = message || "";
  element.style.display = message ? "block" : "none";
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

async function redirectToNextPath(sessionOverride = null) {
  if (isRecoveryFlow || redirectInProgress || autoRedirectSuppressed) {
    return;
  }

  const nextPath = getNextPath();
  if (getNormalizedPathname(nextPath) === getNormalizedPathname()) {
    return;
  }

  let session = sessionOverride || await getSession();
  if (!session?.access_token) {
    suppressAutoRedirect("Sign-in succeeded, but your session was not ready for redirect. Try again in a moment.");
    return;
  }

  // Refresh the session so the access-token cookie carries a non-expired JWT.
  // Without this the edge-function auth guard sees the stale cookie, redirects
  // back here, and the page enters an infinite reload loop.
  try {
    const { data, error } = await supabase.auth.refreshSession({
      refresh_token: session.refresh_token,
    });
    if (error || !data?.session) {
      // Refresh token is dead — user must re-authenticate.
      suppressAutoRedirect("Your session has expired. Please sign in again.");
      return;
    }
    session = data.session;
  } catch {
    suppressAutoRedirect("Your session has expired. Please sign in again.");
    return;
  }

  redirectInProgress = true;
  const cookieReady = await waitForAccessTokenCookie(session.access_token);
  if (!cookieReady) {
    suppressAutoRedirect("Sign-in succeeded, but access to your account is still syncing. Wait a moment and try again.");
    return;
  }

  markRecentRedirectTarget(nextPath);
  window.location.replace(nextPath);
}

function showResetPanel() {
  isRecoveryFlow = true;
  autoRedirectSuppressed = true;
  if (tabsContainer) tabsContainer.style.display = "none";
  panels.forEach((p) => { p.style.display = "none"; });
  if (resetPasswordPanel) resetPasswordPanel.style.display = "block";
}

function suppressAutoRedirect(message) {
  redirectInProgress = false;
  autoRedirectSuppressed = true;
  clearRecentRedirectTarget();

  if (message) {
    setMessage(loginError, message);
  }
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
  const session = await getSession();
  if (session) {
    const nextPath = getNextPath();
    if (hasRecentRedirectTarget(nextPath)) {
      suppressAutoRedirect("Your session is active, but access to the next page is still syncing. Wait a few seconds, then try again.");
      return;
    }

    await redirectToNextPath(session);
    return;
  }

  redirectInProgress = false;
  autoRedirectSuppressed = false;
  clearRecentRedirectTarget();
}

async function handleLogin(event) {
  event.preventDefault();
  setMessage(loginError, "");
  setMessage(loginSuccess, "");

  const formData = new FormData(loginForm);
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  try {
    authSubmissionInProgress = true;
    clearRecentRedirectTarget();
    autoRedirectSuppressed = false;
    const result = await signInWithEmail({ email, password });
    setMessage(loginSuccess, "Login successful. Redirecting...");
    await redirectToNextPath(result?.session || null);
  } catch (error) {
    setMessage(loginError, error.message || "Login failed. Please try again.");
  } finally {
    authSubmissionInProgress = false;
  }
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
    await updateUserPassword(newPassword);
    setMessage(resetSuccess, "Password updated successfully. Redirecting to login\u2026");
    resetPasswordForm.reset();
    setTimeout(() => { window.location.href = "/auth"; }, 1500);
  } catch (error) {
    setMessage(resetError, error.message || "Unable to update password. Please try again.");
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

  if (password !== confirmPassword) {
    setMessage(signupError, "Passwords do not match.");
    return;
  }

  // Get referral code from localStorage
  const referralCode = localStorage.getItem('referralCode');

  try {
    authSubmissionInProgress = true;
    autoRedirectSuppressed = false;
    const result = await signUpWithEmail({ email, password, username, referralCode });

    if (result.session) {
      await redirectToNextPath(result.session);
      return;
    }

    const verificationMessage = result.verificationEmailSent
      ? "Account created. We sent a verification email. Check inbox/spam, then log in after confirming."
      : "Account created. Check your email to confirm your account, then log in. If you do not get a message, check spam and verify your inbox in Supabase Auth settings.";
    setMessage(signupSuccess, verificationMessage);
    signupForm.reset();
  } catch (error) {
    setMessage(signupError, error.message || "Signup failed. Please try again.");
  } finally {
    authSubmissionInProgress = false;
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

  if (forgotLink) {
    forgotLink.addEventListener("click", (event) => {
      event.preventDefault();
      handleForgotPassword();
    });
  }

  if (signupForm) {
    signupForm.addEventListener("submit", handleSignup);
  }

  // Detect recovery flow from URL hash before checking session
  if (window.location.hash.includes("type=recovery")) {
    showResetPanel();
  } else {
    redirectIfLoggedIn().catch((error) => {
      setMessage(loginError, error.message || "Unable to verify your session.");
    });
  }

  onAuthEvent((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      showResetPanel();
    } else if (event === "SIGNED_OUT") {
      authSubmissionInProgress = false;
      redirectInProgress = false;
      autoRedirectSuppressed = false;
      clearRecentRedirectTarget();
    } else if (event === "SIGNED_IN" && session && !isRecoveryFlow && !redirectInProgress && !authSubmissionInProgress) {
      redirectToNextPath(session).catch((error) => {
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
      if (input.type === 'password') {
        input.type = 'text';
        this.innerHTML = '<i class="fas fa-eye-slash"></i>';
      } else {
        input.type = 'password';
        this.innerHTML = '<i class="fas fa-eye"></i>';
      }
    });
  });
}

init();