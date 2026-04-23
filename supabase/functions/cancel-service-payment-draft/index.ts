// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, jsonResponse } from "../_shared/stripe-subscriptions.ts";
import {
  archiveAndDeletePaymentDraft,
  getStoredPaymentIntentId,
  isLegacyServiceRequestsSchemaError,
} from "../_shared/service-payment-drafts.ts";

interface CancelPayload {
  request_id: number;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET-KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

async function loadRequestRow(userId: string, requestId: number) {
  const primaryQuery = await admin
    .from("service_requests")
    .select("id, user_id, title, category, description, status, attachment_paths, created_at, updated_at, payment_plan_code, payment_bundle_requested, bundle_source_request_id, payment_amount_cents, payment_currency, payment_intent_id, payment_attempt_count, payment_last_error, payment_expires_at, payment_finalized_at")
    .eq("id", requestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!primaryQuery.error) {
    return { data: primaryQuery.data };
  }

  if (!isLegacyServiceRequestsSchemaError(primaryQuery.error)) {
    return { data: null, error: primaryQuery.error };
  }

  const legacyQuery = await admin
    .from("service_requests")
    .select("id, user_id, title, category, description, status, attachment_paths, created_at, updated_at")
    .eq("id", requestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (legacyQuery.error) {
    return { data: null, error: legacyQuery.error };
  }

  return { data: legacyQuery.data ? { ...legacyQuery.data, __legacy_payment_schema: true } : null };
}

function getRedirectUrl(category: string) {
  return String(category || "").trim().toLowerCase() === "copyright"
    ? "/copyright"
    : "/mixing-mastering";
}

async function cancelPaymentIntentIfPossible(paymentIntentId: string) {
  if (!stripe || !paymentIntentId) {
    return { status: "none" };
  }

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    const normalizedStatus = String(paymentIntent.status || "");

    if (normalizedStatus === "succeeded") {
      return { status: normalizedStatus, succeeded: true };
    }

    if (["requires_payment_method", "requires_confirmation", "requires_action", "processing"].includes(normalizedStatus)) {
      await stripe.paymentIntents.cancel(paymentIntentId);
    }

    return { status: normalizedStatus, succeeded: false };
  } catch (error) {
    console.warn("Unable to cancel payment intent for draft cleanup.", error);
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

    const authHeader = request.headers.get("Authorization") || "";
    const jwt = authHeader.replace("Bearer ", "").trim();
    if (!jwt) {
      return jsonResponse({ error: "Missing bearer token." }, 401);
    }

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return jsonResponse({ error: "Invalid token." }, 401);
    }

    const payload = (await request.json().catch(() => ({}))) as CancelPayload;
    const requestId = Number(payload?.request_id || 0);
    if (!requestId) {
      return jsonResponse({ error: "request_id is required." }, 400);
    }

    const { data: requestRow, error: requestError } = await loadRequestRow(userData.user.id, requestId);

    if (requestError) {
      return jsonResponse({ error: requestError.message || "Unable to load the payment draft." }, 500);
    }

    if (!requestRow) {
      return jsonResponse({ error: "Payment draft not found.", redirect_url: "/dashboard" }, 404);
    }

    if (String(requestRow.status || "") !== "pending_payment") {
      return jsonResponse({
        error: "This request can no longer be cancelled from the payment page.",
        redirect_url: getRedirectUrl(String(requestRow.category || "")),
      }, 409);
    }

    const paymentIntentState = await cancelPaymentIntentIfPossible(getStoredPaymentIntentId(requestRow));
    if (paymentIntentState.succeeded) {
      return jsonResponse({
        error: "Payment has already completed for this request. Refresh the page to continue.",
        redirect_url: "/dashboard",
      }, 409);
    }

    const cleanupResult = await archiveAndDeletePaymentDraft(admin, requestRow, "user_cancelled_before_payment");

    return jsonResponse({
      ok: true,
      redirect_url: getRedirectUrl(String(requestRow.category || "")),
      deleted_attachment_count: cleanupResult.deleted_attachment_count,
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, 500);
  }
});