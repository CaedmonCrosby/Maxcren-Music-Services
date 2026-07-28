// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "../_shared/from-email.ts";

interface NewSubmissionPayload {
  request_id: number;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const adminEmail = Deno.env.get("ADMIN_EMAIL") || "admin@maxcren.com";
const copyrightNotificationEmail = Deno.env.get("COPYRIGHT_NOTIFICATION_EMAIL") || "";
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const brandedImageUrl = `${siteUrl}/og-image-rect.png`;
const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

if (!supabaseUrl || !serviceRoleKey) {
  console.error("notify-new-submission: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}

if (!resendApiKey) {
  console.error("notify-new-submission: RESEND_API_KEY is not set — email delivery will be silently skipped. Set the secret and redeploy.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

const CATEGORY_LABELS: Record<string, string> = {
  copyright: "Copyright registration",
  mixing: "Mixing & mastering",
  strategy: "Strategy consultation",
  technical: "Technical support",
  distribution: "Distribution support",
  other: "Other",
};

function escapeHtml(value: unknown) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatCategoryLabel(category?: string | null) {
  const normalizedCategory = String(category || "other").trim() || "other";
  return CATEGORY_LABELS[normalizedCategory]
    || normalizedCategory.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function buildBrandedEmail(contentHtml: string) {
  return `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;">
      <div style="padding:20px 22px;border:1px solid rgba(255,255,255,0.08);border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02));overflow:hidden;">
        <img src="${escapeHtml(brandedImageUrl)}" alt="Maxcren Music Services" style="display:block;width:100%;max-width:596px;height:auto;border-radius:14px;margin:0 auto 18px;" />
        ${contentHtml}
      </div>
    </div>
  `;
}

// Custom email sending function using Resend
async function sendEmail(to: string, subject: string, html: string) {
  if (!resendApiKey) {
    console.error("notify-new-submission: RESEND_API_KEY is not configured — skipping email send.");
    return { success: false, error: "No API key" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject: subject,
        html: html,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error("Resend API error:", error);
      return { success: false, error };
    }

    const result = await response.json();
    return { success: true, data: result };
  } catch (error) {
    console.error("Email send failed:", error);
    return { success: false, error: error.message };
  }
}

function getClientDeliveryErrorMessage(channel: "email" | "portal", deliveryStatus: "queued" | "sent" | "failed", userEmail: string, providerResponse: Record<string, unknown>) {
  if (channel !== "email" || deliveryStatus === "sent") {
    return null;
  }

  if (!userEmail) {
    return "The account does not have an email address available for delivery.";
  }

  const clientResponse = providerResponse.client;
  if (deliveryStatus === "queued") {
    if (!resendApiKey) {
      return "Email delivery is not configured. Set RESEND_API_KEY and redeploy the function.";
    }

    return "The email notification was queued but not delivered.";
  }

  if (clientResponse && typeof clientResponse === "object" && "error" in clientResponse && typeof clientResponse.error === "string") {
    return clientResponse.error;
  }

  return "The email notification failed to send.";
}

Deno.serve(async (request: Request) => {
  try {
    if (request.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: corsHeaders });
    }

    // Allow service-role (internal) OR the owning signed-in user.
    const authHeader = request.headers.get("Authorization") || "";
    const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!bearerToken) {
      return new Response(JSON.stringify({ error: "Unauthorized." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isServiceRole = bearerToken === serviceRoleKey;
    let callerUserId = "";
    if (!isServiceRole) {
      const { data: userData, error: userErr } = await admin.auth.getUser(bearerToken);
      if (userErr || !userData?.user?.id) {
        return new Response(JSON.stringify({ error: "Unauthorized." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      callerUserId = userData.user.id;
    }

    const payload = (await request.json()) as NewSubmissionPayload;
    if (!payload?.request_id) {
      return new Response(JSON.stringify({ error: "Invalid payload" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: requestRow, error: requestError } = await admin
      .from("service_requests")
      .select("id, user_id, title, category, description, attachment_paths, notify_by_email")
      .eq("id", payload.request_id)
      .single();

    if (requestError || !requestRow) {
      return new Response(JSON.stringify({ error: requestError?.message || "Request not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!isServiceRole && String(requestRow.user_id) !== String(callerUserId)) {
      return new Response(JSON.stringify({ error: "Forbidden." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("id, username, full_name, preferred_contact, notify_by_email")
      .eq("id", requestRow.user_id)
      .maybeSingle();

    const { data: user } = await admin.auth.admin.getUserById(requestRow.user_id);
    const userEmail = user?.user?.email || "";

    const attachmentPaths = Array.isArray(requestRow.attachment_paths)
      ? requestRow.attachment_paths.filter(Boolean)
      : [requestRow.attachment_paths].filter(Boolean);

    const preferredContact = profile?.preferred_contact || "email";
    const categoryLabel = formatCategoryLabel(requestRow.category);
    const notifyByEmail = Boolean(
      userEmail &&
      preferredContact !== "portal" &&
      profile?.notify_by_email !== false &&
      requestRow.notify_by_email !== false,
    );
    const dashboardUrl = `${siteUrl}/dashboard#request-feed`;
    const isCopyrightRequest = requestRow.category === "copyright";

    let channel: "email" | "portal" = notifyByEmail ? "email" : "portal";
    let deliveryStatus: "queued" | "sent" | "failed" = "queued";
    const providerResponse: Record<string, unknown> = {};

    if (adminEmail) {
      const adminEmailSubject = `New Service Request: ${requestRow.title}`;
      const adminEmailHtml = buildBrandedEmail(`
          <h2 style="margin:0 0 12px;color:#ffffff;">New Service Request Submitted</h2>
          <div style="background:rgba(255,255,255,0.06);padding:18px 20px;border-radius:12px;margin:16px 0;border:1px solid rgba(255,255,255,0.08);">
            <h3 style="margin:0 0 12px;color:#58d0ff;">Request Details</h3>
            <p style="margin:0 0 8px;"><strong>Request ID:</strong> ${requestRow.id}</p>
            <p style="margin:0 0 8px;"><strong>Title:</strong> ${escapeHtml(requestRow.title)}</p>
            <p style="margin:0 0 8px;"><strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
            <p style="margin:0 0 8px;"><strong>Description:</strong> ${escapeHtml(requestRow.description)}</p>
            <p style="margin:0;"><strong>Attachments:</strong> ${attachmentPaths.length ? `Yes (${attachmentPaths.length})` : "None"}</p>
          </div>
          <div style="background:rgba(255,255,255,0.04);padding:18px 20px;border-radius:12px;margin:16px 0;border:1px solid rgba(255,255,255,0.08);">
            <h3 style="margin:0 0 12px;color:#58d0ff;">Client Information</h3>
            <p style="margin:0 0 8px;"><strong>Name:</strong> ${escapeHtml(profile?.full_name || profile?.username || "Not provided")}</p>
            <p style="margin:0 0 8px;"><strong>Email:</strong> ${escapeHtml(user?.user?.email || "Not available")}</p>
            <p style="margin:0;"><strong>User ID:</strong> ${escapeHtml(requestRow.user_id)}</p>
          </div>
          <div style="text-align:center;margin:24px 0 12px;">
            <a href="${escapeHtml(`${siteUrl}/admin`)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:linear-gradient(90deg,#00ff9d,#58d0ff);color:#000;text-decoration:none;font-weight:700;">View in Admin Panel</a>
          </div>
          <p style="margin:16px 0 0;color:#94a3b8;font-size:12px;">This is an automated notification from Maxcren Music Services.</p>
      `);

      const adminEmailResult = await sendEmail(adminEmail, adminEmailSubject, adminEmailHtml);
      providerResponse.admin = adminEmailResult;
    }

    if (isCopyrightRequest && copyrightNotificationEmail) {
      const copyrightEmailSubject = `New Copyright Application: ${requestRow.title}`;
      const copyrightEmailHtml = buildBrandedEmail(`
          <h2 style="margin:0 0 12px;color:#ffffff;">New Copyright Application Submitted</h2>
          <div style="background:rgba(255,255,255,0.06);padding:18px 20px;border-radius:12px;margin:16px 0;border:1px solid rgba(255,255,255,0.08);">
            <p style="margin:0 0 8px;"><strong>Request ID:</strong> ${requestRow.id}</p>
            <p style="margin:0 0 8px;"><strong>Title:</strong> ${escapeHtml(requestRow.title)}</p>
            <p style="margin:0 0 8px;"><strong>Description:</strong> ${escapeHtml(requestRow.description)}</p>
            <p style="margin:0;"><strong>Attachments:</strong> ${attachmentPaths.length ? `Yes (${attachmentPaths.length})` : "None"}</p>
          </div>
          <div style="background:rgba(255,255,255,0.04);padding:18px 20px;border-radius:12px;margin:16px 0;border:1px solid rgba(255,255,255,0.08);">
            <p style="margin:0 0 8px;"><strong>Name:</strong> ${escapeHtml(profile?.full_name || profile?.username || "Not provided")}</p>
            <p style="margin:0 0 8px;"><strong>Email:</strong> ${escapeHtml(user?.user?.email || "Not available")}</p>
            <p style="margin:0;"><strong>User ID:</strong> ${escapeHtml(requestRow.user_id)}</p>
          </div>
          <div style="text-align:center;margin:24px 0 12px;">
            <a href="${escapeHtml(`${siteUrl}/admin`)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:linear-gradient(90deg,#00ff9d,#58d0ff);color:#000;text-decoration:none;font-weight:700;">View in Admin Panel</a>
          </div>
      `);

      const copyrightEmailResult = await sendEmail(
        copyrightNotificationEmail,
        copyrightEmailSubject,
        copyrightEmailHtml,
      );
      providerResponse.copyright = copyrightEmailResult;
    }

    if (notifyByEmail) {
      if (!resendApiKey || !userEmail) {
        deliveryStatus = "queued";
        providerResponse.client = {
          success: false,
          error: !userEmail ? "No user email available" : "No RESEND_API_KEY configured",
        };
      } else {
        const displayName = profile?.full_name || profile?.username || "Client";
        const clientSubject = `Submission received: ${requestRow.title}`;
        const clientEmailHtml = buildBrandedEmail(`
              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;color:#ffffff;">Your submission has been received.</h1>
              <p style="margin:0 0 16px;line-height:1.6;color:#dbe4ef;">Dear ${escapeHtml(displayName)},</p>
              <p style="margin:0 0 16px;line-height:1.65;color:#dbe4ef;">This is a formal confirmation that your request titled <strong>${escapeHtml(requestRow.title)}</strong> has been recorded in the Maxcren Music Services portal and is awaiting review.</p>
              ${isCopyrightRequest ? `
                <div style="margin:18px 0;padding:16px 18px;border-radius:14px;background:rgba(15,23,42,0.72);border:1px solid rgba(148,163,184,0.24);">
                  <p style="margin:0 0 10px;line-height:1.65;color:#e7edf5;"><strong>Authorization agreement ready</strong></p>
                  <p style="margin:0;line-height:1.65;color:#dbe4ef;">Your authorization agreement PDF has been generated and attached to your request. After signing in, open the attachment from your <a href="${escapeHtml(dashboardUrl)}" style="color:#ffffff;text-decoration:underline;">dashboard</a> to review it directly in your browser, save a local copy, or print it from the integrated preview.</p>
                </div>
              ` : ""}
              <div style="margin:18px 0;padding:16px 18px;border-radius:14px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);">
                <p style="margin:0 0 8px;"><strong>Request ID:</strong> ${requestRow.id}</p>
                <p style="margin:0 0 8px;"><strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
                <p style="margin:0;"><strong>Current status:</strong> Pending approval</p>
              </div>
              <p style="margin:0 0 20px;line-height:1.65;color:#dbe4ef;">You may return to your dashboard at any time to review the request, open attached documents in-browser, and monitor status updates.</p>
              <div style="margin:24px 0 12px;text-align:center;">
                <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:linear-gradient(90deg,#ff2d55,#ff5e7e);color:#ffffff;text-decoration:none;font-weight:700;">Open dashboard</a>
              </div>
              <p style="margin:18px 0 0;line-height:1.6;color:#94a3b8;font-size:13px;">This message was sent automatically from noreply@maxcren.com. Please do not reply to this email.</p>
        `);

        const clientEmailResult = await sendEmail(userEmail, clientSubject, clientEmailHtml);
        deliveryStatus = clientEmailResult.success ? "sent" : "failed";
        providerResponse.client = clientEmailResult;
      }
    }

    const { error: eventError } = await admin.from("notification_events").insert({
      user_id: requestRow.user_id,
      service_request_id: requestRow.id,
      channel,
      delivery_status: deliveryStatus,
      payload: {
        type: "new_submission",
        provider_response: providerResponse,
      },
    });

    if (eventError) {
      console.error("Failed to log notification event:", eventError);
    }

    const clientDeliveryError = getClientDeliveryErrorMessage(channel, deliveryStatus, userEmail, providerResponse);
    const emailRequested = channel === "email";
    const emailDelivered = !emailRequested || deliveryStatus === "sent";

    return new Response(JSON.stringify({
      success: true,
      ok: emailDelivered,
      channel,
      email_requested: emailRequested,
      email_delivered: emailDelivered,
      delivery_status: deliveryStatus,
      error: clientDeliveryError,
    }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in notify-new-submission:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
