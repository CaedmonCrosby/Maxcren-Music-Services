// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  applyPercentageDiscount,
  DEFAULT_SUBSCRIPTION_PLANS,
  findStripeCustomer,
  getPlanBenefits,
  isPaidSubscriptionStatus,
  resolvePlanCode,
  selectPrimarySubscription,
} from "../_shared/stripe-subscriptions.ts";

interface CheckoutPayload {
  request_id: number;
  plan: string;
  bundle?: boolean;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PLAN_PRICES: Record<string, number> = {
  "Master Only": 27900,
  "Mix and Master": 39900,
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET-KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

function isMissingPlansTable(error: unknown) {
  const message = String((error as Error)?.message || "").toLowerCase();
  return message.includes("subscription_plans") || message.includes("could not find the table");
}

async function loadPlanRows() {
  const { data, error } = await admin
    .from("subscription_plans")
    .select("code, name, description, monthly_amount_cents, active");

  if (error) {
    if (isMissingPlansTable(error)) {
      return DEFAULT_SUBSCRIPTION_PLANS;
    }
    throw error;
  }

  return Array.isArray(data) && data.length > 0 ? data : DEFAULT_SUBSCRIPTION_PLANS;
}

async function loadSubscriptionContext(user: { id: string; email?: string | null }) {
  try {
    const planRows = await loadPlanRows();
    const customer = await findStripeCustomer(stripe, user);
    let subscription = null;

    if (customer?.id) {
      const subscriptions = await stripe.subscriptions.list({
        customer: customer.id,
        status: "all",
        limit: 10,
      });
      subscription = selectPrimarySubscription(subscriptions.data);
    }

    const status = String(subscription?.status || "free");
    const active = isPaidSubscriptionStatus(status);
    const planCode = resolvePlanCode(subscription, planRows);

    return {
      active,
      plan_code: planCode,
      benefits: getPlanBenefits(planCode, active),
    };
  } catch (error) {
    console.warn("Unable to verify subscription while creating mixing checkout.", error);
    return {
      active: false,
      plan_code: null,
      benefits: getPlanBenefits(null, false),
    };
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

    const payload = (await request.json()) as CheckoutPayload;
    const normalizedPlan = String(payload?.plan || "").trim();
    const amount = PLAN_PRICES[normalizedPlan];

    if (!payload?.request_id || !amount) {
      return new Response(JSON.stringify({ error: "request_id and a fixed-price plan are required." }), {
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

    if (requestError || !requestRow || requestRow.category !== "mixing") {
      return new Response(JSON.stringify({ error: "Mixing payment draft not found." }), {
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

    const subscription = await loadSubscriptionContext(userData.user);
    const discountPercent = Number(subscription?.benefits?.discount_percent || 0);
    const discountedAmount = subscription.active
      ? applyPercentageDiscount(amount, discountPercent)
      : amount;

    const paymentIntent = await stripe.paymentIntents.create({
      amount: discountedAmount,
      currency: "usd",
      payment_method_types: ["card"],
      receipt_email: userData.user.email || undefined,
      description: requestRow.title || "Mixing and mastering request",
      metadata: {
        request_id: String(requestRow.id),
        user_id: userData.user.id,
        category: "mixing",
        plan: normalizedPlan,
        bundle: payload.bundle ? "1" : "0",
        subscription_plan_code: String(subscription.plan_code || ""),
        subscription_discount_percent: String(discountPercent || 0),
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
      base_amount: amount,
      amount: paymentIntent.amount,
      discount_amount: Math.max(amount - paymentIntent.amount, 0),
      currency: paymentIntent.currency,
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