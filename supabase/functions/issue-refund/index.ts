// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl       = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey    = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey   = Deno.env.get("STRIPE_SECRET_KEY") || "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

if (!supabaseUrl || !serviceRoleKey) {
  console.error("issue-refund: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
}

const admin  = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    if (!stripe) {
      return jsonResponse({ ok: false, error: "Stripe is not configured on this server." });
    }

    // ── Auth: require admin caller ──────────────────────────────────────────
    const authHeader  = request.headers.get("Authorization") || "";
    const callerToken = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
    if (!callerToken) {
      return jsonResponse({ ok: false, error: "Authorization required." }, 401);
    }

    const { data: callerData, error: callerError } = await admin.auth.getUser(callerToken);
    if (callerError || !callerData?.user) {
      return jsonResponse({ ok: false, error: "Invalid or expired token." }, 401);
    }

    const { data: roleRow } = await admin
      .from("app_roles")
      .select("role")
      .eq("user_id", callerData.user.id)
      .maybeSingle();

    if (roleRow?.role !== "admin") {
      return jsonResponse({ ok: false, error: "Admin access required." }, 403);
    }

    // ── Validate payload ────────────────────────────────────────────────────
    const body = await request.json();
    const request_id   = Number(body?.request_id || 0);
    const amount_cents = body?.amount_cents ? Number(body.amount_cents) : null;

    if (!request_id) {
      return jsonResponse({ ok: false, error: "request_id is required." });
    }

    // ── Load the service request ────────────────────────────────────────────
    const { data: row, error: rowError } = await admin
      .from("service_requests")
      .select("id, user_id, status, payment_intent_id, payment_amount_cents, title, category")
      .eq("id", request_id)
      .single();

    if (rowError || !row) {
      return jsonResponse({ ok: false, error: rowError?.message || "Request not found." });
    }

    if (!row.payment_intent_id) {
      return jsonResponse({
        ok: false,
        no_payment_on_record: true,
        error:
          "No Stripe payment is on record for this request. " +
          "Issue the refund manually in the Stripe Dashboard, then cancel the request here.",
      });
    }

    // ── Process the Stripe refund ───────────────────────────────────────────
    const refundParams: Record<string, unknown> = {
      payment_intent: row.payment_intent_id,
      reason: "requested_by_customer",
    };
    if (amount_cents && amount_cents > 0) {
      refundParams.amount = amount_cents;
    }

    const refund = await stripe.refunds.create(refundParams);

    const refundedAmountCents = refund.amount;
    const currency            = (refund.currency || "usd").toUpperCase();
    const formattedAmount     = `${currency} $${(refundedAmountCents / 100).toFixed(2)}`;

    // ── Update status to cancelled ──────────────────────────────────────────
    await admin
      .from("service_requests")
      .update({ status: "cancelled" })
      .eq("id", request_id);

    return jsonResponse({
      ok: true,
      refund_id:        refund.id,
      amount_cents:     refundedAmountCents,
      amount_formatted: formattedAmount,
      message:          `Refund of ${formattedAmount} issued successfully.`,
    });
  } catch (error) {
    console.error("Unexpected error in issue-refund:", error);
    const message = error instanceof Error ? error.message : "Unexpected error";
    // Surface Stripe-specific error messages directly — they are descriptive and safe.
    return jsonResponse({ ok: false, error: message });
  }
});
