// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface CheckoutPayload {
  request_id: number;
  plan: string;
  bundle?: boolean;
  bundle_source_request_id?: number;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PLAN_PRICES: Record<string, number> = {
  Basic: 9900,
  Standard: 14900,
  Premium: 19900,
};
const BUNDLE_ELIGIBLE_PLAN = "Standard";
const BUNDLE_DISCOUNT_RATE = 0.2;

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET-KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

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

    const payload = (await request.json()) as CheckoutPayload;
    const normalizedPlan = String(payload?.plan || "").trim();
    const baseAmount = PLAN_PRICES[normalizedPlan];

    if (!payload?.request_id || !baseAmount) {
      return new Response(JSON.stringify({ error: "request_id and a valid plan are required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: requestRow, error: requestError } = await admin
      .from("service_requests")
      .select("id, user_id, title, status, category")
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
      return new Response(JSON.stringify({ error: "Request is not awaiting payment." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let amount = baseAmount;
    let bundleVerified = false;
    const bundleRequested = Boolean(payload?.bundle);
    const bundleSourceRequestId = Number(payload?.bundle_source_request_id || 0);

    if (bundleRequested && normalizedPlan !== BUNDLE_ELIGIBLE_PLAN) {
      return new Response(JSON.stringify({
        error: "Bundle pricing only applies to the Standard copyright package.",
      }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (bundleRequested) {
      if (!bundleSourceRequestId) {
        return new Response(JSON.stringify({
          error: "Bundle verification requires the related mixing/mastering request.",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: bundleSourceRequest, error: bundleSourceError } = await admin
        .from("service_requests")
        .select("id, user_id, category, status, description")
        .eq("id", bundleSourceRequestId)
        .eq("user_id", userData.user.id)
        .single();

      if (bundleSourceError || !bundleSourceRequest || bundleSourceRequest.category !== "mixing") {
        return new Response(JSON.stringify({
          error: "The linked mixing/mastering request could not be verified for bundle pricing.",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (["pending_payment", "cancelled"].includes(String(bundleSourceRequest.status || ""))) {
        return new Response(JSON.stringify({
          error: "Bundle pricing becomes available after the linked mixing/mastering request is fully saved.",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (!String(bundleSourceRequest.description || "").includes("Bundle selected: Yes")) {
        return new Response(JSON.stringify({
          error: "The linked mixing/mastering request was not submitted with bundle pricing enabled.",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: priorBundleRequest, error: priorBundleError } = await admin
        .from("service_requests")
        .select("id")
        .eq("user_id", userData.user.id)
        .eq("category", "copyright")
        .neq("id", payload.request_id)
        .not("status", "eq", "cancelled")
        .ilike("description", `%Bundle source mixing request id: ${bundleSourceRequestId}%`)
        .limit(1)
        .maybeSingle();

      if (priorBundleError) {
        return new Response(JSON.stringify({ error: priorBundleError.message }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (priorBundleRequest?.id) {
        return new Response(JSON.stringify({
          error: "This mixing/mastering bundle has already been used for a copyright checkout.",
        }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      amount = Math.round(baseAmount * (1 - BUNDLE_DISCOUNT_RATE));
      bundleVerified = true;
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount,
      currency: "usd",
      payment_method_types: ["card"],
      receipt_email: userData.user.email || undefined,
      description: requestRow.title || "Copyright registration request",
      metadata: {
        request_id: String(requestRow.id),
        user_id: userData.user.id,
        category: "copyright",
        plan: normalizedPlan,
        bundle: bundleVerified ? "1" : "0",
        bundle_source_request_id: bundleVerified ? String(bundleSourceRequestId) : "",
        base_amount: String(baseAmount),
      },
    });

    if (!paymentIntent.client_secret) {
      return new Response(JSON.stringify({ error: "Stripe payment intent did not return a client secret." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      client_secret: paymentIntent.client_secret,
      payment_intent_id: paymentIntent.id,
      amount: paymentIntent.amount,
      currency: paymentIntent.currency,
      bundle_applied: bundleVerified,
    }), {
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