// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/stripe-subscriptions.ts";
import {
  archiveAndDeletePaymentDraft,
  getDraftExpiryIso,
  isDraftExpired,
} from "../_shared/service-payment-drafts.ts";

interface CleanupPayload {
  hold_hours?: number;
  limit?: number;
}

const DEFAULT_HOLD_HOURS = 24;
const DEFAULT_LIMIT = 100;

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";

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

    const payload = (await request.json().catch(() => ({}))) as CleanupPayload;
    const holdHours = Math.max(1, Number(payload?.hold_hours || DEFAULT_HOLD_HOURS));
    const limit = Math.min(Math.max(1, Number(payload?.limit || DEFAULT_LIMIT)), 500);

    const { data: pendingDrafts, error: fetchError } = await admin
      .from("service_requests")
      .select("id, user_id, title, category, description, status, attachment_paths, created_at, updated_at, payment_plan_code, payment_bundle_requested, bundle_source_request_id, payment_amount_cents, payment_currency, payment_intent_id, payment_attempt_count, payment_last_error, payment_expires_at, payment_finalized_at")
      .eq("status", "pending_payment")
      .order("created_at", { ascending: true })
      .limit(limit);

    if (fetchError) {
      return jsonResponse({ error: fetchError.message || "Unable to load pending payment drafts." }, 500);
    }

    let cleanedDrafts = 0;
    let skippedPaidDrafts = 0;
    let deletedAttachments = 0;

    for (const requestRow of pendingDrafts || []) {
      try {
        const expiresAt = getDraftExpiryIso(requestRow, holdHours);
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
      cleaned_drafts: cleanedDrafts,
      deleted_attachments: deletedAttachments,
      skipped_paid_drafts: skippedPaidDrafts,
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, 500);
  }
});