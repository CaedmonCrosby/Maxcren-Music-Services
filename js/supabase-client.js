// Rocket Loader / late script order can leave window.supabase undefined at
// first module evaluation. Resolve createClient defensively.
function resolveCreateClient() {
  const sdk = window.supabase;
  if (sdk && typeof sdk.createClient === "function") {
    return sdk.createClient;
  }
  throw new Error(
    "Supabase browser SDK is not loaded. Hard-refresh the page (Ctrl+F5). If this keeps happening, disable Cloudflare Rocket Loader for maxcren.com."
  );
}

const config = window.__SUPABASE_CONFIG__ || {};
const authRedirectUrl = window.__AUTH_REDIRECT_URL__ || window.AUTH_REDIRECT_URL || null;

function isAccessTokenExpired(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    // Treat as expired if fewer than 30 s of life remain so the edge
    // function never receives an about-to-expire JWT.
    return typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000) + 30;
  } catch {
    return true;
  }
}

function shouldRefreshSession(session) {
  const expiresAt = Number(session?.expires_at || 0);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return true;
  return expiresAt < Math.floor(Date.now() / 1000) + 300;
}

export async function persistAccessTokenCookie(session) {
  const token = session?.access_token && !isAccessTokenExpired(session.access_token)
    ? session.access_token
    : "";
  const maxAge = token ? (session.expires_in ?? 3600) : 0;
  const body = JSON.stringify({ access_token: token, expires_in: maxAge });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body,
      });
      if (response.ok) return;
    } catch {
      // Cookie sync is UX-only for the Pages auth-guard. RLS still protects data.
    }
  }
}

function syncAccessTokenCookie(session) {
  void persistAccessTokenCookie(session);
}

function getAuthRedirectUrl() {
  return authRedirectUrl || `${window.location.origin}/auth`;
}

function shouldFallbackToSupabaseAuthReset(error) {
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("failed to send a request to the edge function") ||
    message.includes("failed to fetch") ||
    message.includes("functionsfetcherror")
  );
}

async function invokeCustomPasswordReset(email, redirectUrl) {
  const { data, error } = await supabase.functions.invoke("send-password-reset-email", {
    body: {
      email,
      redirectTo: redirectUrl,
    },
  });

  if (error) {
    throw new Error(data?.error || await getEdgeFunctionErrorMessage(error, error.message || "Unable to send the password reset email."));
  }

  if (data?.error) {
    throw new Error(data.error);
  }

  return data || { ok: true };
}

if (!config.url || !config.anonKey) {
  throw new Error("Missing Supabase configuration. Ensure env.js and js/supabase-env.js load before this module.");
}

const createClient = resolveCreateClient();

export const supabase = createClient(config.url, config.anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Keep an HttpOnly "sb-access-token" cookie in sync via /api/session so
// Pages middleware can verify auth before the page is served. JS cannot
// read that cookie.
(function syncAuthCookie() {
  supabase.auth.onAuthStateChange((_event, session) => {
    syncAccessTokenCookie(session);
  });
})();

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const session = data.session;
  await persistAccessTokenCookie(session);
  return session;
}

let bootstrapPromise = null;

async function waitForSessionBootstrap(timeoutMs = 2000) {
  if (bootstrapPromise) return bootstrapPromise;

  bootstrapPromise = (async () => {
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;

      if (data.session) {
        await persistAccessTokenCookie(data.session);
        return data.session;
      }

      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }

    return null;
  })();

  try {
    return await bootstrapPromise;
  } finally {
    bootstrapPromise = null;
  }
}

export async function requireAuth(redirectTo = "/auth") {
  let session = await getSession();
  if (!session) {
    try {
      session = await waitForSessionBootstrap(400);
    } catch (bootstrapError) {
      console.warn("Session bootstrap wait failed in requireAuth:", bootstrapError.message);
    }
  }

  if (!session) {
    const pathname = window.location.pathname || "/dashboard";
    let normalizedPath = pathname === "/"
      ? "/"
      : pathname.replace(/\/+$/, "").replace(/\.html$/i, "");
    if (!normalizedPath || normalizedPath === "/index") {
      normalizedPath = "/";
    }

    const next = encodeURIComponent(
      `${normalizedPath}${window.location.search || ""}${window.location.hash || ""}`
    );
    window.location.replace(`${redirectTo}?next=${next}`);
    return null;
  }

  // Refresh only when the token is close to expiry. Avoid an extra auth
  // round-trip on every protected page load.
  if (shouldRefreshSession(session)) {
    try {
      const { data } = await supabase.auth.refreshSession({
        refresh_token: session.refresh_token,
      });
      if (data?.session) {
        session = data.session;
        syncAccessTokenCookie(session);
      }
    } catch (refreshError) {
      console.warn("Session refresh failed in requireAuth:", refreshError.message);
    }
  }

  try {
    if (await sessionNeedsSecondFactor()) {
      const pathname = window.location.pathname || "/dashboard";
      let normalizedPath = pathname === "/"
        ? "/"
        : pathname.replace(/\/+$/, "").replace(/\.html$/i, "");
      if (!normalizedPath || normalizedPath === "/index") {
        normalizedPath = "/";
      }
      const next = encodeURIComponent(
        `${normalizedPath}${window.location.search || ""}${window.location.hash || ""}`
      );
      window.location.replace(`${redirectTo}?next=${next}`);
      return null;
    }
  } catch (mfaGateError) {
    console.warn("Second-factor check failed in requireAuth:", mfaGateError.message);
  }

  return session;
}

export function onAuthStateChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return () => data.subscription.unsubscribe();
}

export function onAuthEvent(callback) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data.subscription.unsubscribe();
}

export async function updateUserPassword(newPassword) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

async function invokeSignupEmail({ email, password, username, purpose, referralCode }) {
  const redirectUrl = getAuthRedirectUrl();
  const { data: mailed, error: mailErr } = await supabase.functions.invoke("send-password-reset-email", {
    body: {
      email,
      password: password || "",
      purpose,
      redirectTo: redirectUrl,
      username: username || "",
      referralCode: referralCode || "",
    },
  });
  if (mailErr) {
    throw new Error(
      mailed?.error
      || await getEdgeFunctionErrorMessage(mailErr, "Could not send the confirmation email.")
    );
  }
  if (mailed?.error) {
    throw new Error(mailed.error);
  }
  return mailed || { ok: true };
}

export async function signUpWithEmail({ email, password, username, referralCode }) {
  // Auth SMTP is broken (535). Never call supabase.auth.signUp() — it 500s.
  const normalizedName = String(username || "").trim();
  if (!normalizedName) {
    throw new Error("Enter your name.");
  }
  const normalizedPassword = String(password || "");
  if (normalizedPassword.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  if (normalizedPassword.length > 72) {
    throw new Error("Password cannot be longer than 72 characters.");
  }

  const mailed = await invokeSignupEmail({
    email,
    password: normalizedPassword,
    username: normalizedName,
    purpose: "signup",
    referralCode,
  });

  const user = mailed?.user || null;
  const referralFailed = Boolean(referralCode) && user?.referralApplied !== true;

  return {
    user,
    session: null,
    verificationEmailSent: !mailed?.autoConfirmed,
    autoConfirmed: Boolean(mailed?.autoConfirmed),
    referralFailed,
  };
}

export async function resendSignupConfirmation(email) {
  return invokeSignupEmail({
    email,
    purpose: "resend",
  });
}

export async function signInWithEmail({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  syncAccessTokenCookie(data?.session || null);
  return data;
}

export async function requestPasswordResetEmail(email) {
  return resetPasswordForEmail(email);
}

export async function signOut({ scope = "local" } = {}) {
  await revokeMfaDevices();
  try {
    localStorage.removeItem(MFA_DEVICE_KEY);
  } catch {
    // Ignore storage failures; server-side trust is already revoked.
  }
  const { error } = await supabase.auth.signOut({ scope });
  if (error) throw error;
  await persistAccessTokenCookie(null);
}

export async function signOutAllDevices() {
  await revokeMfaDevices();
  return signOut({ scope: "global" });
}

function isMissingProfileColumnError(error, columnName) {
  const message = String(error?.message || "").toLowerCase();
  const normalizedColumn = String(columnName || "").toLowerCase();

  return (
    message.includes(normalizedColumn) &&
    (
      message.includes("column") ||
      message.includes("schema cache") ||
      message.includes("could not find")
    )
  );
}

export async function upsertProfile(userId, payload = {}) {
  if (!userId) throw new Error("User ID is required to update profile.");
  const profilePayload = {
    id: userId,
    ...payload,
  };

  const ignoredColumns = [];

  let { error } = await supabase.from("profiles").upsert(profilePayload, { onConflict: "id" });

  if (error && "appearance_theme" in payload && isMissingProfileColumnError(error, "appearance_theme")) {
    const { appearance_theme, ...fallbackPayload } = profilePayload;
    ignoredColumns.push("appearance_theme");
    ({ error } = await supabase.from("profiles").upsert(fallbackPayload, { onConflict: "id" }));
  }

  if (error) throw error;

  return { ignoredColumns };
}

export const MFA_METHOD_KEYS = ["passkey", "totp", "email"];

export function normalizeMfaMethodPriority(value) {
  const incoming = Array.isArray(value) ? value : [];
  const seen = new Set();
  const out = [];
  for (const item of incoming) {
    const key = String(item || "").trim().toLowerCase();
    if (!MFA_METHOD_KEYS.includes(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  for (const key of MFA_METHOD_KEYS) {
    if (!seen.has(key)) out.push(key);
  }
  return out;
}

export async function getMfaMethodPriority() {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("mfa_method_priority")
      .eq("id", (await supabase.auth.getUser()).data?.user?.id || "")
      .maybeSingle();
    if (error) return normalizeMfaMethodPriority([]);
    return normalizeMfaMethodPriority(data?.mfa_method_priority);
  } catch {
    return normalizeMfaMethodPriority([]);
  }
}

export async function saveMfaMethodPriority(userId, order) {
  if (!userId) throw new Error("Sign in to save 2FA order.");
  const mfa_method_priority = normalizeMfaMethodPriority(order);
  const { error } = await supabase
    .from("profiles")
    .update({ mfa_method_priority })
    .eq("id", userId);
  if (error) throw error;
  return mfa_method_priority;
}

export async function getProfile(userId) {
  const baseProfileSelect = "id, created_at, username, full_name, preferred_contact, notify_by_email, marketing_emails";

  let { data, error } = await supabase
    .from("profiles")
    .select(`${baseProfileSelect}, appearance_theme, mfa_method_priority`)
    .eq("id", userId)
    .maybeSingle();

  if (error && isMissingProfileColumnError(error, "mfa_method_priority")) {
    ({ data, error } = await supabase
      .from("profiles")
      .select(`${baseProfileSelect}, appearance_theme`)
      .eq("id", userId)
      .maybeSingle());
    if (data) data = { ...data, mfa_method_priority: ["passkey", "totp", "email"] };
  }

  if (error && isMissingProfileColumnError(error, "appearance_theme")) {
    ({ data, error } = await supabase
      .from("profiles")
      .select(baseProfileSelect)
      .eq("id", userId)
      .maybeSingle());
  }

  if (error && isMissingProfileColumnError(error, "marketing_emails")) {
    const coreSelect = "id, created_at, username, full_name, preferred_contact, notify_by_email";
    ({ data, error } = await supabase
      .from("profiles")
      .select(coreSelect)
      .eq("id", userId)
      .maybeSingle());
    if (data) data = { ...data, marketing_emails: false };
  }

  if (error) throw error;

  if (data) {
    return {
      ...data,
      appearance_theme: data.appearance_theme ?? null,
    };
  }

  const fallbackProfile = {
    username: null,
    full_name: null,
    preferred_contact: "email",
    notify_by_email: true,
    marketing_emails: false,
    appearance_theme: null,
  };

  await upsertProfile(userId, fallbackProfile);
  return {
    id: userId,
    created_at: null,
    ...fallbackProfile,
  };
}

function isMissingRelationError(error, relationName) {
  const message = String(error?.message || "").toLowerCase();
  const normalizedRelation = String(relationName || "").toLowerCase();

  return (
    message.includes("could not find the table") ||
    message.includes(`relation \"${normalizedRelation}\" does not exist`) ||
    message.includes(`table \"${normalizedRelation}\" does not exist`) ||
    message.includes(normalizedRelation)
  );
}

export async function listDashboardNotes(userId) {
  const { data, error } = await supabase
    .from("dashboard_notes")
    .select("id, body, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingRelationError(error, "dashboard_notes")) {
      throw new Error("Dashboard notes table is not available yet.");
    }
    throw error;
  }

  return data || [];
}

export async function createDashboardNote(userId, body, createdAt = null) {
  const payload = {
    user_id: userId,
    body,
  };

  if (createdAt) {
    payload.created_at = createdAt;
  }

  const { data, error } = await supabase
    .from("dashboard_notes")
    .insert(payload)
    .select("id, body, created_at")
    .single();

  if (error) {
    if (isMissingRelationError(error, "dashboard_notes")) {
      throw new Error("Dashboard notes table is not available yet.");
    }
    throw error;
  }

  return data;
}

export async function deleteDashboardNote(noteId) {
  const { error } = await supabase.from("dashboard_notes").delete().eq("id", noteId);

  if (error) {
    if (isMissingRelationError(error, "dashboard_notes")) {
      throw new Error("Dashboard notes table is not available yet.");
    }
    throw error;
  }
}

export async function clearDashboardNotes(userId) {
  const { error } = await supabase.from("dashboard_notes").delete().eq("user_id", userId);

  if (error) {
    if (isMissingRelationError(error, "dashboard_notes")) {
      throw new Error("Dashboard notes table is not available yet.");
    }
    throw error;
  }
}

export async function getAppRole() {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!user) return "customer";

  const { data, error } = await supabase
    .from("app_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    const message = String(error.message || "").toLowerCase();
    // If the schema migration has not been run yet, default safely to customer.
    if (message.includes("could not find the table") || message.includes("app_roles")) {
      return "customer";
    }
    throw error;
  }
  return data?.role || "customer";
}

export async function isAdmin() {
  const role = await getAppRole();
  return role === "admin";
}

export async function getAdminAnalytics() {
  const { data, error } = await supabase.rpc("get_admin_analytics");
  if (error) throw error;
  return data;
}

async function getEdgeFunctionErrorMessage(error, fallbackMessage) {
  const directMessage = String(error?.message || "").trim();

  if (error?.context) {
    try {
      const cloned = typeof error.context.clone === "function"
        ? error.context.clone()
        : error.context;
      const payload = await cloned.json();
      const detailedMessage = String(payload?.error || payload?.message || "").trim();
      if (detailedMessage) {
        return detailedMessage;
      }
    } catch {
      // Fall back to the generic message below.
    }
  }

  return directMessage || fallbackMessage;
}

function shouldFallbackToDirectRequestInsert(error) {
  const message = String(error?.message || "").toLowerCase();
  const statusCode = Number(error?.context?.status || 0);
  return message.includes("failed to send a request to the edge function")
    || message.includes("functionsfetcherror")
    || message.includes("failed to fetch")
    || statusCode === 404;
}

const LEGACY_PAYMENT_DRAFT_COLUMNS = [
  "payment_plan_code",
  "payment_bundle_requested",
  "bundle_source_request_id",
  "payment_amount_cents",
  "payment_currency",
  "payment_expires_at",
];

function isLegacyServiceRequestColumnError(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("service_requests")
    && (message.includes("schema cache") || message.includes("column"));
}

export async function getSubscriptionStatusSnapshot({ sessionId = "" } = {}) {
  const payload = sessionId ? { session_id: sessionId } : {};
  const { data, error } = await supabase.functions.invoke("get-subscription-status", {
    body: payload,
  });

  if (error) {
    throw new Error(await getEdgeFunctionErrorMessage(error, "Unable to load subscription status."));
  }

  return data?.subscription || null;
}

export async function createServiceRequest(payload = {}) {
  const normalizedPayload = Object.fromEntries(
    Object.entries(payload || {}).filter(([, value]) => value !== undefined)
  );

  const functionResult = await supabase.functions.invoke("create-service-request", {
    body: normalizedPayload,
  });

  if (!functionResult.error && functionResult.data?.request) {
    return functionResult.data.request;
  }

  const functionErrorMessage = functionResult.data?.error
    || await getEdgeFunctionErrorMessage(functionResult.error, "Unable to create your request.");

  if (!shouldFallbackToDirectRequestInsert(functionResult.error)) {
    throw new Error(functionErrorMessage || "Unable to create your request.");
  }

  const category = String(normalizedPayload.category || "").trim().toLowerCase();
  if (category === "strategy") {
    throw new Error(
      "Strategy consultation requests require the create-service-request Edge Function to be deployed."
    );
  }

  const fallbackPayload = { ...normalizedPayload };
  if (!fallbackPayload.user_id) {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError) {
      throw userError;
    }

    if (!user?.id) {
      throw new Error("You must be signed in before submitting a request.");
    }

    fallbackPayload.user_id = user.id;
  }

  if (fallbackPayload.current_checkpoint == null) {
    fallbackPayload.current_checkpoint = 0;
  }

  let { data, error } = await supabase
    .from("service_requests")
    .insert(fallbackPayload)
    .select("id, title, category, description, status, notify_by_email, attachment_paths, created_at, updated_at")
    .single();

  if (error && isLegacyServiceRequestColumnError(error)) {
    const legacyPayload = { ...fallbackPayload };
    for (const columnName of LEGACY_PAYMENT_DRAFT_COLUMNS) {
      delete legacyPayload[columnName];
    }
    // Older schemas may lack current_checkpoint; drop it and retry.
    if (String(error.message || "").includes("current_checkpoint")) {
      delete legacyPayload.current_checkpoint;
    }

    const retry = await supabase
      .from("service_requests")
      .insert(legacyPayload)
      .select("id, title, category, description, status, notify_by_email, attachment_paths, created_at, updated_at")
      .single();

    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw error;
  }

  return data;
}

export async function setSubscriptionPreference({ enabled, planCode = null, notes = null }) {
  const { data, error } = await supabase.rpc("set_subscription_preference", {
    p_enabled: enabled,
    p_plan_code: planCode,
    p_notes: notes,
  });

  if (error) throw error;
  return data;
}

export async function setNewsletterSubscription(subscribed) {
  const { data, error } = await supabase.rpc("set_newsletter_subscription", {
    p_subscribed: subscribed,
  });

  if (!error) return data;

  const message = String(error.message || "").toLowerCase();
  const isLegacyEmailConflict =
    message.includes("duplicate key value") && message.includes("newsletter_subscriptions_pkey");

  if (!isLegacyEmailConflict) {
    throw error;
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;
  const userEmail = user?.email;
  if (!userEmail) {
    throw new Error("Unable to resolve your account email for newsletter updates.");
  }

  if (subscribed) {
    const { data: compatibilityData, error: compatibilityError } = await supabase.rpc(
      "subscribe_newsletter_anonymous",
      {
        p_email: userEmail,
      }
    );

    if (compatibilityError) throw compatibilityError;

    return {
      subscribed: true,
      updated_at: compatibilityData?.updated_at || new Date().toISOString(),
    };
  }

  throw new Error(
    "Your newsletter record is from an older schema and needs a one-time migration before unsubscribe is available."
  );
}

export async function getNewsletterSubscription(userId) {
  const { data, error } = await supabase
    .from("newsletter_subscriptions")
    .select("subscribed, articles, updated_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    const message = String(error.message || "").toLowerCase();
    if (message.includes("could not find the table") || message.includes("newsletter_subscriptions")) {
      return null;
    }
    throw error;
  }

  return data;
}

async function invokeEmailSubscribe(body, fallbackMessage) {
  const { data, error } = await supabase.functions.invoke("email-subscribe", { body });
  if (error) {
    const raw = String(error.message || "");
    if (/failed to fetch|networkerror|cors/i.test(raw)) {
      throw new Error("Could not reach the signup service. Check your connection and try again.");
    }
    throw new Error(data?.error || await getEdgeFunctionErrorMessage(error, fallbackMessage));
  }
  if (data && data.ok === false) throw new Error(data.error || fallbackMessage);
  return data || {};
}

/**
 * Sign up for email lists ("articles", "newsletter"). Signed-out visitors get a
 * confirmation email first; returns { status: "pending" | "subscribed" }.
 */
export async function emailSubscribe(email, lists, source = "site") {
  return invokeEmailSubscribe(
    { email: String(email || "").trim().toLowerCase(), lists, source },
    "We couldn't sign up that email right now. Try again in a minute."
  );
}

/** Account settings: set the signed-in user's newsletter and article emails. */
export async function setEmailPreferences({ newsletter, articles }) {
  return invokeEmailSubscribe(
    { action: "preferences", newsletter: Boolean(newsletter), articles: Boolean(articles) },
    "Failed to update email preferences."
  );
}

/** Confirmation page: use the token from the emailed link. */
export async function confirmEmailSubscription(token) {
  return invokeEmailSubscribe(
    { action: "confirm", token: String(token || "") },
    "This confirmation link is not valid or has expired. Sign up again to get a new one."
  );
}

export async function subscribeNewsletterAnonymous(email) {
  const { data, error } = await supabase.rpc("subscribe_newsletter_anonymous", {
    p_email: email,
  });

  if (error) throw error;
  return data;
}

export async function resetPasswordForEmail(email) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error("Email is required.");
  }

  const redirectUrl = getAuthRedirectUrl();
  try {
    await invokeCustomPasswordReset(normalizedEmail, redirectUrl);
    return true;
  } catch (error) {
    throw new Error(
      await getEdgeFunctionErrorMessage(error, error?.message || "Unable to send the password reset email.")
    );
  }
}

export async function invokeEmailMfa(body = {}) {
  const { data, error } = await supabase.functions.invoke("email-mfa", { body });
  if (error) {
    const raw = String(error.message || "");
    if (/failed to fetch|networkerror|cors/i.test(raw)) {
      throw new Error("Could not reach email verification. Refresh and try again.");
    }
    throw new Error(
      data?.error || await getEdgeFunctionErrorMessage(error, error.message || "Email verification failed.")
    );
  }
  if (data?.error && !data?.cooldown) {
    throw new Error(data.error);
  }
  return data || { ok: true };
}

export async function getEmailMfaStatus() {
  try {
    const data = await invokeEmailMfa({ action: "status" });
    return {
      enabled: Boolean(data?.enabled),
      approved: Boolean(data?.approved),
    };
  } catch {
    return { enabled: false, approved: false };
  }
}

let emailMfaSendInFlight = null;

export async function sendEmailMfaCode(purpose = "login") {
  if (emailMfaSendInFlight) return emailMfaSendInFlight;
  emailMfaSendInFlight = invokeEmailMfa({ action: "send", purpose }).finally(() => {
    emailMfaSendInFlight = null;
  });
  return emailMfaSendInFlight;
}

export async function verifyEmailMfaCode(code, purpose = "login") {
  return invokeEmailMfa({ action: "verify", purpose, code });
}

export async function invokePasskeyMfa(body = {}) {
  const { data, error } = await supabase.functions.invoke("passkey-mfa", { body });
  if (error) {
    const raw = String(error.message || "");
    if (/failed to fetch|networkerror|cors/i.test(raw)) {
      throw new Error("Could not reach passkey verification. Refresh and try again.");
    }
    throw new Error(
      data?.error || await getEdgeFunctionErrorMessage(error, error.message || "Passkey verification failed.")
    );
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data || { ok: true };
}

export async function getPasskeyMfaStatus() {
  try {
    const data = await invokePasskeyMfa({ action: "status" });
    return {
      enabled: Boolean(data?.enabled),
      approved: Boolean(data?.approved),
      count: Number(data?.count || 0),
      passkeys: Array.isArray(data?.passkeys) ? data.passkeys : [],
    };
  } catch {
    return { enabled: false, approved: false, count: 0, passkeys: [] };
  }
}

const MFA_DEVICE_KEY = "maxcren-mfa-device";
const MFA_TRUST_DAYS = 7;

export function getMfaDeviceToken() {
  try {
    let token = String(localStorage.getItem(MFA_DEVICE_KEY) || "");
    if (token.length < 24) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(MFA_DEVICE_KEY, token);
    }
    return token;
  } catch {
    return "";
  }
}

export async function isMfaDeviceTrusted() {
  const token = getMfaDeviceToken();
  if (!token) return false;
  try {
    const { data, error } = await supabase.rpc("mfa_device_ok", { p_token: token });
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function trustCurrentMfaDevice() {
  const token = getMfaDeviceToken();
  if (!token) return false;
  try {
    const { data, error } = await supabase.rpc("trust_mfa_device", {
      p_token: token,
      p_days: MFA_TRUST_DAYS,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function revokeMfaDevices() {
  try {
    await supabase.rpc("revoke_mfa_devices");
  } catch {
    // Best-effort: sign-out should still proceed.
  }
}

export async function sessionNeedsSecondFactor() {
  try {
    if (await isMfaDeviceTrusted()) {
      return false;
    }
  } catch {
    // Fall through to AAL / email MFA checks.
  }

  let aal2 = false;
  let totpNeeded = false;
  try {
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    aal2 = aalData?.currentLevel === "aal2";
    totpNeeded = aalData?.nextLevel === "aal2" && !aal2;
  } catch {
    // Ignore AAL lookup failures and still check email / passkey MFA.
  }

  const passkey = await getPasskeyMfaStatus();
  if (totpNeeded && !passkey.approved) {
    return true;
  }

  try {
    const { data: ok, error } = await supabase.rpc("email_mfa_session_ok");
    if (!error && ok === false && !passkey.approved) {
      return true;
    }
    if (error) {
      const status = await getEmailMfaStatus();
      if (status.enabled && !status.approved && !passkey.approved) return true;
    }
  } catch {
    try {
      const status = await getEmailMfaStatus();
      if (status.enabled && !status.approved && !passkey.approved) return true;
    } catch {
      // Ignore email MFA lookup failures.
    }
  }

  if (passkey.enabled && !passkey.approved && !aal2) {
    return true;
  }

  return false;
}
