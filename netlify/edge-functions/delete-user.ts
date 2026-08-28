// @ts-ignore Deno global
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export default async (request: Request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    // @ts-ignore - Deno is available in Netlify Edge Functions
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    // @ts-ignore
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // @ts-ignore
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const authorization = request.headers.get("authorization") || "";
    const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
    const accessToken = bearerMatch?.[1] || "";

    if (!accessToken) {
      return jsonResponse({ error: "Authorization header required" }, 401);
    }

    const payload = await request.json().catch(() => null);
    const userId = String(payload?.userId || "").trim();
    const email = String(payload?.email || "").trim();
    const password = String(payload?.password || "");

    if (!userId) {
      return jsonResponse({ error: "User ID required" }, 400);
    }

    if (!email || !password) {
      return jsonResponse({ error: "Email and password are required to confirm deletion" }, 400);
    }

    const totpCode = String(payload?.totpCode || "").trim().replace(/\s/g, "");

    // Re-authenticate the user with their password before allowing deletion
    const userClient = createClient(supabaseUrl, anonKey);
    const { error: signInError } = await userClient.auth.signInWithPassword({ email, password });
    if (signInError) {
      return jsonResponse({ error: "Incorrect password. Account deletion requires your current password." }, 401);
    }

    // If the user has MFA enabled, require and verify their TOTP code
    const { data: factorData } = await userClient.auth.mfa.listFactors();
    const verifiedFactors = (factorData?.totp || []).filter((f: { status: string }) => f.status === "verified");

    if (verifiedFactors.length > 0) {
      if (!totpCode) {
        return jsonResponse({ error: "Two-factor authentication code required.", requiresMfa: true }, 400);
      }

      const factor = verifiedFactors[0];
      const { data: challengeData, error: challengeError } = await userClient.auth.mfa.challenge({ factorId: factor.id });
      if (challengeError || !challengeData) {
        return jsonResponse({ error: "Unable to initiate MFA verification. Please try again." }, 500);
      }

      const { error: verifyError } = await userClient.auth.mfa.verify({
        factorId: factor.id,
        challengeId: challengeData.id,
        code: totpCode,
      });

      if (verifyError) {
        return jsonResponse({ error: "Incorrect authenticator code. Account deletion cancelled." }, 401);
      }
    }

    const { data: tokenUserData, error: tokenUserError } = await supabase.auth.getUser(accessToken);

    if (tokenUserError || !tokenUserData?.user) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }

    if (tokenUserData.user.id !== userId) {
      return jsonResponse({ error: "You can only delete your own account" }, 403);
    }

    const { error } = await supabase.auth.admin.deleteUser(userId);

    if (error) {
      return jsonResponse({ error: "Unable to delete account. Please try again or contact support." }, 500);
    }

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ error: "Internal server error" }, 500);
  }
};
