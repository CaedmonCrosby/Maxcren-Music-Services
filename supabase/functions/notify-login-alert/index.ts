// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail } from "../_shared/from-email.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = (Deno.env.get("SITE_URL") || "https://maxcren.com").replace(/\/$/, "");

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

function escapeHtml(v: unknown) {
  return String(v || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const ip =
      request.headers.get("cf-connecting-ip") ||
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 200);

    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!token) {
      return new Response(JSON.stringify({ ok: false, error: "No auth token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = user.id;
    const userEmail = user.email;

    // Check if this IP has been seen before for this user
    const { data: existingEvents } = await admin
      .from("login_events")
      .select("id")
      .eq("user_id", userId)
      .eq("ip_address", ip)
      .limit(1);

    const isNewIp = !existingEvents || existingEvents.length === 0;

    // Store this login event
    await admin.from("login_events").insert({ user_id: userId, ip_address: ip, user_agent: userAgent });

    // Send alert email only for new IPs when the user allows email notifications
    let allowEmail = true;
    if (isNewIp && userId) {
      const { data: profile } = await admin
        .from("profiles")
        .select("notify_by_email, preferred_contact")
        .eq("id", userId)
        .maybeSingle();
      if (profile?.notify_by_email === false || profile?.preferred_contact === "portal") {
        allowEmail = false;
      }
    }

    if (isNewIp && allowEmail && userEmail && resendApiKey) {
      const now = new Date().toLocaleString("en-US", {
        timeZone: "America/New_York",
        dateStyle: "full",
        timeStyle: "short",
      });

      const emailHtml = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:28px;background:#0f172a;color:#e2e8f0;border-radius:14px;">
          <img src="${siteUrl}/og-image-rect.png" alt="Maxcren Music Services" style="display:block;width:100%;max-width:560px;height:auto;border-radius:10px;margin:0 auto 20px;" />
          <h2 style="margin:0 0 16px;color:#f97316;font-size:1.25rem;">New Sign-In Detected</h2>
          <p style="margin:0 0 14px;line-height:1.55;">Your <strong>Maxcren Music Services</strong> account was signed in from an IP address we haven't seen before.</p>
          <div style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:16px 18px;margin:0 0 18px;">
            <p style="margin:0 0 8px;font-size:0.9rem;"><strong>IP Address:</strong> ${escapeHtml(ip)}</p>
            <p style="margin:0 0 8px;font-size:0.9rem;"><strong>Time:</strong> ${escapeHtml(now)}</p>
            <p style="margin:0;font-size:0.9rem;"><strong>Browser:</strong> ${escapeHtml(userAgent.slice(0, 100))}</p>
          </div>
          <p style="margin:0 0 10px;font-size:0.88rem;color:#94a3b8;line-height:1.55;">If this was you, no action is needed.</p>
          <p style="margin:0;font-size:0.88rem;color:#94a3b8;line-height:1.55;">If you don't recognise this sign-in, please <a href="${siteUrl}/account-settings#security" style="color:#60a5fa;text-decoration:underline;">change your password</a> immediately.</p>
        </div>
      `;

      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: userEmail,
          subject: "New sign-in to your Maxcren account",
          html: emailHtml,
        }),
      });
    }

    return new Response(JSON.stringify({ ok: true, newIp: isNewIp }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
