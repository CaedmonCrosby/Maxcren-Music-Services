// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function passkeyRecentlyUsed(admin, userId) {
  const { data } = await admin
    .from("passkey_mfa_credentials")
    .select("last_used_at")
    .eq("user_id", userId);
  const rows = data || [];
  const fresh = rows.some((row) => {
    const at = new Date(row.last_used_at || 0).getTime();
    return Number.isFinite(at) && Date.now() - at < 5 * 60 * 1000;
  });
  return { enrolled: rows.length > 0, fresh };
}

async function verifyEmailLoginCode(admin, userId, emailCode) {
  const code = String(emailCode || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "That code is incorrect." };
  const { data: challenge } = await admin
    .from("email_mfa_challenges")
    .select("id, code_hash, expires_at, attempts")
    .eq("user_id", userId)
    .eq("purpose", "login")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!challenge) return { ok: false, error: "Send a code first, then enter it to confirm deletion." };
  if (new Date(challenge.expires_at).getTime() < Date.now()) {
    return { ok: false, error: "That code expired. Send a new one." };
  }
  if (Number(challenge.attempts || 0) >= 5) {
    return { ok: false, error: "Too many attempts. Send a new code." };
  }
  const incoming = await sha256Hex(`${userId}:${code}:login`);
  if (incoming !== challenge.code_hash) {
    await admin.from("email_mfa_challenges").update({ attempts: Number(challenge.attempts || 0) + 1 }).eq("id", challenge.id);
    return { ok: false, error: "That code is incorrect." };
  }
  await admin.from("email_mfa_challenges").delete().eq("id", challenge.id);
  return { ok: true };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return json({ error: "Delete-user is not configured." }, 500);
  }

  const jwt = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!jwt) return json({ error: "Authorization header required." }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: tokenUserData, error: tokenUserError } = await admin.auth.getUser(jwt);
  if (tokenUserError || !tokenUserData?.user) {
    return json({ error: "Invalid or expired session." }, 401);
  }

  const body = await request.json().catch(() => ({}));
  const userId = String(body.userId || "").trim();
  const email = String(body.email || "").trim();
  const password = String(body.password || "");
  const totpCode = String(body.totpCode || "").trim().replace(/\s/g, "");
  const emailCode = String(body.emailCode || "").trim();

  if (!userId) return json({ error: "User ID required." }, 200);
  if (!email || !password) {
    return json({ error: "Email and password are required to confirm deletion." }, 200);
  }
  if (tokenUserData.user.id !== userId) {
    return json({ error: "You can only delete your own account." }, 200);
  }

  const userClient = createClient(supabaseUrl, anonKey);
  const { error: signInError } = await userClient.auth.signInWithPassword({ email, password });
  if (signInError) {
    return json({ error: "Incorrect password. Account deletion requires your current password." }, 200);
  }

  const { data: factorData } = await userClient.auth.mfa.listFactors();
  const verifiedFactors = (factorData?.totp || []).filter((factor) => factor.status === "verified");
  let totpOk = false;
  if (verifiedFactors.length > 0 && totpCode) {
    const factor = verifiedFactors[0];
    const { data: challengeData, error: challengeError } = await userClient.auth.mfa.challenge({
      factorId: factor.id,
    });
    if (challengeError || !challengeData) {
      return json({ error: "Unable to initiate MFA verification. Please try again." }, 200);
    }
    const { error: verifyError } = await userClient.auth.mfa.verify({
      factorId: factor.id,
      challengeId: challengeData.id,
      code: totpCode,
    });
    if (verifyError) {
      return json({ error: "Incorrect authenticator code. Account deletion cancelled." }, 200);
    }
    totpOk = true;
  }

  const passkey = await passkeyRecentlyUsed(admin, userId);
  const { data: profile } = await admin
    .from("profiles")
    .select("email_mfa_enabled")
    .eq("id", userId)
    .maybeSingle();
  const emailOn = profile?.email_mfa_enabled === true;
  let emailOk = false;
  if (emailOn && emailCode) {
    const checked = await verifyEmailLoginCode(admin, userId, emailCode);
    if (!checked.ok) return json({ error: checked.error, requiresMfa: true }, 200);
    emailOk = true;
  }

  const needsStepUp = verifiedFactors.length > 0 || passkey.enrolled || emailOn;
  if (needsStepUp && !totpOk && !passkey.fresh && !emailOk) {
    return json({
      error: passkey.enrolled
        ? "Confirm this deletion with your passkey, then try again."
        : "Two-factor authentication code required.",
      requiresMfa: true,
      needsPasskey: passkey.enrolled,
      needsEmail: emailOn,
    }, 200);
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    return json({ error: "Unable to delete account. Please try again or contact support." }, 200);
  }
  return json({ success: true, ok: true });
});
