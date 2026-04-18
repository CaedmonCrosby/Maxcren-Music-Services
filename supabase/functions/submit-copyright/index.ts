// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface SubmitPayload {
  request_id: number;
  payment_intent_id: string;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET-KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

async function triggerNotification(requestId: number) {
  const response = await fetch(`${supabaseUrl}/functions/v1/notify-new-submission`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify({ request_id: requestId }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(errorText || "Unable to trigger submission notification.");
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
    if (!supabaseUrl || !serviceRoleKey || !stripe) {
      return new Response(JSON.stringify({ error: "Missing Supabase or Stripe secrets." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = request.headers.get("Authorization") || "";
    const jwt = authHeader.replace("Bearer ", "").trim();

    if (!jwt) {
      return new Response(JSON.stringify({ error: "Missing bearer token." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Invalid token." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = (await request.json()) as SubmitPayload;
    if (!payload?.request_id || !payload?.payment_intent_id) {
      return new Response(JSON.stringify({ error: "request_id and payment_intent_id are required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const paymentIntent = await stripe.paymentIntents.retrieve(payload.payment_intent_id);
    if (paymentIntent.status !== "succeeded") {
      return new Response(JSON.stringify({ error: "Stripe payment has not completed." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (
      paymentIntent.metadata?.request_id !== String(payload.request_id) ||
      paymentIntent.metadata?.user_id !== userData.user.id ||
      paymentIntent.metadata?.category !== "copyright"
    ) {
      return new Response(JSON.stringify({ error: "Stripe payment metadata does not match this copyright request." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: requestRow, error: requestError } = await admin
      .from("service_requests")
      .select("id, user_id, status, description, category, payment_intent_id")
      .eq("id", payload.request_id)
      .eq("user_id", userData.user.id)
      .single();

    if (requestError || !requestRow || requestRow.category !== "copyright") {
      return new Response(JSON.stringify({ error: "Copyright draft request not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (requestRow.status !== "pending_payment") {
      const existingPaymentIntentId = String(requestRow.payment_intent_id || "").trim();
      if (
        existingPaymentIntentId === payload.payment_intent_id
        && ["pending_approval", "active", "completed"].includes(String(requestRow.status || ""))
      ) {
        return new Response(JSON.stringify({ ok: true, request_id: requestRow.id, already_finalized: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: "Request is not awaiting payment." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const paymentNote = [
      requestRow.description || "",
      `Stripe payment status: ${paymentIntent.status}`,
      `Stripe payment intent id: ${paymentIntent.id}`,
      `Stripe amount received: ${paymentIntent.amount_received || paymentIntent.amount || 0}`,
    ].filter(Boolean).join("\n");

    const { data: updatedRequest, error: updateError } = await admin
      .from("service_requests")
      .update({
        status: "pending_approval",
        description: paymentNote,
        payment_intent_id: paymentIntent.id,
        payment_amount_cents: paymentIntent.amount_received || paymentIntent.amount || null,
        payment_currency: paymentIntent.currency || "usd",
        payment_last_error: null,
        payment_expires_at: null,
        payment_finalized_at: new Date().toISOString(),
      })
      .eq("id", requestRow.id)
      .eq("user_id", userData.user.id)
      .eq("status", "pending_payment")
      .select("id")
      .maybeSingle();

    if (updateError) {
      return new Response(JSON.stringify({ error: updateError.message || "Unable to finalize the request." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!updatedRequest?.id) {
      const { data: latestRequest } = await admin
        .from("service_requests")
        .select("id, status, payment_intent_id")
        .eq("id", requestRow.id)
        .eq("user_id", userData.user.id)
        .maybeSingle();

      if (
        latestRequest?.id
        && String(latestRequest.payment_intent_id || "").trim() === paymentIntent.id
        && ["pending_approval", "active", "completed"].includes(String(latestRequest.status || ""))
      ) {
        return new Response(JSON.stringify({ ok: true, request_id: latestRequest.id, already_finalized: true }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: "Unable to finalize the request." }), {
        status: 409,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    try {
      await triggerNotification(requestRow.id);
    } catch (notificationError) {
      console.warn("notify-new-submission failed after copyright payment finalization.", notificationError);
    }

    return new Response(JSON.stringify({ ok: true, request_id: requestRow.id }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unexpected error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});