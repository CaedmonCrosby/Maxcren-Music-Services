/**
 * Same-page sign-in / sign-up so public forms keep filled fields and selected files.
 * Prefer this over navigating to /auth when a guest tries to submit.
 */
import { getSession, sessionNeedsSecondFactor, signInWithEmail, signUpWithEmail } from "./supabase-client.js?v=20260928a";
import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";

let modalEl = null;
let stylesInjected = false;

function clearStoredReferralCode(code, result) {
  const used = String(code || "").trim();
  if (!used) return;
  const redeemed = result?.referralFailed !== true;
  if (window.MaxcrenReferral && typeof window.MaxcrenReferral.clearAfterSignup === "function") {
    window.MaxcrenReferral.clearAfterSignup(used, { redeemed });
    return;
  }
  try {
    localStorage.removeItem("referralCode");
  } catch {
    /* ignore */
  }
}

function injectStyles() {
  if (stylesInjected || document.getElementById("auth-gate-modal-styles")) return;
  stylesInjected = true;
  const style = document.createElement("style");
  style.id = "auth-gate-modal-styles";
  style.textContent = `
    .auth-gate-overlay {
      position: fixed; inset: 0; z-index: 10080;
      background: rgba(0,0,0,0.72);
      display: flex; align-items: center; justify-content: center;
      padding: 16px;
      backdrop-filter: blur(6px);
    }
    .auth-gate-panel {
      width: min(420px, 100%);
      background: #151515;
      border: 1px solid #2a2a2a;
      border-radius: 16px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.55);
      padding: 1.35rem 1.4rem 1.25rem;
      color: #e8e8e8;
      font-family: Inter, system-ui, sans-serif;
    }
    .auth-gate-panel h2 {
      margin: 0 0 0.35rem;
      font-size: 1.15rem;
      font-weight: 750;
      color: #fff;
      letter-spacing: -0.02em;
    }
    .auth-gate-panel .auth-gate-lead {
      margin: 0 0 1rem;
      font-size: 0.88rem;
      color: #9a9a9a;
      line-height: 1.5;
    }
    .auth-gate-tabs {
      display: flex; gap: 0.4rem; margin-bottom: 1rem;
    }
    .auth-gate-tabs button {
      flex: 1;
      min-height: 38px;
      border-radius: 999px;
      border: 1px solid #333;
      background: transparent;
      color: #a0a0a0;
      font-weight: 650;
      font-size: 0.86rem;
      cursor: pointer;
    }
    .auth-gate-tabs button.is-active {
      border-color: rgba(0,255,157,0.4);
      background: rgba(0,255,157,0.1);
      color: #b8ffe4;
    }
    .auth-gate-field { margin-bottom: 0.75rem; }
    .auth-gate-field label {
      display: block;
      font-size: 0.78rem;
      font-weight: 650;
      color: #9a9a9a;
      margin-bottom: 0.35rem;
    }
    .auth-gate-field input {
      width: 100%;
      box-sizing: border-box;
      min-height: 42px;
      border-radius: 10px;
      border: 1px solid #333;
      background: #1a1a1a;
      color: #e8e8e8;
      padding: 0.55rem 0.75rem;
      font-size: 0.95rem;
    }
    .auth-gate-field input:focus {
      outline: none;
      border-color: rgba(0,255,157,0.45);
    }
    .auth-gate-actions {
      display: flex; flex-direction: column; gap: 0.55rem; margin-top: 0.9rem;
    }
    .auth-gate-submit {
      min-height: 44px;
      border: none;
      border-radius: 999px;
      background: linear-gradient(90deg, #00ff9d, #00cc7a);
      color: #0a0a0a;
      font-weight: 800;
      font-size: 0.95rem;
      cursor: pointer;
    }
    .auth-gate-submit:disabled {
      opacity: 0.55;
      cursor: wait;
    }
    .auth-gate-cancel {
      min-height: 40px;
      border: 1px solid #333;
      border-radius: 999px;
      background: transparent;
      color: #a0a0a0;
      font-weight: 600;
      font-size: 0.88rem;
      cursor: pointer;
    }
    .auth-gate-error {
      margin: 0.5rem 0 0;
      font-size: 0.84rem;
      color: #ff8fa3;
      line-height: 1.45;
      display: none;
    }
    .auth-gate-error.is-visible { display: block; }
    .auth-gate-success {
      margin: 0.5rem 0 0;
      font-size: 0.84rem;
      color: #6ee7b7;
      line-height: 1.45;
      display: none;
    }
    .auth-gate-success.is-visible { display: block; }
    .auth-gate-fullpage {
      display: block;
      text-align: center;
      margin-top: 0.65rem;
      font-size: 0.8rem;
      color: #6b7280;
    }
    .auth-gate-fullpage a { color: #93c5fd; }
    .auth-gate-username { display: none; }
    .auth-gate-panel[data-mode="signup"] .auth-gate-username { display: block; }
  `;
  document.head.appendChild(style);
}

function ensureModal() {
  injectStyles();
  if (modalEl) return modalEl;

  modalEl = document.createElement("div");
  modalEl.className = "auth-gate-overlay";
  modalEl.hidden = true;
  modalEl.innerHTML = `
    <div class="auth-gate-panel" data-mode="signin" role="dialog" aria-modal="true" aria-labelledby="auth-gate-title">
      <h2 id="auth-gate-title">Sign in to submit</h2>
      <p class="auth-gate-lead">Stay on this page so your brief and audio files stay selected.</p>
      <div class="auth-gate-tabs">
        <button type="button" data-auth-gate-tab="signin" class="is-active">Sign in</button>
        <button type="button" data-auth-gate-tab="signup">Create account</button>
      </div>
      <form id="auth-gate-form" novalidate>
        <div class="auth-gate-field auth-gate-username">
          <label for="auth-gate-username">Name</label>
          <input id="auth-gate-username" name="username" type="text" autocomplete="name" maxlength="50">
        </div>
        <div class="auth-gate-field">
          <label for="auth-gate-email">Email</label>
          <input id="auth-gate-email" name="email" type="email" autocomplete="username" required>
        </div>
        <div class="auth-gate-field">
          <label for="auth-gate-password">Password</label>
          <input id="auth-gate-password" name="password" type="password" autocomplete="current-password" required minlength="8" maxlength="72">
        </div>
        <p class="auth-gate-error" id="auth-gate-error" role="alert"></p>
        <p class="auth-gate-success" id="auth-gate-success" role="status"></p>
        <div class="auth-gate-actions">
          <button type="submit" class="auth-gate-submit" id="auth-gate-submit">Sign in &amp; continue</button>
          <button type="button" class="auth-gate-cancel" id="auth-gate-cancel">Cancel</button>
        </div>
      </form>
      <p class="auth-gate-fullpage">Need password reset or 2FA? <a href="/auth" id="auth-gate-fullpage-link">Open full sign-in page</a></p>
    </div>
  `;
  document.body.appendChild(modalEl);
  return modalEl;
}

function setMode(mode) {
  const root = ensureModal();
  const panel = root.querySelector(".auth-gate-panel");
  const title = root.querySelector("#auth-gate-title");
  const submit = root.querySelector("#auth-gate-submit");
  const password = root.querySelector("#auth-gate-password");
  const usernameInput = root.querySelector("#auth-gate-username");
  panel.dataset.mode = mode;
  root.querySelectorAll("[data-auth-gate-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-auth-gate-tab") === mode);
  });
  if (mode === "signup") {
    title.textContent = "Create an account to submit";
    submit.textContent = "Create account & continue";
    password.autocomplete = "new-password";
    if (usernameInput) usernameInput.required = true;
  } else {
    title.textContent = "Sign in to submit";
    submit.textContent = "Sign in & continue";
    password.autocomplete = "current-password";
    if (usernameInput) usernameInput.required = false;
  }
}

function setError(message) {
  const el = ensureModal().querySelector("#auth-gate-error");
  const ok = ensureModal().querySelector("#auth-gate-success");
  ok.classList.remove("is-visible");
  ok.textContent = "";
  if (message) {
    el.textContent = message;
    el.classList.add("is-visible");
  } else {
    el.textContent = "";
    el.classList.remove("is-visible");
  }
}

function setSuccess(message) {
  const el = ensureModal().querySelector("#auth-gate-success");
  const err = ensureModal().querySelector("#auth-gate-error");
  err.classList.remove("is-visible");
  err.textContent = "";
  if (message) {
    el.textContent = message;
    el.classList.add("is-visible");
  } else {
    el.textContent = "";
    el.classList.remove("is-visible");
  }
}

/**
 * Ensure a session exists. Opens a same-page modal when needed.
 * @param {{ message?: string, fullAuthHref?: string }} [options]
 * @returns {Promise<import("@supabase/supabase-js").Session|null>}
 */
export async function ensureSessionWithModal(options = {}) {
  const existing = await getSession();
  if (existing?.user?.id && !(await sessionNeedsSecondFactor())) return existing;

  const root = ensureModal();
  const form = root.querySelector("#auth-gate-form");
  const cancelBtn = root.querySelector("#auth-gate-cancel");
  const submitBtn = root.querySelector("#auth-gate-submit");
  const fullLink = root.querySelector("#auth-gate-fullpage-link");
  const lead = root.querySelector(".auth-gate-lead");

  if (options.message) {
    lead.textContent = options.message;
  } else {
    lead.textContent = "Stay on this page so your brief and audio files stay selected.";
  }
  if (options.fullAuthHref) {
    fullLink.href = options.fullAuthHref;
  }

  setMode("signin");
  setError("");
  setSuccess("");
  form.reset();
  root.hidden = false;
  lockBodyScroll();
  trapOverlayScroll(root);

  // Prefill email: explicit option, then public form fields
  const emailInput = root.querySelector("#auth-gate-email");
  const explicitEmail = String(options.email || "").trim();
  const pageEmail = document.querySelector('form input[type="email"][name="email"], form #email, #mm-email');
  if (emailInput) {
    emailInput.value = explicitEmail || pageEmail?.value || "";
  }

  return new Promise((resolve) => {
    let settled = false;

    const cleanup = () => {
      root.hidden = true;
      unlockBodyScroll();
      form.removeEventListener("submit", onSubmit);
      cancelBtn.removeEventListener("click", onCancel);
      root.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      root.querySelectorAll("[data-auth-gate-tab]").forEach((btn) => {
        btn.removeEventListener("click", onTab);
      });
    };

    const finish = (session) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(session || null);
    };

    const onCancel = () => finish(null);

    const onBackdrop = (event) => {
      if (event.target === root) finish(null);
    };

    const onKey = (event) => {
      if (event.key === "Escape") finish(null);
    };

    const onTab = (event) => {
      const mode = event.currentTarget.getAttribute("data-auth-gate-tab");
      if (mode) {
        setMode(mode);
        setError("");
        setSuccess("");
      }
    };

    const onSubmit = async (event) => {
      event.preventDefault();
      setError("");
      setSuccess("");

      const mode = root.querySelector(".auth-gate-panel")?.dataset.mode || "signin";
      const email = String(root.querySelector("#auth-gate-email")?.value || "").trim();
      const password = String(root.querySelector("#auth-gate-password")?.value || "");
      const username = String(root.querySelector("#auth-gate-username")?.value || "").trim();

      if (!email || !password) {
        setError("Enter your email and password.");
        return;
      }
      if (mode === "signup" && !username) {
        setError("Enter your name.");
        root.querySelector("#auth-gate-username")?.focus();
        return;
      }
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password.length > 72) {
        setError("Password cannot be longer than 72 characters.");
        return;
      }

      submitBtn.disabled = true;
      const original = submitBtn.textContent;
      submitBtn.textContent = mode === "signup" ? "Creating account…" : "Signing in…";

      try {
        if (mode === "signup") {
          let referralCode = "";
          try {
            referralCode = localStorage.getItem("referralCode") || "";
          } catch {
            /* ignore */
          }
          const result = await signUpWithEmail({ email, password, username, referralCode });
          clearStoredReferralCode(referralCode, result);
          if (result?.session?.user?.id) {
            finish(result.session);
            return;
          }
          setSuccess(
            result?.autoConfirmed
              ? "Account created. Sign in with the password you chose to finish submitting."
              : "Account created. Check your email to confirm, then sign in here to finish submitting."
          );
          setMode("signin");
          return;
        }

        const data = await signInWithEmail({ email, password });
        if (data?.session?.user?.id) {
          if (await sessionNeedsSecondFactor()) {
            setError("This account uses two-factor authentication. Open the full sign-in page to continue — your form will be saved.");
            return;
          }
          finish(data.session);
          return;
        }

        // Possible MFA / no session
        setError("Sign-in needs an extra step. Open the full sign-in page to continue (your form will be saved).");
      } catch (err) {
        const msg = String(err?.message || "Unable to sign in right now.");
        if (/mfa|factor|totp|challenge|aal/i.test(msg)) {
          setError("This account uses two-factor authentication. Open the full sign-in page to continue — your form will be saved.");
        } else {
          setError(msg);
        }
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = original;
      }
    };

    form.addEventListener("submit", onSubmit);
    cancelBtn.addEventListener("click", onCancel);
    root.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
    root.querySelectorAll("[data-auth-gate-tab]").forEach((btn) => {
      btn.addEventListener("click", onTab);
    });

    window.setTimeout(() => root.querySelector("#auth-gate-email")?.focus(), 50);
  });
}

export default { ensureSessionWithModal };
