// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "./from-email.ts";
import { clientIp, enforceRateLimit } from "./rate-limit.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const brandedImageUrl = `${siteUrl}/og-image-rect.png`;
const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

// ---------------------------------------------------------------------------
// IP-based rate limiting: 5 password-reset requests per IP per 60 s.
// Uses Deno KV for cross-instance consistency; falls back to per-instance Map.
// ---------------------------------------------------------------------------
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;

let _kv: Deno.Kv | null = null;
try {
  _kv = await Deno.openKv();
} catch {
  // Deno KV unavailable — fall back to per-instance in-memory limiting.
}

const _ipHits = new Map<string, { count: number; resetAt: number }>();

async function checkRateLimit(ip: string): Promise<boolean> {
  if (_kv) {
    const key = ["rl_pwr", ip];
    for (let i = 0; i < 5; i++) {
      const entry = await _kv.get<{ count: number; resetAt: number }>(key);
      const now = Date.now();
      let next: { count: number; resetAt: number };
      if (!entry.value || now >= entry.value.resetAt) {
        next = { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
      } else {
        if (entry.value.count >= RATE_LIMIT_MAX) return false;
        next = { count: entry.value.count + 1, resetAt: entry.value.resetAt };
      }
      const result = await _kv.atomic().check(entry).set(key, next).commit();
      if (result.ok) return true;
      // Atomic check failed — another request raced; retry.
    }
    return true; // Allow after exhausted retries rather than blocking a valid user.
  }
  // Fallback: in-memory (per-worker, not globally consistent).
  const now = Date.now();
  const entry = _ipHits.get(ip);
  if (!entry || now >= entry.resetAt) {
    _ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) return false;
  entry.count++;
  return true;
}

const allowedOrigins = new Set([
  siteUrl,
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function resolveRedirectUrl(value: unknown) {
  const fallback = `${siteUrl}/auth`;
  const rawValue = String(value || "").trim();
  if (!rawValue) {
    return fallback;
  }

  try {
    const parsed = new URL(rawValue);
    if (!allowedOrigins.has(parsed.origin)) {
      return fallback;
    }

    return `${parsed.origin}${parsed.pathname}${parsed.search}${parsed.hash}`.replace(/\.html(?=($|[?#]))/i, "");
  } catch {
    return fallback;
  }
}

function escapeHtml(value: unknown) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildBrandedEmail(contentHtml: string) {
  return `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;">
      <div style="padding:24px;border:1px solid rgba(255,255,255,0.08);border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02));overflow:hidden;">
        <img src="${escapeHtml(brandedImageUrl)}" alt="Maxcren Music Services" style="display:block;width:100%;max-width:592px;height:auto;border-radius:14px;margin:0 auto 18px;" />
        ${contentHtml}
      </div>
    </div>
  `;
}

function isMissingUserError(error: unknown) {
  const message = String((error as Error)?.message || "").toLowerCase();
  return message.includes("user not found") || message.includes("email not found") || message.includes("no user");
}

async function sendEmail(to: string, subject: string, html: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [to],
      subject,
      html,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Unable to send password reset email.");
  }

  return response.json().catch(() => null);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const sourceIp = clientIp(request);
  if (!await checkRateLimit(sourceIp)) {
    return jsonResponse({ error: "Too many requests. Please wait a moment and try again." }, 429);
  }

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Password reset delivery is not configured. Missing Supabase service credentials." }, 500);
  }

  if (!resendApiKey) {
    return jsonResponse({ error: "Password reset email delivery is not configured. Missing RESEND_API_KEY." }, 500);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase();
    const redirectTo = resolveRedirectUrl(body?.redirectTo);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: "A valid email address is required." }, 400);
    }

    const emailLimit = await enforceRateLimit(admin, "password-reset-email", email, 5, 3600);
    const ipHourLimit = await enforceRateLimit(admin, "password-reset-ip", sourceIp, 10, 3600);
    if (!emailLimit.allowed || !ipHourLimit.allowed) {
      return jsonResponse({ error: "Too many requests. Please wait a moment and try again." }, 429);
    }

    const purpose = String(body?.purpose || "recovery").trim().toLowerCase();
    const password = String(body?.password || "");
    const username = String(body?.username || "").trim();

    // Signup / resend must never call generateLink({ type: "signup" }) or auth.signUp().
    // Those paths still use Auth custom SMTP, which is 535-broken.
    if (purpose === "signup" || purpose === "resend" || purpose === "confirm") {
      const resendOnly = purpose !== "signup" || !password;
      let user = null;

      if (!resendOnly) {
        if (password.length < 8) {
          return jsonResponse({ error: "A password of at least 8 characters is required to create the account." }, 200);
        }
        if (password.length > 72) {
          return jsonResponse({ error: "Password cannot be longer than 72 characters." }, 200);
        }
        if (!username) {
          return jsonResponse({ error: "A name is required to create the account." }, 200);
        }

        const created = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: false,
          user_metadata: { username, full_name: username, name: username },
        });

        if (created.error) {
          const already = /already|registered|exists/i.test(String(created.error.message || ""));
          if (already) {
            return jsonResponse({ error: "An account with this email already exists. Try logging in, or use Forgot password." }, 200);
          }
          return jsonResponse({ error: created.error.message || "Unable to create the account." }, 500);
        }

        user = created.data?.user || null;
        const referralCode = String(body?.referralCode || body?.referral_code || "").trim();
        if (user?.id && referralCode) {
          const { data: referralData, error: referralError } = await admin.rpc("process_referral_signup", {
            referred_user_id: user.id,
            referral_code: referralCode,
          });
          if (referralError) {
            console.warn("send-password-reset-email: referral signup failed", referralError.message);
          }
          user = { ...user, referralApplied: !referralError && referralData?.ok === true };
        }
      }

      const magicAttempt = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: { redirectTo },
      });

      if (magicAttempt.error) {
        const mailerFailed = /535|smtp|confirmation email|error sending|mailer/i.test(
          String(magicAttempt.error.message || "")
        );
        if (user?.id && mailerFailed) {
          await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
          await sendEmail(
            email,
            "Your Maxcren Music Services account is ready",
            buildBrandedEmail(`
              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#ffffff;">Your account is ready</h1>
              <p style="margin:0 0 16px;line-height:1.65;color:#dbe4ef;">We created an account for <strong>${escapeHtml(email)}</strong>.</p>
              <p style="margin:0 0 18px;line-height:1.65;color:#dbe4ef;">You can sign in now with the password you chose.</p>
              <div style="margin:24px 0 12px;text-align:center;">
                <a href="${escapeHtml(`${siteUrl}/auth`)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:linear-gradient(90deg,#ff2d55,#ff5e7e);color:#ffffff;text-decoration:none;font-weight:700;">Sign in</a>
              </div>
            `),
          );
          return jsonResponse({ ok: true, user, autoConfirmed: true });
        }
        if (isMissingUserError(magicAttempt.error)) {
          return jsonResponse({ ok: true });
        }
        return jsonResponse({ error: magicAttempt.error.message || "Unable to send the confirmation email." }, 500);
      }

      const actionLink = magicAttempt.data?.properties?.action_link;
      if (!actionLink) {
        if (user?.id) {
          await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
          await sendEmail(
            email,
            "Your Maxcren Music Services account is ready",
            buildBrandedEmail(`
              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#ffffff;">Your account is ready</h1>
              <p style="margin:0 0 16px;line-height:1.65;color:#dbe4ef;">We created an account for <strong>${escapeHtml(email)}</strong>. Sign in with the password you chose.</p>
              <div style="margin:24px 0 12px;text-align:center;">
                <a href="${escapeHtml(`${siteUrl}/auth`)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:linear-gradient(90deg,#ff2d55,#ff5e7e);color:#ffffff;text-decoration:none;font-weight:700;">Sign in</a>
              </div>
            `),
          );
          return jsonResponse({ ok: true, user, autoConfirmed: true });
        }
        return jsonResponse({ error: "Unable to send the confirmation email." }, 500);
      }

      await sendEmail(
        email,
        "Confirm your Maxcren Music Services account",
        buildBrandedEmail(`
            <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#ffffff;">Confirm your account</h1>
            <p style="margin:0 0 16px;line-height:1.65;color:#dbe4ef;">Use the button below to confirm <strong>${escapeHtml(email)}</strong> and finish creating your account.</p>
            <div style="margin:24px 0 12px;text-align:center;">
              <a href="${escapeHtml(actionLink)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:linear-gradient(90deg,#ff2d55,#ff5e7e);color:#ffffff;text-decoration:none;font-weight:700;">Confirm account</a>
            </div>
            <p style="margin:18px 0 0;line-height:1.6;color:#94a3b8;font-size:13px;">If the button does not open correctly, copy and paste this link into your browser:</p>
            <p style="margin:8px 0 0;line-height:1.6;color:#dbe4ef;font-size:13px;word-break:break-all;">${escapeHtml(actionLink)}</p>
        `),
      );

      return jsonResponse({ ok: true, user: user || magicAttempt.data?.user || null });
    }

    let data = null;
    let error = null;
    const recoveryAttempt = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: {
        redirectTo,
      },
    });
    data = recoveryAttempt.data;
    error = recoveryAttempt.error;

    if (error && /535|smtp|mailer|confirmation email|error sending/i.test(String(error.message || ""))) {
      const magicAttempt = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: { redirectTo },
      });
      data = magicAttempt.data;
      error = magicAttempt.error;
    }

    if (error) {
      if (isMissingUserError(error)) {
        return jsonResponse({ ok: true });
      }

      return jsonResponse({ error: error.message || "Unable to generate password reset link." }, 200);
    }

    const actionLink = data?.properties?.action_link;
    if (!actionLink) {
      return jsonResponse({ error: "Unable to generate password reset link." }, 200);
    }

    await sendEmail(
      email,
      "Reset your Maxcren Music Services password",
      buildBrandedEmail(`
            <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#ffffff;">Reset your password</h1>
            <p style="margin:0 0 16px;line-height:1.65;color:#dbe4ef;">We received a request to reset the password for <strong>${escapeHtml(email)}</strong>.</p>
            <p style="margin:0 0 18px;line-height:1.65;color:#dbe4ef;">Use the button below to open the secure reset page. If you did not request this change, you can ignore this email.</p>
            <div style="margin:24px 0 12px;text-align:center;">
              <a href="${escapeHtml(actionLink)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:linear-gradient(90deg,#ff2d55,#ff5e7e);color:#ffffff;text-decoration:none;font-weight:700;">Reset password</a>
            </div>
            <p style="margin:18px 0 0;line-height:1.6;color:#94a3b8;font-size:13px;">If the button does not open correctly, copy and paste this link into your browser:</p>
            <p style="margin:8px 0 0;line-height:1.6;color:#dbe4ef;font-size:13px;word-break:break-all;">${escapeHtml(actionLink)}</p>
      `),
    );

    return jsonResponse({ ok: true });
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "Unexpected error." }, 500);
  }
});
