/**
 * Same-page sign-in / sign-up so public forms keep filled fields and selected files.
 * Prefer this over navigating to /auth when a guest tries to submit.
 */
import { getEmailMfaStatus, getMfaMethodPriority, getSession, persistAccessTokenCookie, sendEmailMfaCode, sessionNeedsSecondFactor, signInWithEmail, signUpWithEmail, supabase, trustCurrentMfaDevice, verifyEmailMfaCode } from "./supabase-client.js?v=20261026b";
import { hashBackupCode } from "./backup-code-hash.js";
import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";

let modalEl = null;
let stylesInjected = false;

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
      background: #161616;
      border: 1px solid #262626;
      border-radius: 16px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.55);
      padding: 1.35rem 1.4rem 1.25rem;
      color: #e0e0e0;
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
      color: #a0a0a0;
      line-height: 1.5;
    }
    .auth-gate-tabs {
      display: flex; gap: 0.4rem; margin-bottom: 1rem;
    }
    .auth-gate-tabs button {
      flex: 1;
      min-height: 38px;
      border-radius: 999px;
      border: 1px solid #262626;
      background: transparent;
      color: #a0a0a0;
      font-weight: 650;
      font-size: 0.86rem;
      cursor: pointer;
    }
    .auth-gate-tabs button.is-active {
      border-color: rgba(0,255,157,0.4);
      background: rgba(0,255,157,0.1);
      color: #e0e0e0;
    }
    .auth-gate-field { margin-bottom: 0.75rem; }
    .auth-gate-field label {
      display: block;
      font-size: 0.78rem;
      font-weight: 650;
      color: #a0a0a0;
      margin-bottom: 0.35rem;
    }
    .auth-gate-field input {
      width: 100%;
      box-sizing: border-box;
      min-height: 42px;
      border-radius: 8px;
      border: 1px solid #262626;
      background: #1a1a1a;
      color: #e0e0e0;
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
      color: #0f0f0f;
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
      border: 1px solid #262626;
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
      color: #ff6b6b;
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
      color: #a0a0a0;
    }
    .auth-gate-fullpage a { color: #93c5fd; }
    .auth-gate-username { display: none; }
    .auth-gate-mfa { display: none; }
    .auth-gate-panel[data-step="mfa"] .auth-gate-mfa { display: block; }
    .auth-gate-panel[data-step="mfa"] .auth-gate-tabs,
    .auth-gate-panel[data-step="mfa"] .auth-gate-creds { display: none; }
    .auth-gate-mfa-hint {
      margin: 0 0 0.75rem;
      font-size: 0.84rem;
      color: #a0a0a0;
      line-height: 1.5;
    }
    .auth-gate-field input.auth-gate-code {
      letter-spacing: 0.3em;
      font-variant-numeric: tabular-nums;
    }
    .auth-gate-mfa-links {
      display: flex; flex-wrap: wrap; gap: 0.35rem 1rem; margin: 0.15rem 0 0.25rem;
    }
    .auth-gate-link {
      border: none; background: none; padding: 0;
      color: #93c5fd; font-size: 0.82rem; cursor: pointer; text-decoration: underline;
    }
    .auth-gate-link:disabled { opacity: 0.55; cursor: wait; }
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
        <div class="auth-gate-creds">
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
        </div>
        <div class="auth-gate-mfa" id="auth-gate-mfa">
          <p class="auth-gate-mfa-hint" id="auth-gate-mfa-hint"></p>
          <div class="auth-gate-field" id="auth-gate-code-field">
            <label for="auth-gate-code" id="auth-gate-code-label">Verification code</label>
            <input id="auth-gate-code" class="auth-gate-code" name="one_time_code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="123456">
          </div>
          <div class="auth-gate-field" id="auth-gate-backup-field" hidden>
            <label for="auth-gate-backup-code">Backup code</label>
            <input id="auth-gate-backup-code" name="backup_code" type="text" inputmode="text" autocomplete="off" maxlength="12" placeholder="xxxx-xxxx">
          </div>
          <div class="auth-gate-mfa-links">
            <button type="button" class="auth-gate-link" data-auth-gate-mfa="resend" hidden>Resend code</button>
            <button type="button" class="auth-gate-link" data-auth-gate-mfa="email" hidden>Email me a code instead</button>
            <button type="button" class="auth-gate-link" data-auth-gate-mfa="totp" hidden>Use authenticator app</button>
            <button type="button" class="auth-gate-link" data-auth-gate-mfa="backup" hidden>Use a backup code</button>
          </div>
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

const MFA_PASSKEY_ONLY_MESSAGE = "This account signs in with a passkey. Open the full sign-in page to continue — your form will be saved.";
const MFA_COOLDOWN_MESSAGE = "Use the code already in your inbox. Wait a minute before requesting another.";

function getPrimaryTotpFactor(factorData) {
  const totpFactors = Array.isArray(factorData?.totp) ? factorData.totp : [];
  // Never challenge an unfinished enrollment factor — only verified TOTP.
  return totpFactors.find((factor) => String(factor?.status || "").toLowerCase() === "verified") || null;
}

/** Same second-factor detection the full sign-in page uses (js/auth-page.js getSecondFactorNeeds). */
async function getSecondFactorNeeds() {
  let totp = false;
  try {
    const { data: factorData } = await supabase.auth.mfa.listFactors();
    if (getPrimaryTotpFactor(factorData)) {
      try {
        const { data: aalData, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        totp = aalError ? true : aalData?.currentLevel !== "aal2";
      } catch {
        totp = true;
      }
    }
  } catch {
    try {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      totp = aalData?.nextLevel === "aal2" && aalData?.currentLevel !== "aal2";
    } catch {
      totp = false;
    }
  }

  let email = false;
  try {
    const status = await getEmailMfaStatus();
    email = Boolean(status?.enabled && !status?.approved);
  } catch {
    email = false;
  }

  let priority = ["passkey", "totp", "email"];
  try {
    priority = await getMfaMethodPriority();
  } catch {
    // Keep the default order if the profile column is missing.
  }
  return { totp, email, priority };
}

function setMfaMode(mode, email = "") {
  const root = ensureModal();
  root.querySelector(".auth-gate-panel").dataset.mfaMode = mode;
  const hint = root.querySelector("#auth-gate-mfa-hint");
  const codeField = root.querySelector("#auth-gate-code-field");
  const backupField = root.querySelector("#auth-gate-backup-field");
  const codeLabel = root.querySelector("#auth-gate-code-label");
  const available = root._mfaAvailable || {};
  codeField.hidden = mode === "backup";
  backupField.hidden = mode !== "backup";
  codeLabel.textContent = mode === "email" ? "Email code" : "Authenticator code";
  const show = (name, visible) => {
    const btn = root.querySelector(`[data-auth-gate-mfa="${name}"]`);
    if (btn) btn.hidden = !visible;
  };
  show("resend", mode === "email");
  show("email", mode !== "email" && available.email);
  show("totp", mode !== "totp" && available.totp);
  show("backup", mode !== "backup" && available.totp);
  if (mode === "email") {
    hint.textContent = email
      ? `We sent a 6-digit code to ${email}. Enter it to finish signing in.`
      : "We sent a 6-digit code to your email. Enter it to finish signing in.";
  } else if (mode === "backup") {
    hint.textContent = "Enter one of your saved backup codes to sign in.";
  } else {
    hint.textContent = email
      ? `Enter the 6-digit code from your authenticator app for ${email}.`
      : "Enter the 6-digit code from your authenticator app to finish signing in.";
  }
  root.querySelector("#auth-gate-code").value = "";
  root.querySelector("#auth-gate-backup-code").value = "";
}

async function sendLoginEmailCode() {
  const result = await sendEmailMfaCode("login");
  return result?.cooldown ? MFA_COOLDOWN_MESSAGE : "A new code was sent to your email.";
}

/** Verify the second factor exactly as js/auth-page.js does. Returns the upgraded session. */
async function verifySecondFactor(mode, rawValue) {
  if (mode === "email") {
    const code = String(rawValue || "").trim();
    if (!code) throw new Error("Enter the 6-digit code from your email.");
    await verifyEmailMfaCode(code, "login");
    await trustCurrentMfaDevice();
    return getSession();
  }

  if (mode === "backup") {
    const rawCode = String(rawValue || "").trim().replace(/-/g, "").toUpperCase();
    if (!rawCode) throw new Error("Enter a backup code.");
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
    if (!codeRow) throw new Error("Invalid or already-used backup code. Check the code and try again.");
    const { error: markError } = await supabase
      .from("mfa_backup_codes")
      .update({ used: true, used_at: new Date().toISOString() })
      .eq("id", codeRow.id);
    if (markError) throw markError;
    await trustCurrentMfaDevice();
    return getSession();
  }

  const code = String(rawValue || "").trim();
  if (!code) throw new Error("Enter the 6-digit code from your authenticator app.");
  const { data: factorData, error: factorError } = await supabase.auth.mfa.listFactors();
  if (factorError) throw factorError;
  const factor = getPrimaryTotpFactor(factorData);
  if (!factor?.id) throw new Error("No authenticator app factor is available for this account.");
  const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id });
  if (challengeError) throw challengeError;
  const { data: verifyData, error: verifyError } = await supabase.auth.mfa.verify({
    factorId: factor.id,
    challengeId: challengeData?.id,
    code,
  });
  if (verifyError) throw verifyError;
  await trustCurrentMfaDevice();
  let session = verifyData?.session || null;
  if (!session) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    session = refreshed?.session || (await getSession());
  }
  return session;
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
  delete root.querySelector(".auth-gate-panel").dataset.step;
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
    let mfaPending = false;
    let mfaEmail = "";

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
      root.querySelectorAll("[data-auth-gate-mfa]").forEach((btn) => {
        btn.removeEventListener("click", onMfaLink);
      });
      delete root.querySelector(".auth-gate-panel").dataset.step;
    };

    const finish = (session) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(session || null);
    };

    const onCancel = async () => {
      if (mfaPending && !settled) {
        // Same as the full sign-in page: don't leave a half-verified session behind.
        mfaPending = false;
        try { await supabase.auth.signOut({ scope: "local" }); } catch { /* ignore */ }
        try { await persistAccessTokenCookie(null); } catch { /* ignore */ }
      }
      finish(null);
    };

    const startMfaStep = async (session) => {
      const needs = await getSecondFactorNeeds();
      const available = { totp: needs.totp, email: needs.email };
      if (!available.totp && !available.email) {
        // Passkey-only accounts still finish on the full sign-in page.
        setError(MFA_PASSKEY_ONLY_MESSAGE);
        return;
      }
      root._mfaAvailable = available;
      mfaPending = true;
      mfaEmail = session?.user?.email || "";
      const startMode = (needs.priority || []).find((m) => available[m]) || (available.totp ? "totp" : "email");
      root.querySelector(".auth-gate-panel").dataset.step = "mfa";
      root.querySelector("#auth-gate-title").textContent = "Two-factor verification";
      submitBtn.textContent = "Verify & continue";
      setMfaMode(startMode, mfaEmail);
      setSuccess(startMode === "email"
        ? "Two-factor verification required. Check your email for a code."
        : "Two-factor verification required. Enter your authenticator code to continue.");
      if (startMode === "email") {
        const sentKey = "email-mfa-sent-at";
        let alreadySent = 0;
        try { alreadySent = Number(sessionStorage.getItem(sentKey) || 0); } catch { /* ignore */ }
        if (!alreadySent || Date.now() - alreadySent > 90 * 1000) {
          try { sessionStorage.setItem(sentKey, String(Date.now())); } catch { /* ignore */ }
          try {
            await sendEmailMfaCode("login");
          } catch (error) {
            try { sessionStorage.removeItem(sentKey); } catch { /* ignore */ }
            setError(error.message || "Unable to send the email code.");
          }
        }
      }
      window.setTimeout(() => root.querySelector(startMode === "backup" ? "#auth-gate-backup-code" : "#auth-gate-code")?.focus(), 30);
    };

    const onMfaLink = async (event) => {
      const action = event.currentTarget.getAttribute("data-auth-gate-mfa");
      const btn = event.currentTarget;
      setError("");
      setSuccess("");
      if (action === "totp" || action === "backup") {
        setMfaMode(action, mfaEmail);
        root.querySelector(action === "backup" ? "#auth-gate-backup-code" : "#auth-gate-code")?.focus();
        return;
      }
      if (action === "email") setMfaMode("email", mfaEmail);
      root.querySelector("#auth-gate-code")?.focus();
      try {
        btn.disabled = true;
        setSuccess(await sendLoginEmailCode());
      } catch (error) {
        setError(error.message || (action === "resend" ? "Unable to resend the email code." : "Unable to send the email code."));
      } finally {
        btn.disabled = false;
      }
    };

    const onBackdrop = (event) => {
      if (event.target === root) onCancel();
    };

    const onKey = (event) => {
      if (event.key === "Escape") onCancel();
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

      if (mfaPending) {
        const mfaMode = root.querySelector(".auth-gate-panel")?.dataset.mfaMode || "totp";
        const value = mfaMode === "backup"
          ? root.querySelector("#auth-gate-backup-code")?.value
          : root.querySelector("#auth-gate-code")?.value;
        submitBtn.disabled = true;
        submitBtn.textContent = "Verifying…";
        try {
          const session = await verifySecondFactor(mfaMode, value);
          if (!session?.user?.id) throw new Error("No active session found. Please sign in again.");
          try { await persistAccessTokenCookie(session); } catch { /* ignore */ }
          mfaPending = false;
          finish(session);
        } catch (err) {
          setError(err?.message || "Two-factor verification failed. Please try again.");
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Verify & continue";
        }
        return;
      }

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
      submitBtn.setAttribute("aria-busy", "true");
      const original = submitBtn.textContent;
      let leaving = false;
      submitBtn.textContent = mode === "signup" ? "Creating account…" : "Signing in…";
      if (mode !== "signup") setSuccess("Checking your email and password.");

      try {
        if (mode === "signup") {
          let referralCode = "";
          try {
            referralCode = localStorage.getItem("referralCode") || "";
          } catch {
            /* ignore */
          }
          const result = await signUpWithEmail({ email, password, username, referralCode });
          if (result?.session?.user?.id) {
            try {
              localStorage.removeItem("referralCode");
            } catch {
              /* ignore */
            }
            leaving = true;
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
            setSuccess("");
            await startMfaStep(data.session);
            return;
          }
          setSuccess("Sign-in worked. Opening your account…");
          leaving = true;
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
        if (leaving || mfaPending) return;
        submitBtn.removeAttribute("aria-busy");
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
    root.querySelectorAll("[data-auth-gate-mfa]").forEach((btn) => {
      btn.addEventListener("click", onMfaLink);
    });

    window.setTimeout(() => root.querySelector("#auth-gate-email")?.focus(), 50);
  });
}

export default { ensureSessionWithModal };
