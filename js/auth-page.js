import { getSession, onAuthStateChange, onAuthEvent, resetPasswordForEmail, signInWithEmail, signUpWithEmail, updateUserPassword } from "./supabase-client.js";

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

  if (normalizedMessage.includes("email address not authorized")) {
    return "Password reset email is not configured for general delivery yet. Supabase Auth needs a custom SMTP sender before recovery emails can reach customer inboxes.";
  }

  if (normalizedMessage.includes("rate limit") || normalizedMessage.includes("too many requests")) {
    return "Password reset email is temporarily rate-limited. Wait a few minutes, then try again.";
  }

  if (normalizedMessage.includes("smtp") || normalizedMessage.includes("mailer") || normalizedMessage.includes("email") || normalizedMessage.includes("send")) {
    return `${rawMessage} Check Supabase Auth SMTP settings, sender domain verification, and spam filtering.`;
  }

  return rawMessage;
}

function sanitizeNextPath(value) {
  const fallbackPath = "/dashboard.html";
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

  const protectedRoutes = new Set(["admin", "dashboard", "account-settings"]);
  const finalPath = protectedRoutes.has(normalizedPath.toLowerCase())
    ? `/${normalizedPath}.html`
    : `/${normalizedPath}`;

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

function showResetPanel() {
  isRecoveryFlow = true;
  if (tabsContainer) tabsContainer.style.display = "none";
  panels.forEach((p) => { p.style.display = "none"; });
  if (resetPasswordPanel) resetPasswordPanel.style.display = "block";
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
    window.location.href = getNextPath();
  }
}

async function handleLogin(event) {
  event.preventDefault();
  setMessage(loginError, "");
  setMessage(loginSuccess, "");

  const formData = new FormData(loginForm);
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  try {
    await signInWithEmail({ email, password });
    window.location.href = getNextPath();
  } catch (error) {
    setMessage(loginError, error.message || "Login failed. Please try again.");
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
    const result = await signUpWithEmail({ email, password, username, referralCode });

    if (result.session) {
      window.location.href = getNextPath();
      return;
    }

    const verificationMessage = result.verificationEmailSent
      ? "Account created. We sent a verification email. Check inbox/spam, then log in after confirming."
      : "Account created. Check your email to confirm your account, then log in. If you do not get a message, check spam and verify your inbox in Supabase Auth settings.";
    setMessage(signupSuccess, verificationMessage);
    signupForm.reset();
  } catch (error) {
    setMessage(signupError, error.message || "Signup failed. Please try again.");
  }
}

function init() {
  wireTabs();

  const params = new URLSearchParams(window.location.search);
  if (params.get("mode") === "signup") {
    switchPanel("signup");
  }

  if (params.get("logout") === "success") {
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
    } else if (session && !isRecoveryFlow) {
      window.location.href = getNextPath();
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