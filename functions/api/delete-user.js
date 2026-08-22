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

    if (factorsRes.ok) {
      const verifiedTotp = (factorsData?.totp || factorsData?.all || [])
        .filter?.((f) => f?.factor_type === "totp" && f?.status === "verified")
        || (Array.isArray(factorsData) ? factorsData : [])
          .filter((f) => f?.factor_type === "totp" && f?.status === "verified");

      // listFactors shape varies; also check factors array
      let verified = verifiedTotp;
      if (!verified.length && Array.isArray(factorsData?.factors)) {
        verified = factorsData.factors.filter(
          (f) => f?.factor_type === "totp" && f?.status === "verified"
        );
      }
      if (!verified.length && Array.isArray(factorsData?.totp)) {
        verified = factorsData.totp.filter((f) => f?.status === "verified");
      }

      if (verified.length > 0) {
        if (!totpCode) {
          return jsonResponse(
            {
              error: "Two-factor authentication code required.",
              requiresMfa: true,
            },
            400
          );
        }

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
      }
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
