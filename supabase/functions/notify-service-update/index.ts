// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "./from-email.ts";

interface NotifyPayload {
  request_id: number;
  status?: "pending_payment" | "active" | "pending_approval" | "completed" | "cancelled"
    | "rejected" | "correction_in_progress" | "resubmitted" | "uncorrectable";
  progress_update?: string;
  type?: "status_update" | "progress_update";
  /** When true, send email even for progress notes (admin-opt-in only). */
  force_email?: boolean;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const notifyWebhookUrl = Deno.env.get("NOTIFY_WEBHOOK_URL") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const brandedImageUrl = `${siteUrl}/og-image-rect.png`;
const WEBHOOK_TIMEOUT_MS = 10_000;

const STATUS_LABELS: Record<string, string> = {
  pending_payment:       "Pending payment",
  pending_approval:      "Pending approval",
  active:                "Active",
  completed:             "Completed",
  cancelled:             "Cancelled",
  rejected:              "Rejected — pending correction",
  correction_in_progress: "Correction in progress",
  resubmitted:           "Resubmitted",
  uncorrectable:         "Uncorrectable — pending refund",
};

const CATEGORY_LABELS: Record<string, string> = {
  copyright: "Copyright registration",
  mixing: "Mixing & mastering",
  strategy: "Strategy consultation",
  technical: "Technical support",
  distribution: "Distribution support",
  other: "Other",
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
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

function formatStatusLabel(status?: string | null) {
  const normalizedStatus = String(status || "").trim();
  if (!normalizedStatus) {
    return "";
  }

  return STATUS_LABELS[normalizedStatus]
    || normalizedStatus.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatCategoryLabel(category?: string | null) {
  const normalizedCategory = String(category || "other").trim() || "other";
  return CATEGORY_LABELS[normalizedCategory]
    || normalizedCategory.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

/**
 * Build dashboard links with query BEFORE hash (never `...#section?query` — browsers
 * treat everything after # as the fragment, so ?review=1 never reaches JS).
 */
function getDashboardUrl(options: { section?: string; query?: Record<string, string>; requestId?: string | number } = {}) {
  const base = `${siteUrl}/dashboard`;
  const params = new URLSearchParams();
  if (options.query) {
    Object.entries(options.query).forEach(([key, value]) => {
      if (value != null && String(value).trim() !== "") {
        params.set(key, String(value));
      }
    });
  }
  if (options.requestId != null && String(options.requestId).trim() !== "") {
    params.set("request", String(options.requestId));
  }
  const query = params.toString();
  const section = String(options.section || "request-feed").replace(/^#/, "");
  return `${base}${query ? `?${query}` : ""}#${section}`;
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

function buildRejectionContent(reason: string, dashboardUrl: string) {
  const fixUrl = getDashboardUrl({ section: "copyright-action-needed", query: { correction: "1" } });
  return `
    <div style="background:rgba(127,29,29,0.6);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(239,68,68,0.3);">
      <h3 style="margin:0 0 10px;color:#fca5a5;">Action needed: Copyright filing was rejected</h3>
      <p style="margin:0 0 10px;color:#fecaca;">The U.S. Copyright Office did not accept this application. That is often fixable — you do <strong style="color:#fff;">not</strong> need to start a brand-new paid order for a standard correction.</p>
      <p style="margin:0 0 6px;color:#fca5a5;font-size:0.85rem;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">Why it was rejected</p>
      <p style="margin:0 0 16px;color:#fff;background:rgba(0,0,0,0.3);padding:12px 14px;border-radius:10px;font-style:italic;line-height:1.5;">&ldquo;${escapeHtml(reason || "See your dashboard for details from the Copyright Office.")}&rdquo;</p>
      <p style="margin:0 0 8px;color:#fecaca;font-weight:700;">How to fix it (about 5 minutes)</p>
      <ol style="margin:0 0 16px;padding-left:1.25rem;color:#fecaca;line-height:1.55;">
        <li style="margin-bottom:6px;">Open your dashboard with the button below — you land on <strong style="color:#fff;">Action needed</strong> at the top (not buried in Active Work).</li>
        <li style="margin-bottom:6px;">Upload any corrected files and write a short note about what you fixed.</li>
        <li style="margin-bottom:6px;">Tap <strong style="color:#fff;">Submit corrections</strong>. We review, refile, and update the request.</li>
      </ol>
      <a href="${escapeHtml(fixUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#ffffff;color:#7f1d1d;text-decoration:none;font-weight:800;font-size:0.95rem;">Fix this on your dashboard →</a>
      <p style="margin:14px 0 0;color:#fca5a5;font-size:0.9rem;line-height:1.45;">Prefer email? Reply to this message or write <a href="mailto:support@maxcren.com" style="color:#fff;text-decoration:underline;">support@maxcren.com</a> with the request number and your corrections. We usually reply within 1–2 business days.</p>
    </div>
  `;
}

function buildUncorrectableContent(dashboardUrl: string) {
  return `
    <div style="background:rgba(127,29,29,0.6);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(239,68,68,0.3);">
      <h3 style="margin:0 0 10px;color:#fca5a5;">Copyright Filing — Unable to Complete</h3>
      <p style="margin:0 0 8px;color:#fecaca;">After review, your copyright registration filing cannot be corrected or completed under the original submission. This may be due to eligibility issues, conflicting ownership details, or other matters that require decisions beyond the scope of our filing service.</p>
      <p style="margin:0 0 8px;color:#fecaca;">A refund review has been initiated per our service agreement. You will receive a separate notification once the refund has been processed.</p>
      <p style="margin:0;color:#fca5a5;">Questions? Reply to this email or contact support. You can also track your request status from your <a href="${escapeHtml(dashboardUrl)}" style="color:#fca5a5;text-decoration:underline;">dashboard</a>.</p>
    </div>
  `;
}

function buildCancellationContent(dashboardUrl: string) {
  return `
    <div style="background:rgba(127,29,29,0.6);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(239,68,68,0.3);">
      <h3 style="margin:0 0 10px;color:#fca5a5;">Request Not Approved</h3>
      <p style="margin:0 0 8px;color:#fecaca;">Unfortunately, your service request could not be approved at this time.</p>
      <p style="margin:0;color:#fecaca;">If you have questions or believe this was in error, please reach out to our team. You may also <a href="${escapeHtml(dashboardUrl)}" style="color:#fca5a5;text-decoration:underline;">submit a new request</a> from your dashboard at any time.</p>
    </div>
  `;
}

function buildStartContent(category: string, dashboardUrl: string) {
  const cat = String(category || "other").toLowerCase();
  if (cat === "copyright") {
    return `
      <div style="background:rgba(30,58,138,0.45);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(96,165,250,0.35);">
        <h3 style="margin:0 0 10px;color:#93c5fd;">Copyright registration has started</h3>
        <p style="margin:0 0 8px;color:#e2e8f0;">We've begun work on your copyright registration request. You do not need to reply unless we ask for more information.</p>
        <p style="margin:0;color:#94a3b8;">Track progress anytime in your <a href="${escapeHtml(dashboardUrl)}" style="color:#93c5fd;text-decoration:underline;">dashboard</a>. We'll email you again when the request is completed (or if we need action from you).</p>
      </div>
    `;
  }
  if (cat === "mixing") {
    return `
      <div style="background:rgba(6,78,59,0.4);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(52,211,153,0.35);">
        <h3 style="margin:0 0 10px;color:#6ee7b7;">Your mix / master request is active</h3>
        <p style="margin:0 0 8px;color:#e2e8f0;">Work has started on your project. Checkpoint progress will appear in your dashboard — we won't email on every step.</p>
        <p style="margin:0;color:#94a3b8;">We'll email you when your request is <strong style="color:#e2e8f0;">completed</strong> and ready to download.</p>
      </div>
    `;
  }
  return `
    <div style="background:rgba(30,41,59,0.8);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(148,163,184,0.25);">
      <h3 style="margin:0 0 10px;color:#e2e8f0;">Your request is now active</h3>
      <p style="margin:0 0 8px;color:#cbd5e1;">We've started work on your service request. Follow progress in your dashboard.</p>
      <p style="margin:0;color:#94a3b8;">You'll get an email when it's completed (or if we need something from you).</p>
    </div>
  `;
}

function buildPaymentRequiredContent(dashboardUrl: string) {
  return `
    <div style="background:rgba(120,53,15,0.6);padding:16px 18px;border-radius:16px;margin:15px 0;border:1px solid rgba(245,158,11,0.35);">
      <h3 style="margin:0 0 10px;color:#fcd34d;">Action Required: Complete Your Payment</h3>
      <p style="margin:0 0 8px;color:#fde68a;">Your service request has been reviewed and approved. To get started, please complete the payment through your secure client dashboard.</p>
      <p style="margin:0;color:#fde68a;">Once payment is confirmed your project will be moved to active status and work will begin promptly.</p>
    </div>
    <div style="text-align:center;margin:20px 0 8px;">
      <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:linear-gradient(90deg,#d97706,#f59e0b);color:#000;text-decoration:none;font-weight:700;">Complete Payment</a>
    </div>
  `;
}

function buildCompletionContent(category: string, dashboardUrl: string) {
  switch (category) {
    case "copyright":
      return `
        <div style="background:#10b981;padding:15px;border-radius:16px;margin:15px 0;">
          <h3 style="margin:0 0 10px;color:#ffffff;">Copyright Registration Complete</h3>
          <p style="margin:0 0 8px;color:#ffffff;">Your copyright application has been successfully filed with the U.S. Copyright Office.</p>
          <p style="margin:0 0 8px;color:#ffffff;">The Copyright Office mails the certificate once processing is complete (<a href="https://www.copyright.gov/help/faq/faq-what.html#certificate" style="color:#ffffff;text-decoration:underline;">Copyright Office FAQ</a>).</p>
          <p style="margin:0;color:#ffffff;">A digital copy of your filing confirmation is available in your <a href="${escapeHtml(dashboardUrl)}" style="color:#ffffff;text-decoration:underline;">dashboard</a>.</p>
        </div>
      `;
    case "mixing": {
      const downloadUrl = dashboardUrl;
      const reviewUrl = dashboardUrl.replace(/([?&])download=1/, "$1review=1");
      const referralsUrl = `${siteUrl}/account-settings#referrals`;
      return `
        <div style="background:#10b981;padding:15px;border-radius:16px;margin:15px 0;">
          <h3 style="margin:0 0 10px;color:#ffffff;">Mixing &amp; Mastering Complete</h3>
          <p style="margin:0 0 8px;color:#ffffff;">Your finished master is ready to download from your dashboard.</p>
          <p style="margin:0 0 14px;color:#ffffff;">Open Active Requests, find this project, and tap <strong>Download master</strong>.</p>
          <a href="${escapeHtml(downloadUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#ffffff;color:#065f46;text-decoration:none;font-weight:800;font-size:0.95rem;">Download your master →</a>
        </div>
        <div style="background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);padding:14px 16px;border-radius:14px;margin:12px 0;">
          <p style="margin:0 0 6px;color:#e2e8f0;font-weight:600;">How did it turn out?</p>
          <p style="margin:0 0 12px;color:#94a3b8;font-size:0.9rem;">After you download, leave a short review on your dashboard — about a minute.</p>
          <a href="${escapeHtml(reviewUrl)}" style="display:inline-block;padding:9px 18px;border-radius:999px;background:rgba(255,255,255,0.1);color:#e2e8f0;text-decoration:none;font-size:0.88rem;font-weight:600;">Leave a review →</a>
        </div>
        <div style="background:rgba(124,106,255,0.12);border:1px solid rgba(124,106,255,0.28);padding:14px 16px;border-radius:14px;margin:12px 0;">
          <p style="margin:0 0 6px;color:#e2e8f0;font-weight:600;">Know another artist finishing a release?</p>
          <p style="margin:0 0 12px;color:#94a3b8;font-size:0.9rem;">Share Maxcren with them. You earn credit on their first paid service — only send it to people you would genuinely recommend us to.</p>
          <a href="${escapeHtml(referralsUrl)}" style="display:inline-block;padding:9px 18px;border-radius:999px;background:#7c6aff;color:#ffffff;text-decoration:none;font-size:0.88rem;font-weight:700;">Get your referral link →</a>
        </div>
      `;
    }
    case "technical":
      return `
        <div style="background:#10b981;padding:15px;border-radius:16px;margin:15px 0;">
          <h3 style="margin:0 0 10px;color:#ffffff;">Technical Support Complete</h3>
          <p style="margin:0 0 8px;color:#ffffff;">Your technical issue has been resolved and all systems are functioning properly.</p>
          <p style="margin:0 0 8px;color:#ffffff;">If you encounter any further issues, please do not hesitate to reach out.</p>
          <p style="margin:0;color:#ffffff;">View the complete resolution details in your <a href="${escapeHtml(dashboardUrl)}" style="color:#ffffff;text-decoration:underline;">dashboard</a>.</p>
        </div>
      `;
    case "distribution":
      return `
        <div style="background:#10b981;padding:15px;border-radius:16px;margin:15px 0;">
          <h3 style="margin:0 0 10px;color:#ffffff;">Distribution Complete</h3>
          <p style="margin:0 0 8px;color:#ffffff;">Your music has been successfully distributed to all selected platforms.</p>
          <p style="margin:0 0 8px;color:#ffffff;">Track your performance and streaming data from your dashboard.</p>
          <p style="margin:0;color:#ffffff;">Distribution reports and analytics are now available in your <a href="${escapeHtml(dashboardUrl)}" style="color:#ffffff;text-decoration:underline;">dashboard</a>.</p>
        </div>
      `;
    default:
      return `
        <div style="background:#10b981;padding:15px;border-radius:16px;margin:15px 0;">
          <h3 style="margin:0 0 10px;color:#ffffff;">Service Complete</h3>
          <p style="margin:0 0 8px;color:#ffffff;">Your service request has been completed successfully.</p>
          <p style="margin:0;color:#ffffff;">All deliverables and documentation are available in your <a href="${escapeHtml(dashboardUrl)}" style="color:#ffffff;text-decoration:underline;">dashboard</a>.</p>
        </div>
      `;
  }
}

function getResultMessage(payload: NotifyPayload, channel: "email" | "portal", deliveryStatus: "queued" | "sent" | "failed") {
  const isProgressUpdate = payload.type === "progress_update";

  if (isProgressUpdate) {
    return channel === "portal"
      ? "Progress update saved to the client portal. No email was sent."
      : deliveryStatus === "sent"
        ? "Progress update sent to the client."
        : "Progress update was saved, but email delivery was not confirmed.";
  }

  if (channel === "portal") {
    return "Status updated and saved to the client portal.";
  }

  if (deliveryStatus === "sent") {
    return "Status updated and email notification sent.";
  }

  if (deliveryStatus === "queued") {
    return "Status updated. Email delivery is queued or not fully configured.";
  }

  return "Status updated, but email delivery could not be confirmed.";
}

async function resolveUserEmail(userId: string) {
  try {
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) {
      console.error("Failed to look up user email:", error);
      return null;
    }
    return data?.user?.email || null;
  } catch (error) {
    console.error("Unexpected user lookup failure:", error);
    return null;
  }
}

async function resolveProfile(userId: string) {
  try {
    const { data, error } = await admin
      .from("profiles")
      .select("id, preferred_contact, notify_by_email")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      console.error("Failed to look up profile:", error);
      return null;
    }

    return data;
  } catch (error) {
    console.error("Unexpected profile lookup failure:", error);
    return null;
  }
}

async function recordNotificationEvent(requestRow: { user_id: string; id: number }, channel: "email" | "portal", deliveryStatus: "queued" | "sent" | "failed", payload: NotifyPayload, providerResponse: unknown) {
  try {
    const { error } = await admin.from("notification_events").insert({
      user_id: requestRow.user_id,
      service_request_id: requestRow.id,
      channel,
      delivery_status: deliveryStatus,
      payload: {
        type: payload.type || (payload.progress_update ? "progress_update" : "status_update"),
        status: payload.status,
        progress_update: payload.progress_update,
        provider_response: providerResponse,
      },
    });

    if (error) {
      console.error("Failed to insert notification event:", error);
      return error.message;
    }

    return null;
  } catch (error) {
    console.error("Unexpected notification event failure:", error);
    return error instanceof Error ? error.message : "Unexpected notification event failure";
  }
}

function getDeliveryErrorMessage(channel: "email" | "portal", deliveryStatus: "queued" | "sent" | "failed", providerResponse: unknown, userEmail: string | null) {
  if (channel !== "email" || deliveryStatus === "sent") {
    return null;
  }

  if (!userEmail) {
    return "The account does not have an email address available for delivery.";
  }

  if (deliveryStatus === "queued") {
    if (!notifyWebhookUrl && !resendApiKey) {
      return "Email delivery is not configured. Set RESEND_API_KEY or NOTIFY_WEBHOOK_URL and redeploy the function.";
    }

    return "The email notification was queued but not delivered.";
  }

  if (typeof providerResponse === "string" && providerResponse.trim()) {
    return providerResponse;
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

    // Require an authenticated admin caller — any Supabase-authenticated user
    // could otherwise send email notifications to any client for any request.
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

    const payload = (await request.json()) as NotifyPayload;
    if (!payload?.request_id || (!payload?.status && !payload?.progress_update)) {
      return new Response(
        JSON.stringify({
          ok: false,
          fatal: true,
          error: "Invalid payload - must include request_id and either status or progress_update",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: requestRow, error: requestError } = await admin
      .from("service_requests")
      .select("id, user_id, title, status, notify_by_email, category")
      .eq("id", payload.request_id)
      .single();

    if (requestError || !requestRow) {
      return new Response(JSON.stringify({
        ok: false,
        fatal: true,
        error: requestError?.message || "Request not found",
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userEmail = await resolveUserEmail(requestRow.user_id);
    const profile = await resolveProfile(requestRow.user_id);

    const profileAllowsEmail = profile?.notify_by_email !== false && profile?.preferred_contact !== "portal";
    const requestAllowsEmail = requestRow.notify_by_email !== false;
    const isProgressUpdate = payload.type === "progress_update" || Boolean(payload.progress_update && !payload.status);
    const dashboardUrl = getDashboardUrl({ requestId: requestRow.id });
    const statusLabel = formatStatusLabel(payload.status);
    const categoryLabel = formatCategoryLabel(requestRow.category);

    // Email only for start, finish, and action-required statuses.
    // Checkpoint / free-text progress updates stay portal-only (no email spam).
    // force_email lets admin intentionally email a progress note when needed.
    const EMAIL_WORTHY_STATUSES = new Set([
      "active",           // start confirmation (e.g. copyright registration begun)
      "completed",        // finished delivery
      "cancelled",        // request closed
      "pending_payment",  // client must pay
      "rejected",         // client must correct
      "uncorrectable",    // client needs refund path
    ]);
    const forceEmail = payload.force_email === true;
    const statusIsEmailWorthy = Boolean(payload.status) && EMAIL_WORTHY_STATUSES.has(payload.status);
    const shouldEmail = forceEmail || (!isProgressUpdate && statusIsEmailWorthy);

    let channel: "email" | "portal" = "portal";
    if (profileAllowsEmail && requestAllowsEmail && shouldEmail) {
      channel = "email";
    }
    let deliveryStatus: "queued" | "sent" | "failed" = channel === "portal" ? "sent" : "queued";
    let providerResponse: unknown = null;

    if (channel === "email" && notifyWebhookUrl) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort("Webhook request timed out."), WEBHOOK_TIMEOUT_MS);

      try {
        const webhookResponse = await fetch(notifyWebhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          signal: controller.signal,
          body: JSON.stringify({
            type: payload.type || "status_update",
            user_id: requestRow.user_id,
            user_email: userEmail,
            user_name: userEmail,
            request_id: requestRow.id,
            title: requestRow.title,
            category: requestRow.category,
            category_label: categoryLabel,
            status: payload.status,
            status_label: statusLabel,
            progress_update: payload.progress_update,
            dashboard_url: dashboardUrl,
            image_url: brandedImageUrl,
          }),
        });

        deliveryStatus = webhookResponse.ok ? "sent" : "failed";
        providerResponse = await webhookResponse.text();
      } catch (error) {
        deliveryStatus = "failed";
        providerResponse = error instanceof Error ? error.message : "Webhook request failed";
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (channel === "email" && !notifyWebhookUrl && resendApiKey && userEmail) {
      try {
        let subject = `Service update: ${requestRow.title}`;
        let heading = "Your service request was updated";
        // For rejection, the reason is passed via progress_update — suppress the
        // generic "Update:" line since buildRejectionContent renders it inline.
        let suppressUpdateLine = false;
        let statusLine = payload.status
          ? `<p style=\"margin:0 0 10px;\"><strong>Status:</strong> ${escapeHtml(statusLabel)}</p>`
          : "";
        let customContent = "";
        const FILE_DELIVERY_CATEGORIES = new Set(["copyright", "mixing", "distribution"]);
        let ctaLine = `<p style="margin:16px 0 0;color:#94a3b8;">Log in to your <a href="${escapeHtml(dashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">dashboard</a> to view full details.</p>`;

        if (payload.status === "completed") {
          subject = `Service completed: ${requestRow.title}`;
          heading = "Your service request is now complete!";
          // Mixing emails include a primary Download button; use a download deep-link for file work
          const completedDashboardUrl = FILE_DELIVERY_CATEGORIES.has(requestRow.category)
            ? getDashboardUrl({ section: "request-feed", query: { download: "1" }, requestId: requestRow.id })
            : dashboardUrl;
          customContent = buildCompletionContent(requestRow.category || "other", completedDashboardUrl);
          statusLine = `<p style="margin:0 0 10px;"><strong>Status:</strong> <span style="color:#10b981;">Completed</span></p>`;
          ctaLine = FILE_DELIVERY_CATEGORIES.has(requestRow.category)
            ? `<p style="margin:16px 0 0;color:#94a3b8;">Can’t find the button? Open <a href="${escapeHtml(completedDashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">Active Requests</a> on your dashboard and look for <strong style="color:#e2e8f0;">Download master</strong>.</p>`
            : `<p style="margin:16px 0 0;color:#94a3b8;">Log in to your <a href="${escapeHtml(dashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">dashboard</a> to view full details.</p>`;
        } else if (payload.status === "active") {
          subject = `We've started: ${requestRow.title}`;
          heading = "Your service request is active";
          customContent = buildStartContent(requestRow.category || "other", dashboardUrl);
          statusLine = `<p style="margin:0 0 10px;"><strong>Status:</strong> <span style="color:#34d399;">Active</span></p>`;
          ctaLine = "";
          suppressUpdateLine = true;
        } else if (payload.status === "cancelled") {
          subject = `Service request update: ${requestRow.title}`;
          heading = "Your service request was denied";
          customContent = buildCancellationContent(dashboardUrl);
          statusLine = `<p style="margin:0 0 10px;"><strong>Status:</strong> <span style="color:#ef4444;">Cancelled</span></p>`;
          ctaLine = `<p style="margin:16px 0 0;color:#94a3b8;">Log in to your <a href="${escapeHtml(dashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">dashboard</a> to view details or submit a new request.</p>`;
        } else if (payload.status === "pending_payment") {
          subject = `Payment required: ${requestRow.title}`;
          heading = "Payment is required to proceed";
          customContent = buildPaymentRequiredContent(dashboardUrl);
          statusLine = `<p style="margin:0 0 10px;"><strong>Status:</strong> <span style="color:#f59e0b;">Awaiting payment</span></p>`;
          ctaLine = "";
        } else if (payload.status === "rejected") {
          subject = `Action needed: fix your copyright filing — ${requestRow.title}`;
          heading = "Action needed: your copyright filing was rejected";
          customContent = buildRejectionContent(payload.progress_update || "", dashboardUrl);
          statusLine = `<p style="margin:0 0 10px;"><strong>Status:</strong> <span style="color:#ef4444;">Action needed — filing rejected</span></p>`;
          ctaLine = `<p style="margin:16px 0 0;color:#94a3b8;">Direct link if the button above does not work: <a href="${escapeHtml(getDashboardUrl({ section: "copyright-action-needed", query: { correction: "1" } }))}" style="color:#cbd5e1;text-decoration:underline;">Open Action needed on your dashboard</a>.</p>`;
          suppressUpdateLine = true;
        } else if (payload.status === "uncorrectable") {
          subject = `Important update: ${requestRow.title} — filing cannot be completed`;
          heading = "Your copyright filing cannot be completed";
          customContent = buildUncorrectableContent(dashboardUrl);
          statusLine = `<p style="margin:0 0 10px;"><strong>Status:</strong> <span style="color:#ef4444;">Uncorrectable — pending refund</span></p>`;
          ctaLine = "";
        }

        const updateLine = payload.progress_update && !suppressUpdateLine
          ? `<p style=\"margin:0 0 10px;\"><strong>Update:</strong> ${escapeHtml(payload.progress_update)}</p>`
          : "";

        const resendResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [userEmail],
            subject,
            html: buildBrandedEmail(`
              <h2 style="margin:0 0 12px;color:#ffffff;">${escapeHtml(heading)}</h2>
              <p style="margin:0 0 10px;"><strong>Request:</strong> ${escapeHtml(requestRow.title)}</p>
              <p style="margin:0 0 10px;"><strong>Category:</strong> ${escapeHtml(categoryLabel)}</p>
              ${statusLine}
              ${updateLine}
              ${customContent}
              ${ctaLine}
            `),
          }),
        });

        deliveryStatus = resendResponse.ok ? "sent" : "failed";
        providerResponse = await resendResponse.text();
      } catch (error) {
        deliveryStatus = "failed";
        providerResponse = error instanceof Error ? error.message : "Resend request failed";
      }
    }

    if (channel === "email" && !notifyWebhookUrl) {
      // If no provider is configured at all, keep event as queued for visibility.
      if (!resendApiKey || !userEmail) {
        deliveryStatus = "queued";
      }
    }

    const notificationEventError = await recordNotificationEvent(
      { user_id: requestRow.user_id, id: requestRow.id },
      channel,
      deliveryStatus,
      payload,
      providerResponse,
    );

    const deliveryError = getDeliveryErrorMessage(channel, deliveryStatus, providerResponse, userEmail);
    const emailRequested = channel === "email";
    const emailDelivered = !emailRequested || deliveryStatus === "sent";
    const message = getResultMessage(payload, channel, deliveryStatus);

    return new Response(
      JSON.stringify({
        ok: emailDelivered,
        channel,
        email_requested: emailRequested,
        email_delivered: emailDelivered,
        delivery_status: deliveryStatus,
        message,
        error: deliveryError,
        notification_event_error: notificationEventError,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Unexpected error in notify-service-update:", error);
    return new Response(
      JSON.stringify({
        ok: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
