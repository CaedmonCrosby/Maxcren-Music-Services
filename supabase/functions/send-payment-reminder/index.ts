// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail } from "../_shared/from-email.ts";

/**
 * send-payment-reminder
 *
 * Sends a payment reminder email to clients whose service requests have been
 * in "pending_payment" status for longer than REMINDER_AFTER_DAYS without
 * receiving a reminder within the last REMINDER_INTERVAL_DAYS.
 *
 * Invoke manually from the admin panel or schedule via a cron job:
 *   supabase functions invoke send-payment-reminder --no-verify-jwt
 *   OR via pg_cron: SELECT net.http_post(url, ...) every day at 09:00 UTC
 */

const REMINDER_AFTER_DAYS = 2;     // Send first reminder after 2 days
const REMINDER_INTERVAL_DAYS = 3;  // Don't re-send more than once every 3 days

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

if (!supabaseUrl || !serviceRoleKey) {
  console.error("send-payment-reminder: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}

if (!resendApiKey) {
  console.error("send-payment-reminder: RESEND_API_KEY is not set — payment reminder emails will not send. Set the secret and redeploy.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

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
    <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:20px;background:#0f172a;color:#e2e8f0;">
      <div style="padding:20px;border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02));border:1px solid rgba(255,255,255,0.08);overflow:hidden;">
        <img src="${escapeHtml(brandedImageUrl)}" alt="Maxcren Music Services" style="display:block;width:100%;max-width:580px;height:auto;border-radius:14px;margin:0 auto 18px;" />
        ${contentHtml}
      </div>
    </div>
  `;
}

async function sendReminderEmail(toEmail: string, requestTitle: string, requestId: number) {
  const dashboardUrl = `${siteUrl}/dashboard#request-feed`;

  const html = buildBrandedEmail(`
    <h2 style="margin:0 0 12px;color:#ffffff;">Friendly reminder: Payment is still required</h2>
    <p style="margin:0 0 14px;color:#dbe4ef;">This is a reminder that your service request is waiting on payment before work can begin.</p>
    <div style="background:rgba(120,53,15,0.6);padding:16px 18px;border-radius:16px;margin:16px 0;border:1px solid rgba(245,158,11,0.35);">
      <h3 style="margin:0 0 10px;color:#fcd34d;">Payment Required</h3>
      <p style="margin:0 0 8px;color:#fde68a;"><strong>Request:</strong> ${escapeHtml(requestTitle)}</p>
      <p style="margin:0;color:#fde68a;">Please complete your payment to get your project started. Your request has been approved and is ready to proceed as soon as payment is received.</p>
    </div>
    <div style="text-align:center;margin:20px 0 8px;">
      <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:linear-gradient(90deg,#d97706,#f59e0b);color:#000;text-decoration:none;font-weight:700;">Complete Payment</a>
    </div>
    <p style="margin:16px 0 0;color:#94a3b8;font-size:13px;">If you have already paid or have questions, please contact us. Log in to your <a href="${escapeHtml(dashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">dashboard</a> to view the request status.</p>
  `);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: `Reminder: Payment required for "${requestTitle}"`,
      html,
    }),
  });

  const responseText = await response.text();
  return { ok: response.ok, body: responseText };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  // Require an authenticated admin caller to prevent any Supabase-authenticated
  // user from triggering bulk reminder emails to all clients.
  const authHeader = request.headers.get("Authorization") || "";
  const callerToken = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!callerToken) {
    return new Response(JSON.stringify({ ok: false, error: "Authorization required." }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const { data: callerData, error: callerError } = await admin.auth.getUser(callerToken);
  if (callerError || !callerData?.user) {
    return new Response(JSON.stringify({ ok: false, error: "Invalid or expired token." }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const { data: roleRow } = await admin
    .from("app_roles")
    .select("role")
    .eq("user_id", callerData.user.id)
    .maybeSingle();
  if (roleRow?.role !== "admin") {
    return new Response(JSON.stringify({ ok: false, error: "Admin access required." }), {
      status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!resendApiKey) {
    return new Response(
      JSON.stringify({ ok: false, error: "RESEND_API_KEY is not configured." }),
      { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    // Find all service requests still in pending_payment status
    const { data: pendingRequests, error: requestsError } = await admin
      .from("service_requests")
      .select("id, user_id, title, category, created_at")
      .eq("status", "pending_payment");

    if (requestsError) {
      return new Response(
        JSON.stringify({ ok: false, error: `Failed to fetch pending requests: ${requestsError.message}` }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!pendingRequests?.length) {
      return new Response(
        JSON.stringify({ ok: true, message: "No pending payment requests found.", reminders_sent: 0 }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const now = Date.now();
    const reminderAfterMs = REMINDER_AFTER_DAYS * 24 * 60 * 60 * 1000;
    const reminderIntervalMs = REMINDER_INTERVAL_DAYS * 24 * 60 * 60 * 1000;

    const results: Array<{ request_id: number; skipped?: string; ok?: boolean; error?: string }> = [];

    for (const req of pendingRequests) {
      // Only remind on requests that have been waiting at least REMINDER_AFTER_DAYS
      const createdAt = new Date(req.created_at).getTime();
      if (now - createdAt < reminderAfterMs) {
        results.push({ request_id: req.id, skipped: "too_recent" });
        continue;
      }

      // Check if a reminder was already sent within the interval window
      const intervalStart = new Date(now - reminderIntervalMs).toISOString();
      const { data: recentEvents } = await admin
        .from("notification_events")
        .select("id")
        .eq("service_request_id", req.id)
        .gte("sent_at", intervalStart)
        .limit(1);

      if (recentEvents?.length) {
        results.push({ request_id: req.id, skipped: "recently_notified" });
        continue;
      }

      // Look up the client's email
      const { data: userRecord } = await admin.auth.admin.getUserById(req.user_id);
      const userEmail = userRecord?.user?.email;

      if (!userEmail) {
        results.push({ request_id: req.id, skipped: "no_email" });
        continue;
      }

      // Check if the client prefers portal-only contact
      const { data: profile } = await admin
        .from("profiles")
        .select("preferred_contact, notify_by_email")
        .eq("id", req.user_id)
        .maybeSingle();

      if (profile?.preferred_contact === "portal" || profile?.notify_by_email === false) {
        results.push({ request_id: req.id, skipped: "portal_only_preference" });
        continue;
      }

      // Send the reminder email
      const emailResult = await sendReminderEmail(userEmail, req.title, req.id);

      // Record in notification_events regardless of send success
      await admin.from("notification_events").insert({
        user_id: req.user_id,
        service_request_id: req.id,
        channel: "email",
        delivery_status: emailResult.ok ? "sent" : "failed",
        payload: {
          type: "payment_reminder",
          status: "pending_payment",
          provider_response: emailResult.body,
        },
      });

      results.push({ request_id: req.id, ok: emailResult.ok, error: emailResult.ok ? undefined : emailResult.body });
    }

    const sent = results.filter((r) => r.ok === true).length;
    const skipped = results.filter((r) => r.skipped).length;
    const failed = results.filter((r) => r.ok === false).length;

    return new Response(
      JSON.stringify({
        ok: true,
        reminders_sent: sent,
        skipped,
        failed,
        details: results,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Unexpected error in send-payment-reminder:", error);
    return new Response(
      JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Unexpected error" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
