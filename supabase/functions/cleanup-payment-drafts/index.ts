// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/stripe-subscriptions.ts";
import {
  archiveAndDeletePaymentDraft,
  getDraftExpiryIso,
  isDraftExpired,
  SERVICE_PAYMENT_HOLD_HOURS,
} from "../_shared/service-payment-drafts.ts";
import { resolveFromEmail, resolvePublicSiteUrl } from "../_shared/from-email.ts";
import { requireServiceRoleOrAdmin } from "../_shared/privileged-caller.ts";

interface CleanupPayload {
  hold_hours?: number;
  warning_hours_before_expiry?: number;
  limit?: number;
}

const DEFAULT_HOLD_HOURS = SERVICE_PAYMENT_HOLD_HOURS; // 48
const DEFAULT_WARNING_HOURS_BEFORE = 12; // warn when ~12h remain
const DEFAULT_LIMIT = 100;

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

async function inspectPaymentIntent(paymentIntentId: string) {
  if (!stripe || !paymentIntentId) {
    return { status: "none", succeeded: false };
  }

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    const normalizedStatus = String(paymentIntent.status || "");

    if (["requires_payment_method", "requires_confirmation", "requires_action", "processing"].includes(normalizedStatus)) {
      try {
        await stripe.paymentIntents.cancel(paymentIntentId);
      } catch (error) {
        console.warn("Unable to cancel expired payment intent.", error);
      }
    }

    return {
      status: normalizedStatus,
      succeeded: normalizedStatus === "succeeded",
    };
  } catch (error) {
    console.warn("Unable to inspect payment intent during cleanup.", error);
    return { status: "unknown", succeeded: false };
  }
}

async function resolveRecipientEmail(requestRow: Record<string, unknown>) {
  const contact = String(requestRow.contact_email || "").trim();
  if (contact.includes("@")) return contact.toLowerCase();

  if (!requestRow.user_id) return "";

  try {
    const { data, error } = await admin.auth.admin.getUserById(String(requestRow.user_id));
    if (error) return "";
    return String(data?.user?.email || "").trim().toLowerCase();
  } catch {
    return "";
  }
}

async function sendPaymentWarningEmail(requestRow: Record<string, unknown>, expiresAtIso: string) {
  if (!resendApiKey) return false;

  const email = await resolveRecipientEmail(requestRow);
  if (!email) return false;

  // Respect notify_by_email when a profile exists
  if (requestRow.user_id) {
    const { data: profile } = await admin
      .from("profiles")
      .select("notify_by_email, preferred_contact")
      .eq("id", requestRow.user_id)
      .maybeSingle();

    if (profile?.notify_by_email === false || profile?.preferred_contact === "portal") {
      return false;
    }
  }

  const title = String(requestRow.title || "your service request");
  const expiresAt = new Date(expiresAtIso);
  const hoursLeft = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / (60 * 60 * 1000)));
  const payUrl = `${siteUrl}/payment?request_id=${encodeURIComponent(String(requestRow.id))}`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px;background:#0f172a;color:#e2e8f0;border-radius:14px;">
      <img src="${siteUrl}/og-image-rect.png" alt="Maxcren Music Services" style="display:block;width:100%;max-width:520px;height:auto;border-radius:10px;margin:0 auto 18px;" />
      <h1 style="margin:0 0 12px;font-size:1.25rem;color:#fff;">Complete payment to keep your request</h1>
      <p style="margin:0 0 14px;line-height:1.6;color:#cbd5e1;">
        Your request <strong style="color:#fff;">${title.replace(/</g, "&lt;")}</strong> is still awaiting payment.
        We hold unpaid drafts for <strong>${DEFAULT_HOLD_HOURS} hours</strong>. About <strong>${hoursLeft} hour${hoursLeft === 1 ? "" : "s"}</strong> remain before it is cancelled and uploaded files for the draft are removed.
      </p>
      <p style="margin:0 0 20px;">
        <a href="${payUrl}" style="display:inline-block;padding:12px 20px;background:#ff2d55;color:#fff;text-decoration:none;border-radius:999px;font-weight:700;">Complete payment</a>
      </p>
      <p style="margin:0;font-size:0.85rem;color:#94a3b8;line-height:1.55;">
        You can also resume from your <a href="${siteUrl}/dashboard" style="color:#60a5fa;">dashboard</a>.
        If you no longer need this request, you can ignore this email and the draft will close automatically.
      </p>
    </div>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: email,
      subject: `Payment reminder: ${title} expires soon`,
      html,
    }),
  });

  return response.ok;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Missing Supabase secrets." }, 500);
    }

    const caller = await requireServiceRoleOrAdmin(request, admin, serviceRoleKey);
    if (!caller.ok) {
      return jsonResponse({ error: caller.error }, caller.status);
    }

    const payload = (await request.json().catch(() => ({}))) as CleanupPayload;
    // Never let a caller shorten the hold. A public invoke used to wipe drafts early.
    const requestedHold = Number(payload?.hold_hours || DEFAULT_HOLD_HOURS);
    const holdHours = Math.min(24 * 14, Math.max(DEFAULT_HOLD_HOURS, Number.isFinite(requestedHold) ? requestedHold : DEFAULT_HOLD_HOURS));
    const warningHoursBefore = Math.max(1, Number(payload?.warning_hours_before_expiry || DEFAULT_WARNING_HOURS_BEFORE));
    const limit = Math.min(Math.max(1, Number(payload?.limit || DEFAULT_LIMIT)), 500);

    const { data: pendingDrafts, error: fetchError } = await admin
      .from("service_requests")
      .select("id, user_id, title, category, description, status, attachment_paths, created_at, updated_at, payment_plan_code, payment_bundle_requested, bundle_source_request_id, payment_amount_cents, payment_currency, payment_intent_id, payment_attempt_count, payment_last_error, payment_expires_at, payment_finalized_at, payment_warning_sent_at, contact_email, notify_by_email")
      .eq("status", "pending_payment")
      .order("created_at", { ascending: true })
      .limit(limit);

    if (fetchError) {
      return jsonResponse({ error: fetchError.message || "Unable to load pending payment drafts." }, 500);
    }

    let cleanedDrafts = 0;
    let skippedPaidDrafts = 0;
    let deletedAttachments = 0;
    let warningsSent = 0;

    const now = Date.now();

    for (const requestRow of pendingDrafts || []) {
      try {
        const expiresAt = getDraftExpiryIso(requestRow, holdHours);
        const expiresMs = new Date(expiresAt).getTime();
        const msLeft = expiresMs - now;

        // Warning window: inside the last warningHoursBefore hours, and not already warned
        if (
          msLeft > 0
          && msLeft <= warningHoursBefore * 60 * 60 * 1000
          && !requestRow.payment_warning_sent_at
        ) {
          const sent = await sendPaymentWarningEmail(requestRow, expiresAt);
          if (sent) {
            await admin
              .from("service_requests")
              .update({ payment_warning_sent_at: new Date().toISOString() })
              .eq("id", requestRow.id);
            warningsSent += 1;
          }
        }

        if (!isDraftExpired({ ...requestRow, payment_expires_at: expiresAt })) {
          continue;
        }

        const paymentIntentState = await inspectPaymentIntent(String(requestRow.payment_intent_id || ""));
        if (paymentIntentState.succeeded) {
          skippedPaidDrafts += 1;
          continue;
        }

        const cleanupResult = await archiveAndDeletePaymentDraft(admin, requestRow, "expired_after_hold_window");
        cleanedDrafts += 1;
        deletedAttachments += Number(cleanupResult.deleted_attachment_count || 0);
      } catch (draftError) {
        console.error("cleanup-payment-drafts: failed to process draft, skipping.", {
          requestId: requestRow.id,
          error: draftError instanceof Error ? draftError.message : draftError,
        });
      }
    }

    return jsonResponse({
      ok: true,
      hold_hours: holdHours,
      cleaned_drafts: cleanedDrafts,
      deleted_attachments: deletedAttachments,
      skipped_paid_drafts: skippedPaidDrafts,
      warnings_sent: warningsSent,
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, 500);
  }
});
