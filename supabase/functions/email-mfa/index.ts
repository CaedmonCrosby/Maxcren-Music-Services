// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail } from "./from-email.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));

function corsHeadersFor(request) {
  const origin = String(request.headers.get("origin") || "");
  const allow = origin === "https://www.maxcren.com" ? origin : "https://maxcren.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

const admin = createClient(supabaseUrl, serviceRoleKey);

function json(body, status = 200, request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(request), "Content-Type": "application/json" },
  });
}

function jwtParts(token) {
  try {
    const part = String(token || "").split(".")[1] || "";
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64));
    return {
      sub: String(payload.sub || ""),
      sessionId: String(payload.session_id || payload.sessionId || payload.sub || ""),
      exp: Number(payload.exp || 0),
    };
  } catch {
    return { sub: "", sessionId: "", exp: 0 };
  }
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomCode() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] * 65536 + bytes[1] * 256 + bytes[2]) % 900000);
}

async function sendCodeEmail(to, code) {
  const copyUrl = `https://maxcren.com/copy-2fa?c=${encodeURIComponent(code)}`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:16px;">
    <h1 style="margin:0 0 12px;color:#fff;font-size:22px;">Your Maxcren sign-in code</h1>
    <p style="margin:0 0 16px;line-height:1.6;">Your verification code is ${code}. It expires in 10 minutes.</p>
    <p style="margin:0 0 8px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#94a3b8;">Verification code</p>
    <p style="margin:0 0 18px;font-size:32px;letter-spacing:0.18em;font-weight:700;color:#fff;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">${code}</p>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td style="border-radius:8px;background:#38bdf8;">
          <a href="${copyUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;color:#0f172a;font-weight:700;text-decoration:none;font-size:15px;">Copy code</a>
        </td>
      </tr>
    </table>
  </div>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [to],
      subject: `${code} is your Maxcren verification code`,
      text: `${code} is your Maxcren verification code.\n\nIt expires in 10 minutes.\n\n@maxcren.com #${code}\n`,
      html,
    }),
  });
  if (!response.ok) {
    throw new Error((await response.text()) || "Unable to send the verification email.");
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(request) });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, request);
  if (!supabaseUrl || !serviceRoleKey || !resendApiKey) {
    return json({ error: "Email verification is not configured." }, 200, request);
  }

  const jwt = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!jwt) return json({ error: "Sign in first." }, 401, request);
  const claims = jwtParts(jwt);
  if (!claims.sub) return json({ error: "Invalid session." }, 401, request);

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user?.id) return json({ error: "Invalid or expired session." }, 401, request);
  const user = userData.user;
  const email = String(user.email || "").toLowerCase();
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "status").toLowerCase();
  const purpose = String(body.purpose || "login").toLowerCase();
  const safePurpose = ["login", "enable", "disable"].includes(purpose) ? purpose : "login";

  if (action === "status") {
    const { data: profile } = await admin.from("profiles").select("email_mfa_enabled").eq("id", user.id).maybeSingle();
    const { data: approval } = await admin
      .from("email_mfa_approvals")
      .select("expires_at")
      .eq("user_id", user.id)
      .eq("session_id", claims.sessionId)
      .maybeSingle();
    return json({
      ok: true,
      enabled: Boolean(profile?.email_mfa_enabled),
      approved: Boolean(approval?.expires_at && new Date(approval.expires_at).getTime() > Date.now()),
    }, 200, request);
  }

  if (action === "send") {
    const { data: profile } = await admin
      .from("profiles")
      .select("email_mfa_enabled, email_mfa_last_sent_at")
      .eq("id", user.id)
      .maybeSingle();

    if (safePurpose === "login" && !profile?.email_mfa_enabled) {
      return json({ ok: false, sent: false, error: "Email 2FA is not enabled on this account." }, 200, request);
    }

    const { data: claimed, error: claimErr } = await admin.rpc("claim_email_mfa_send", {
      p_user_id: user.id,
      p_cooldown_seconds: 90,
    });
    if (claimErr) {
      return json({ error: claimErr.message || "Could not start email verification." }, 200, request);
    }
    if (!claimed) {
      return json({
        ok: true,
        sent: false,
        cooldown: true,
      }, 200, request);
    }

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: hourlyCount } = await admin
      .from("email_mfa_sends")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", hourAgo);
    if (Number(hourlyCount || 0) >= 4) {
      return json({
        ok: false,
        sent: false,
        error: "Too many verification emails in the last hour. Try again later.",
      }, 200, request);
    }

    const code = randomCode();
    const codeHash = await sha256Hex(`${user.id}:${code}:${safePurpose}`);
    await admin.from("email_mfa_challenges").delete().eq("user_id", user.id).eq("purpose", safePurpose);
    const { error: insertErr } = await admin.from("email_mfa_challenges").insert({
      user_id: user.id,
      code_hash: codeHash,
      purpose: safePurpose,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      attempts: 0,
    });
    if (insertErr) return json({ error: insertErr.message || "Could not start email verification." }, 200, request);
    if (!email) return json({ error: "This account has no email address." }, 200, request);
    try {
      await sendCodeEmail(email, code);
    } catch (sendErr) {
      return json({ error: sendErr?.message || "Unable to send the verification email." }, 200, request);
    }
    await admin.from("profiles").update({ email_mfa_last_sent_at: new Date().toISOString() }).eq("id", user.id);
    await admin.from("email_mfa_sends").insert({ user_id: user.id, purpose: safePurpose });
    return json({ ok: true, sent: true }, 200, request);
  }

  if (action === "verify") {
    const code = String(body.code || "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return json({ error: "Enter the 6-digit code from your email." }, 200, request);
    const { data: challenge } = await admin
      .from("email_mfa_challenges")
      .select("id, code_hash, expires_at, attempts")
      .eq("user_id", user.id)
      .eq("purpose", safePurpose)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!challenge) return json({ error: "No verification code is pending. Send a new one." }, 200, request);
    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      return json({ error: "That code expired. Send a new one." }, 200, request);
    }
    if (Number(challenge.attempts || 0) >= 5) {
      return json({ error: "Too many attempts. Send a new code." }, 200, request);
    }
    const incoming = await sha256Hex(`${user.id}:${code}:${safePurpose}`);
    if (incoming !== challenge.code_hash) {
      await admin.from("email_mfa_challenges").update({ attempts: Number(challenge.attempts || 0) + 1 }).eq("id", challenge.id);
      return json({ error: "That code is incorrect." }, 200, request);
    }
    await admin.from("email_mfa_challenges").delete().eq("id", challenge.id);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    await admin.from("email_mfa_approvals").upsert({
      user_id: user.id,
      session_id: claims.sessionId,
      expires_at: expiresAt,
    });
    if (safePurpose === "enable") {
      await admin.from("profiles").update({ email_mfa_enabled: true }).eq("id", user.id);
    }
    if (safePurpose === "disable") {
      await admin.from("profiles").update({ email_mfa_enabled: false }).eq("id", user.id);
      await admin.from("email_mfa_approvals").delete().eq("user_id", user.id);
    }
    return json({ ok: true, verified: true, enabled: safePurpose === "enable" }, 200, request);
  }

  return json({ error: "Unknown action." }, 200, request);
});
