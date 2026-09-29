/**
 * Cloudflare Pages Function: POST /api/delete-user
 * Port of netlify/edge-functions/delete-user.ts
 *
 * Required Pages env (dashboard → Settings → Environment variables):
 *   SUPABASE_URL
 *   SUPABASE_ANON_KEY
 *   SUPABASE_SERVICE_ROLE_KEY
 */

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function getEnv(context) {
  const env = context?.env || {};
  const url = String(
    env.SUPABASE_URL
    || env.supabaseUrl
    || "https://dqrrtrndszmeyggxvxfj.supabase.co"
  ).replace(/\/$/, "");
  const anonKey = String(
    env.SUPABASE_ANON_KEY
    || env.supabaseAnonKey
    || ""
  );
  return {
    supabaseUrl: url,
    serviceRoleKey: String(env.SUPABASE_SERVICE_ROLE_KEY || env.supabaseServiceRoleKey || ""),
    anonKey,
  };
}

async function supabaseJson(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

function serviceHeaders(serviceRoleKey) {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function passkeyRecentlyUsed(supabaseUrl, serviceRoleKey, userId) {
  const { response, data } = await supabaseJson(
    `${supabaseUrl}/rest/v1/passkey_mfa_credentials?user_id=eq.${encodeURIComponent(userId)}&select=last_used_at`,
    { headers: serviceHeaders(serviceRoleKey) }
  );
  const rows = response.ok && Array.isArray(data) ? data : [];
  const fresh = rows.some((row) => {
    const at = new Date(row.last_used_at || 0).getTime();
    return Number.isFinite(at) && Date.now() - at < 5 * 60 * 1000;
  });
  return { enrolled: rows.length > 0, fresh };
}

async function emailMfaEnabled(supabaseUrl, serviceRoleKey, userId) {
  const { response, data } = await supabaseJson(
    `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=email_mfa_enabled`,
    { headers: { ...serviceHeaders(serviceRoleKey), Accept: "application/json" } }
  );
  const row = response.ok && Array.isArray(data) ? data[0] : null;
  return row?.email_mfa_enabled === true;
}

async function verifyEmailLoginCode(supabaseUrl, serviceRoleKey, userId, emailCode) {
  const code = String(emailCode || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { ok: false, error: "That code is incorrect." };
  const { response, data } = await supabaseJson(
    `${supabaseUrl}/rest/v1/email_mfa_challenges?user_id=eq.${encodeURIComponent(userId)}&purpose=eq.login&select=id,code_hash,expires_at,attempts&order=created_at.desc&limit=1`,
    { headers: serviceHeaders(serviceRoleKey) }
  );
  const challenge = response.ok && Array.isArray(data) ? data[0] : null;
  if (!challenge) return { ok: false, error: "Send a code first, then enter it to confirm deletion." };
  if (new Date(challenge.expires_at).getTime() < Date.now()) {
    return { ok: false, error: "That code expired. Send a new one." };
  }
  if (Number(challenge.attempts || 0) >= 5) {
    return { ok: false, error: "Too many attempts. Send a new code." };
  }
  const incoming = await sha256Hex(`${userId}:${code}:login`);
  if (incoming !== challenge.code_hash) {
    await fetch(`${supabaseUrl}/rest/v1/email_mfa_challenges?id=eq.${encodeURIComponent(challenge.id)}`, {
      method: "PATCH",
      headers: serviceHeaders(serviceRoleKey),
      body: JSON.stringify({ attempts: Number(challenge.attempts || 0) + 1 }),
    });
    return { ok: false, error: "That code is incorrect." };
  }
  await fetch(`${supabaseUrl}/rest/v1/email_mfa_challenges?id=eq.${encodeURIComponent(challenge.id)}`, {
    method: "DELETE",
    headers: serviceHeaders(serviceRoleKey),
  });
  return { ok: true };
}

export async function onRequestPost(context) {
  try {
    const { supabaseUrl, serviceRoleKey, anonKey } = getEnv(context);

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse(
        { error: "Delete-user API is not configured on this host." },
        500
      );
    }

    const authorization = context.request.headers.get("authorization") || "";
    const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
    const accessToken = bearerMatch?.[1] || "";

    if (!accessToken) {
      return jsonResponse({ error: "Authorization header required" }, 401);
    }

    const payload = await context.request.json().catch(() => null);
    const userId = String(payload?.userId || "").trim();
    const email = String(payload?.email || "").trim();
    const password = String(payload?.password || "");
    const totpCode = String(payload?.totpCode || "")
      .trim()
      .replace(/\s/g, "");
    const emailCode = String(payload?.emailCode || "").trim();

    if (!userId) {
      return jsonResponse({ error: "User ID required" }, 400);
    }
    if (!email || !password) {
      return jsonResponse(
        { error: "Email and password are required to confirm deletion" },
        400
      );
    }

    // Re-authenticate with password
    const { response: signInRes, data: signInData } = await supabaseJson(
      `${supabaseUrl}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: {
          apikey: anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      }
    );

    if (!signInRes.ok || !signInData?.access_token) {
      return jsonResponse(
        {
          error:
            "Incorrect password. Account deletion requires your current password.",
        },
        401
      );
    }

    const userAccessToken = signInData.access_token;

    // MFA factors (if any)
    const { response: factorsRes, data: factorsData } = await supabaseJson(
      `${supabaseUrl}/auth/v1/factors`,
      {
        method: "GET",
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${userAccessToken}`,
        },
      }
    );

    const verifiedTotp = factorsRes.ok
      ? ((factorsData?.totp || factorsData?.all || [])
        .filter?.((f) => f?.factor_type === "totp" && f?.status === "verified")
        || (Array.isArray(factorsData) ? factorsData : [])
          .filter((f) => f?.factor_type === "totp" && f?.status === "verified"))
      : [];

    // listFactors shape varies; also check factors array
    let verified = verifiedTotp;
    if (factorsRes.ok && !verified.length && Array.isArray(factorsData?.factors)) {
      verified = factorsData.factors.filter(
        (f) => f?.factor_type === "totp" && f?.status === "verified"
      );
    }
    if (factorsRes.ok && !verified.length && Array.isArray(factorsData?.totp)) {
      verified = factorsData.totp.filter((f) => f?.status === "verified");
    }

    let totpOk = false;
    if (verified.length > 0 && totpCode) {
        const factor = verified[0];
        const { response: challengeRes, data: challengeData } =
          await supabaseJson(`${supabaseUrl}/auth/v1/factors/${factor.id}/challenge`, {
            method: "POST",
            headers: {
              apikey: anonKey,
              Authorization: `Bearer ${userAccessToken}`,
              "Content-Type": "application/json",
            },
            body: "{}",
          });

        if (!challengeRes.ok || !challengeData?.id) {
          return jsonResponse(
            { error: "Unable to initiate MFA verification. Please try again." },
            500
          );
        }

        const { response: verifyRes } = await supabaseJson(
          `${supabaseUrl}/auth/v1/factors/${factor.id}/verify`,
          {
            method: "POST",
            headers: {
              apikey: anonKey,
              Authorization: `Bearer ${userAccessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              challenge_id: challengeData.id,
              code: totpCode,
            }),
          }
        );

        if (!verifyRes.ok) {
          return jsonResponse(
            {
              error:
                "Incorrect authenticator code. Account deletion cancelled.",
            },
            401
          );
        }
        totpOk = true;
      }

      const passkey = await passkeyRecentlyUsed(supabaseUrl, serviceRoleKey, userId);
      const emailOn = await emailMfaEnabled(supabaseUrl, serviceRoleKey, userId);
      let emailOk = false;
      if (emailOn && emailCode) {
        const checked = await verifyEmailLoginCode(supabaseUrl, serviceRoleKey, userId, emailCode);
        if (!checked.ok) {
          return jsonResponse({ error: checked.error, requiresMfa: true }, 401);
        }
        emailOk = true;
      }

      const needsStepUp = verified.length > 0 || passkey.enrolled || emailOn;
      if (needsStepUp && !totpOk && !passkey.fresh && !emailOk) {
        return jsonResponse(
          {
            error: passkey.enrolled
              ? "Confirm this deletion with your passkey, then try again."
              : "Two-factor authentication code required.",
            requiresMfa: true,
            needsPasskey: passkey.enrolled,
            needsEmail: emailOn,
          },
          401
        );
      }

    // Confirm session user matches requested userId
    const { response: userRes, data: userData } = await supabaseJson(
      `${supabaseUrl}/auth/v1/user`,
      {
        method: "GET",
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!userRes.ok || !userData?.id) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }
    if (userData.id !== userId) {
      return jsonResponse(
        { error: "You can only delete your own account" },
        403
      );
    }

    const { response: deleteRes, data: deleteData } = await supabaseJson(
      `${supabaseUrl}/auth/v1/admin/users/${userId}`,
      {
        method: "DELETE",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );

    if (!deleteRes.ok) {
      console.error("admin deleteUser failed", deleteData);
      return jsonResponse(
        {
          error:
            "Unable to delete account. Please try again or contact support.",
        },
        500
      );
    }

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    console.error("delete-user error", err);
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}

export async function onRequest(context) {
  if (context.request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  if (context.request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }
  return onRequestPost(context);
}
