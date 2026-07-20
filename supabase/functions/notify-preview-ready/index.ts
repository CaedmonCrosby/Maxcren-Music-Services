// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail } from "../_shared/from-email.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = (Deno.env.get("SITE_URL") || "https://maxcren.com").replace(/\/$/, "");
const brandedImageUrl = `${siteUrl}/og-image-rect.png`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

function escapeHtml(value: unknown) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function assertAdmin(callerToken: string) {
  const { data: callerData, error: callerError } = await admin.auth.getUser(callerToken);
  if (callerError || !callerData?.user) {
    return { ok: false as const, status: 401, error: "Invalid or expired token." };
  }

  const userId = callerData.user.id;

  // Primary: app_roles (same pattern as notify-service-update)
  const { data: roleRow } = await admin
    .from("app_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (String(roleRow?.role || "").toLowerCase() === "admin") {
    return { ok: true as const, userId };
  }

  // Fallback: profiles.role
  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (String(profile?.role || "").toLowerCase() === "admin") {
    return { ok: true as const, userId };
  }

  // Fallback: is_admin() as the calling user
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (anonKey) {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${callerToken}` } },
    });
    const { data: asUserAdmin } = await userClient.rpc("is_admin");
    if (asUserAdmin === true) {
      return { ok: true as const, userId };
    }
  }

  return { ok: false as const, status: 403, error: "Admin access required." };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ ok: false, error: "Missing Supabase secrets." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(JSON.stringify({ ok: false, error: "Unauthorized." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminCheck = await assertAdmin(token);
    if (!adminCheck.ok) {
      return new Response(JSON.stringify({ ok: false, error: adminCheck.error }), {
        status: adminCheck.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await request.json().catch(() => ({}));
    const submissionId = String(body.preview_submission_id || body.id || "").trim();
    if (!submissionId) {
      return new Response(JSON.stringify({ ok: false, error: "preview_submission_id required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: row, error: rowError } = await admin
      .from("preview_submissions")
      .select("id, email, name, access_token, preview_path, status")
      .eq("id", submissionId)
      .maybeSingle();

    if (rowError || !row) {
      return new Response(JSON.stringify({ ok: false, error: rowError?.message || "Submission not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!row.preview_path || row.status !== "delivered") {
      return new Response(JSON.stringify({ ok: false, error: "Preview is not marked delivered yet." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const email = String(row.email || "").trim().toLowerCase();
    if (!email.includes("@")) {
      return new Response(JSON.stringify({ ok: false, error: "Submission has no valid email." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!resendApiKey) {
      return new Response(JSON.stringify({ ok: false, error: "RESEND_API_KEY not configured." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const firstName = String(row.name || "").trim().split(/\s+/).filter(Boolean)[0] || "";
    const previewLink = `${siteUrl}/free-preview?t=${encodeURIComponent(row.access_token)}`;
    const masterLink = `${previewLink}&plan=master&checkout=1`;
    const greeting = firstName
      ? `${escapeHtml(firstName)}, your preview is ready`
      : "Your preview is ready";
    const subject = firstName
      ? `${firstName}, your Maxcren preview is ready`
      : "Your Maxcren master preview is ready";

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:540px;margin:0 auto;padding:28px;background:#0f172a;color:#e2e8f0;border-radius:14px;">
        <img src="${escapeHtml(brandedImageUrl)}" alt="Maxcren" style="width:100%;border-radius:10px;margin-bottom:20px;">
        <h1 style="margin:0 0 10px;font-size:1.25rem;color:#fff;">${greeting}</h1>
        <p style="color:#94a3b8;line-height:1.6;margin-bottom:16px;">
          Thirty seconds of proof — human ears, not a generic chain. Sign in with this email to listen, then unlock the full master if it hits.
        </p>
        <p style="margin:0 0 12px;">
          <a href="${escapeHtml(previewLink)}" style="display:inline-block;padding:12px 20px;background:#ff2d55;color:#fff;text-decoration:none;border-radius:999px;font-weight:700;">
            Listen to your preview
          </a>
        </p>
        <p style="margin:0 0 16px;">
          <a href="${escapeHtml(masterLink)}" style="display:inline-block;padding:12px 20px;background:transparent;color:#fff;text-decoration:none;border-radius:999px;font-weight:700;border:1px solid rgba(255,255,255,0.25);">
            Unlock full master — $49
          </a>
        </p>
        <p style="color:#94a3b8;line-height:1.6;margin-bottom:12px;font-size:0.92rem;">
          Checkout only if you uploaded your <strong style="color:#fff;">entire song</strong> for the free preview (not a short clip). Unlock starts Master Only ($49) for that full track.
        </p>
        <p style="font-size:0.82rem;color:#64748b;">Questions? Contact hello@maxcren.com — real people on the other end.</p>
      </div>
    `;

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject,
        html,
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text().catch(() => "");
      return new Response(JSON.stringify({ ok: false, error: `Email failed: ${errText || emailRes.status}` }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true, email }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message || "Unexpected error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
