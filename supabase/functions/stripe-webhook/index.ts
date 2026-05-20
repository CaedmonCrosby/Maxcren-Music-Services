// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  isLegacyServiceRequestsSchemaError,
  upsertDescriptionFields,
} from "../_shared/service-payment-drafts.ts";

/**
 * Stripe webhook handler — fallback finalizer for checkout sessions.
 *
 * verify-checkout-session handles the normal (client-initiated) finalization.
 * This function catches the cases where the browser closes or errors before
 * that client call completes, by listening for Stripe's server-side
 * checkout.session.completed event.
 *
 * Register this function's URL in the Stripe Dashboard under:
 *   Developers → Webhooks → Add endpoint
 *   URL: https://<project-ref>.supabase.co/functions/v1/stripe-webhook
 *   Events: checkout.session.completed
 *
 * The STRIPE_WEBHOOK_SECRET env var must be set to the signing secret that
 * Stripe displays after the endpoint is created.
 */

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
const stripeWebhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") || "";

if (!supabaseUrl || !serviceRoleKey) {
  console.error("stripe-webhook: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}
if (!stripeSecretKey || !stripeWebhookSecret) {
  console.error("stripe-webhook: STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET is not set — webhook processing will fail.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ─── DB helpers (mirrors verify-checkout-session) ────────────────────────────

async function loadRequestRow(userId: string, requestId: number) {
  const primaryQuery = await admin
    .from("service_requests")
    .select(
      "id, user_id, status, description, category, payment_intent_id, payment_amount_cents, payment_currency",
    )
    .eq("id", requestId)
    .eq("user_id", userId)
    .single();

  if (!primaryQuery.error) {
    return { data: primaryQuery.data, legacySchema: false };
  }

  if (!isLegacyServiceRequestsSchemaError(primaryQuery.error)) {
    return { data: null, error: primaryQuery.error, legacySchema: false };
  }

  const legacyQuery = await admin
    .from("service_requests")
    .select("id, user_id, status, description, category")
    .eq("id", requestId)
    .eq("user_id", userId)
    .single();

  if (legacyQuery.error) {
    return { data: null, error: legacyQuery.error, legacySchema: true };
  }

  return {
    data: legacyQuery.data ? { ...legacyQuery.data, __legacy_payment_schema: true } : null,
    legacySchema: true,
  };
}

async function awardReferralCommission(userId: string, amountReceivedCents: number) {
  const serviceAmount = Number(amountReceivedCents || 0) / 100;
  if (!userId || serviceAmount <= 0) return;

  try {
    const { error } = await admin.rpc("process_referral_commission", {
      referred_user_id: userId,
      service_amount: serviceAmount,
    });
    if (error) {
      console.error("stripe-webhook: unable to award referral commission.", { userId, serviceAmount, error });
    }
  } catch (error) {
    console.error("stripe-webhook: unexpected referral commission failure.", { userId, serviceAmount, error });
  }
}

const NOTIFICATION_TIMEOUT_MS = 30_000;

async function triggerNotification(requestId: number) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), NOTIFICATION_TIMEOUT_MS);

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/notify-new-submission`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({ request_id: requestId }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(errorText || "Unable to trigger submission notification.");
    }
  } finally {
    clearTimeout(timeoutId);
  }
}

// ─── Core finalization ────────────────────────────────────────────────────────

async function finalizeCheckoutSession(session: Stripe.Checkout.Session) {
  const meta = session.metadata || {};
  const requestId = Number(meta.request_id || 0);
  const userId = String(meta.user_id || "").trim();

  if (!requestId || !userId) {
    // Session was not created by this application (e.g. a subscription checkout).
    // Not an error — just nothing to finalize.
    return;
  }

  const { data: requestRow, error: requestError } = await loadRequestRow(userId, requestId);
  if (requestError || !requestRow) {
    console.warn("stripe-webhook: service request not found.", { requestId, userId });
    return;
  }

  // Idempotency — already finalized by client-side verify-checkout-session.
  if (["pending_approval", "active", "completed"].includes(String(requestRow.status || ""))) {
    return;
  }

  if (requestRow.status !== "pending_payment") {
    console.warn("stripe-webhook: request not in pending_payment state.", {
      requestId,
      status: requestRow.status,
    });
    return;
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent as Stripe.PaymentIntent | null)?.id || null;

  const amountReceived = session.amount_total || 0;
  const currency = session.currency || "usd";

  const legacySchema = Boolean(requestRow.__legacy_payment_schema);
  const paymentNote = upsertDescriptionFields(requestRow.description, {
    "Stripe checkout session id": session.id,
    "Stripe payment status": "paid",
    "Stripe payment intent id": paymentIntentId || "",
    "Stripe amount received": amountReceived,
    "Stripe payment currency": currency,
    "Payment finalized at": new Date().toISOString(),
  });

  const updatePayload = legacySchema
    ? { status: "pending_approval", description: paymentNote }
    : {
        status: "pending_approval",
        description: paymentNote,
        payment_intent_id: paymentIntentId,
        payment_amount_cents: amountReceived,
        payment_currency: currency,
        payment_last_error: null,
        payment_expires_at: null,
        payment_finalized_at: new Date().toISOString(),
      };

  const { data: updatedRequest, error: updateError } = await admin
    .from("service_requests")
    .update(updatePayload)
    .eq("id", requestId)
    .eq("user_id", userId)
    .eq("status", "pending_payment")
    .select("id")
    .maybeSingle();

  if (updateError) {
    console.error("stripe-webhook: failed to finalize service request.", updateError);
    return;
  }

  if (!updatedRequest?.id) {
    // Concurrent finalization (client beat the webhook) — safe to ignore.
    return;
  }

  await awardReferralCommission(userId, amountReceived);

  try {
    await triggerNotification(requestId);
  } catch (error) {
    console.warn("stripe-webhook: notify-new-submission failed after webhook finalization.", error);
  }
}

// ─── Deno.serve ───────────────────────────────────────────────────────────────

Deno.serve(async (request: Request) => {
  // Stripe only sends POST requests; reject everything else.
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  if (!stripe || !stripeWebhookSecret) {
    console.error("stripe-webhook: STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET not configured.");
    return jsonResponse({ error: "Webhook not configured." }, 500);
  }

  const signature = request.headers.get("stripe-signature") || "";
  if (!signature) {
    return jsonResponse({ error: "Missing stripe-signature header." }, 400);
  }

  // Must read the raw body before any JSON parsing for signature verification.
  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, stripeWebhookSecret);
  } catch (error) {
    console.error(
      "stripe-webhook: signature verification failed.",
      error instanceof Error ? error.message : error,
    );
    return jsonResponse({ error: "Invalid webhook signature." }, 400);
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === "paid") {
        await finalizeCheckoutSession(session);
      }
    }
    // Return 200 for all unhandled event types so Stripe does not retry them.
    return jsonResponse({ received: true });
  } catch (error) {
    console.error("stripe-webhook: unhandled processing error.", error);
    // Return 500 so Stripe will retry the event.
    return jsonResponse({ error: "Internal server error." }, 500);
  }
});
