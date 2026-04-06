import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config = window.__SUPABASE_CONFIG__ || {};
const authRedirectUrl = window.__AUTH_REDIRECT_URL__ || window.AUTH_REDIRECT_URL || null;

if (!config.url || !config.anonKey) {
  throw new Error("Missing Supabase configuration. Ensure js/supabase-env.js loads first.");
}

export const supabase = createClient(config.url, config.anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Keep a "sb-access-token" cookie in sync with the Supabase session so
// the Netlify edge function (netlify/edge-functions/auth-guard.ts) can
// verify auth before the page is even served.
(function syncAuthCookie() {
  supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.access_token) {
      const maxAge = session.expires_in ?? 3600;
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie =
        `sb-access-token=${encodeURIComponent(session.access_token)}` +
        `; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
    } else {
      // Clear the cookie on sign-out or session expiry
      document.cookie =
        "sb-access-token=; path=/; max-age=0; SameSite=Lax";
    }
  });
})();

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const session = data.session;
  // Set cookie immediately so the edge function sees it before any redirect.
  if (session?.access_token) {
    const maxAge = session.expires_in ?? 3600;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie =
      `sb-access-token=${encodeURIComponent(session.access_token)}` +
      `; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
  }
  return session;
}

export async function requireAuth(redirectTo = "/auth") {
  const session = await getSession();
  if (!session) {
    const pathname = window.location.pathname || "/dashboard.html";
    let normalizedPath = pathname === "/"
      ? "/"
      : pathname.replace(/\/+$/, "").replace(/\.html$/i, "");
    if (!normalizedPath || normalizedPath === "/index") {
      normalizedPath = "/";
    }

    if (["/admin", "/dashboard", "/account-settings"].includes(normalizedPath)) {
      normalizedPath = `${normalizedPath}.html`;
    }

    const next = encodeURIComponent(
      `${normalizedPath}${window.location.search || ""}${window.location.hash || ""}`
    );
    window.location.href = `${redirectTo}?next=${next}`;
    return null;
  }

  // Refresh the session to ensure it's valid
  try {
    await supabase.auth.refreshSession({
      refresh_token: session.refresh_token,
    });
  } catch (refreshError) {
    console.warn("Session refresh failed in requireAuth:", refreshError.message);
    // If refresh fails, proceed with current session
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

export async function signUpWithEmail({ email, password, username, referralCode }) {
  const redirectUrl = authRedirectUrl || `${window.location.origin}/auth`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        username: username || null,
      },
      emailRedirectTo: redirectUrl,
    },
  });

  if (error) throw error;

  let verificationEmailSent = false;
  if (data?.user && !data?.session) {
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: redirectUrl,
        },
      });
      verificationEmailSent = !resendError;
    } catch {
      verificationEmailSent = false;
    }
  }

  // Process referral if code provided
  if (referralCode && data?.user?.id) {
    try {
      await supabase.rpc('process_referral_signup', {
        referred_user_id: data.user.id,
        referral_code: referralCode
      });
    } catch (referralError) {
      console.warn('Referral processing failed:', referralError);
      // Don't fail signup if referral fails
    }
  }

  // Profile creation is now handled by the database trigger
  // No need to manually upsert here

  return {
    ...data,
    verificationEmailSent,
  };
}

export async function signInWithEmail({ email, password }) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function requestPasswordResetEmail(email) {
  const redirectUrl = authRedirectUrl || `${window.location.origin}/auth`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectUrl,
  });
  if (error) throw error;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function upsertProfile(userId, payload = {}) {
  const { error } = await supabase.from("profiles").upsert(
    {
      id: userId,
      ...payload,
    },
    { onConflict: "id" }
  );

  if (error) throw error;
}

export async function getProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, created_at, username, full_name, preferred_contact, notify_by_email, marketing_emails")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;

  if (data) {
    return data;
  }

  const fallbackProfile = {
    username: null,
    full_name: null,
    preferred_contact: "email",
    notify_by_email: true,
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
    .select("subscribed, updated_at")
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

export async function subscribeNewsletterAnonymous(email) {
  const { data, error } = await supabase.rpc("subscribe_newsletter_anonymous", {
    p_email: email,
  });

  if (error) throw error;
  return data;
}

export async function resetPasswordForEmail(email) {
  const redirectUrl = authRedirectUrl || `${window.location.origin}/auth`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectUrl,
  });
  if (error) throw error;
  return true;
}