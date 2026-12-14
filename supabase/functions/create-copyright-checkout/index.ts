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
import { clientIp, enforceRateLimit } from "./rate-limit.ts";

interface CheckoutPayload {
  request_id: number;
  plan: string;
  bundle?: boolean;
  bundle_source_request_id?: number;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PLAN_PRICES: Record<string, number> = {
  Basic: 8900,
  Standard: 16900,
  "Standard Album": 23500,
  Premium: 21900,
  "Premium Album": 30500,
};
const BUNDLE_ELIGIBLE_PLANS = new Set(["Standard", "Standard Album"]);
const BUNDLE_DISCOUNT_RATE = 0.2;

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";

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
    console.warn("Unable to verify subscription while creating copyright checkout.", error);
    return {
      active: false,
      plan_code: null,
      benefits: getPlanBenefits(null, false),
    };
  }
}

// ─── Rate Limiting ─────────────────────────────────────────────────────────
// 5 create-copyright-checkout calls per user per 5 minutes.
const RL_MAX = 5;
const RL_WINDOW_MS = 300_000;
let _kv: Deno.Kv | null = null;
try { _kv = await Deno.openKv(); } catch { /* KV unavailable */ }
const _userHits = new Map<string, { count: number; resetAt: number }>();
async function checkRateLimit(userId: string): Promise<boolean> {
  if (_kv) {
    const key = ["rl_ccc", userId];
    for (let i = 0; i < 5; i++) {
      const entry = await _kv.get<{ count: number; resetAt: number }>(key);
      const now = Date.now();
      let next: { count: number; resetAt: number };
      if (!entry.value || now >= entry.value.resetAt) {
        next = { count: 1, resetAt: now + RL_WINDOW_MS };
      } else {
        if (entry.value.count >= RL_MAX) return false;
        next = { count: entry.value.count + 1, resetAt: entry.value.resetAt };
      }
      const result = await _kv.atomic().check(entry).set(key, next).commit();
      if (result.ok) return true;
    }
    return true;
  }
  const now = Date.now();
  const entry = _userHits.get(userId);
  if (!entry || now >= entry.resetAt) { _userHits.set(userId, { count: 1, resetAt: now + RL_WINDOW_MS }); return true; }
  if (entry.count >= RL_MAX) return false;
  entry.count++;
  return true;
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
    const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";

    if (!jwt) {
      return new Response(JSON.stringify({ error: "Missing bearer token." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const checkoutLimit = await enforceRateLimit(admin, "copyright-checkout-ip", clientIp(request), 20, 3600);
    if (!checkoutLimit.allowed) {
      return new Response(JSON.stringify({ error: "Too many requests. Please wait a moment and try again." }), {
        status: 429,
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

    if (!(await checkRateLimit(userData.user.id))) {
      return new Response(JSON.stringify({ error: "Too many requests. Please try again in a few minutes." }), {
        status: 429,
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

    if (bundleRequested && !BUNDLE_ELIGIBLE_PLANS.has(normalizedPlan)) {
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

    const discountedBaseAmount = amount;
    const subscription = await loadSubscriptionContext(userData.user);
    const discountPercent = Number(subscription?.benefits?.discount_percent || 0);
    amount = subscription.active
      ? applyPercentageDiscount(discountedBaseAmount, discountPercent)
      : discountedBaseAmount;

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
      base_amount: discountedBaseAmount,
      amount: paymentIntent.amount,
      discount_amount: Math.max(discountedBaseAmount - paymentIntent.amount, 0),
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
