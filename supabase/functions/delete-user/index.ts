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
  if (verifiedFactors.length > 0) {
    if (!totpCode) {
      return json({ error: "Two-factor authentication code required.", requiresMfa: true }, 200);
    }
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
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    return json({ error: "Unable to delete account. Please try again or contact support." }, 200);
  }
  return json({ success: true, ok: true });
});
