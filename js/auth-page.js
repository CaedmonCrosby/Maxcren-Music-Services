import { getSession, onAuthStateChange, signInWithEmail, signUpWithEmail } from "./supabase-client.js";

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const loginError = document.getElementById("login-error");
const signupError = document.getElementById("signup-error");
const signupSuccess = document.getElementById("signup-success");
const logoutSuccess = document.getElementById("logout-success");
const tabs = document.querySelectorAll("[data-auth-tab]");
const panels = document.querySelectorAll("[data-auth-panel]");

function setMessage(element, message) {
  if (!element) return;
  element.textContent = message || "";
  element.style.display = message ? "block" : "none";
}

function getNextPath() {
  const params = new URLSearchParams(window.location.search);
  return params.get("next") || "dashboard.html";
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

  try {
    const result = await signUpWithEmail({ email, password, username });

    if (result.session) {
      window.location.href = getNextPath();
      return;
    }

    setMessage(
      signupSuccess,
      "Account created. Check your email to confirm your account, then log in."
    );
    signupForm.reset();
  } catch (error) {
    setMessage(signupError, error.message || "Signup failed. Please try again.");
  }
}

function init() {
  const config = window.__SUPABASE_CONFIG__ || {};
  const hasPlaceholderConfig =
    String(config.url || "").includes("your-project-url") ||
    String(config.anonKey || "").includes("your-anon-public-key");

  if (hasPlaceholderConfig) {
    setMessage(loginError, "Authentication is not configured yet. Add real Supabase credentials in env.js.");
    return;
  }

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

  if (signupForm) {
    signupForm.addEventListener("submit", handleSignup);
  }

  redirectIfLoggedIn().catch((error) => {
    setMessage(loginError, error.message || "Unable to verify your session.");
  });

  onAuthStateChange((session) => {
    if (session) {
      window.location.href = getNextPath();
    }
  });
}

init();