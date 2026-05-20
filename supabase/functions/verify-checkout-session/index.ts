// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  jsonResponse,
} from "../_shared/stripe-subscriptions.ts";
import {
  isLegacyServiceRequestsSchemaError,
  upsertDescriptionFields,
} from "../_shared/service-payment-drafts.ts";

interface VerifyPayload {
  request_id: number;
  checkout_session_id: string;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";

if (!supabaseUrl || !serviceRoleKey) {
  console.error("verify-checkout-session: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}
if (!stripeSecretKey) {
  console.error("verify-checkout-session: STRIPE_SECRET_KEY is not set — payment verification will fail for all requests.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

// ─── Helpers ─────────────────────────────────────────────────────────────────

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
      console.error("verify-checkout-session: unable to award referral commission.", { userId, serviceAmount, error });
    }
  } catch (error) {
    console.error("verify-checkout-session: unexpected referral commission failure.", { userId, serviceAmount, error });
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

// ─── Deno.serve ───────────────────────────────────────────────────────────────

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    if (!supabaseUrl || !serviceRoleKey || !stripe) {
      return jsonResponse({ error: "Missing Supabase or Stripe secrets." }, 500);
    }

    const authHeader = request.headers.get("Authorization") || "";
    const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
    if (!jwt) {
      return jsonResponse({ error: "Missing bearer token." }, 401);
    }

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return jsonResponse({ error: "Invalid token." }, 401);
    }

    const user = userData.user;
    const payload = (await request.json().catch(() => ({}))) as VerifyPayload;
    const requestId = Number(payload?.request_id || 0);
    const checkoutSessionId = String(payload?.checkout_session_id || "").trim();

    if (!requestId || !checkoutSessionId) {
      return jsonResponse(
        { error: "request_id and checkout_session_id are required." },
        400,
      );
    }

    // Sanitise the session ID to prevent injection: Stripe session IDs start with
    // "cs_" and contain only alphanumeric characters and underscores.
    if (!/^cs_[a-zA-Z0-9_]+$/.test(checkoutSessionId)) {
      return jsonResponse({ error: "Invalid checkout session ID format." }, 400);
    }

    // Retrieve and validate the Stripe Checkout Session
    const session = await stripe.checkout.sessions.retrieve(checkoutSessionId, {
      expand: ["payment_intent"],
    });

    if (session.payment_status !== "paid") {
      return jsonResponse(
        { error: "Payment has not been completed for this session." },
        400,
      );
    }

    // Verify that the session belongs to this user and request
    const meta = session.metadata || {};
    if (
      meta.request_id !== String(requestId) ||
      meta.user_id !== user.id
    ) {
      return jsonResponse(
        { error: "Checkout session metadata does not match this request." },
        403,
      );
    }

    // Load the service request
    const { data: requestRow, error: requestError } = await loadRequestRow(user.id, requestId);
    if (requestError || !requestRow) {
      return jsonResponse({ error: "Service request not found." }, 404);
    }

    // Idempotency: already finalised by a previous call or webhook
    const alreadyFinalised = ["pending_approval", "active", "completed"].includes(
      String(requestRow.status || ""),
    );
    if (alreadyFinalised) {
      const redirectUrl = meta.success_redirect_url || "/dashboard";
      return jsonResponse({ ok: true, already_finalized: true, redirect_url: redirectUrl });
    }

    if (requestRow.status !== "pending_payment") {
      return jsonResponse({ error: "Request is not awaiting payment." }, 400);
    }

    // Extract PaymentIntent details from the expanded session
    const paymentIntent =
      session.payment_intent && typeof session.payment_intent === "object"
        ? session.payment_intent
        : null;
    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : paymentIntent?.id || null;
    const amountReceived = session.amount_total || 0;
    const currency = session.currency || "usd";

    // Build the updated description with payment confirmation fields
    const legacySchema = Boolean(requestRow.__legacy_payment_schema);
    const paymentNote = upsertDescriptionFields(requestRow.description, {
      "Stripe checkout session id": checkoutSessionId,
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
      .eq("user_id", user.id)
      .eq("status", "pending_payment")
      .select("id")
      .maybeSingle();

    if (updateError) {
      return jsonResponse(
        { error: updateError.message || "Unable to finalise the request." },
        500,
      );
    }

    // Check for a concurrent finalisation (e.g. webhook fired simultaneously)
    if (!updatedRequest?.id) {
      const { data: latestRequest } = await admin
        .from("service_requests")
        .select("id, status")
        .eq("id", requestId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (
        latestRequest?.id &&
        ["pending_approval", "active", "completed"].includes(
          String(latestRequest.status || ""),
        )
      ) {
        const redirectUrl = meta.success_redirect_url || "/dashboard";
        return jsonResponse({ ok: true, already_finalized: true, redirect_url: redirectUrl });
      }

      return jsonResponse({ error: "Unable to finalise the request." }, 409);
    }

    // Background tasks — failures here are non-fatal
    await awardReferralCommission(user.id, amountReceived);

    try {
      await triggerNotification(requestId);
    } catch (notificationError) {
      console.warn(
        "notify-new-submission failed after checkout finalization.",
        notificationError,
      );
    }

    const successRedirectUrl = meta.success_redirect_url || "/dashboard";
    return jsonResponse({ ok: true, request_id: requestId, redirect_url: successRedirectUrl });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error" },
      500,
    );
  }
});
