// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  DEFAULT_SUBSCRIPTION_PLANS,
  findStripeCustomer,
  getOrCreateStripeCustomer,
  jsonResponse,
  resolveSiteUrl,
  selectPrimarySubscription,
} from "../_shared/stripe-subscriptions.ts";

interface IntentPayload {
  plan_code: string;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET-KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

function isMissingPlansTable(error: unknown) {
  const message = String((error as Error)?.message || "").toLowerCase();
  return message.includes("subscription_plans") || message.includes("could not find the table");
}

async function loadPlan(planCode: string) {
  const { data, error } = await admin
    .from("subscription_plans")
    .select("code, name, description, monthly_amount_cents, active")
    .eq("code", planCode)
    .maybeSingle();

  if (error) {
    if (isMissingPlansTable(error)) {
      return DEFAULT_SUBSCRIPTION_PLANS.find((plan) => plan.code === planCode) || null;
    }
    throw error;
  }

  return data || DEFAULT_SUBSCRIPTION_PLANS.find((plan) => plan.code === planCode) || null;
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
      return jsonResponse({ error: "Missing Supabase or Stripe secrets." }, 500);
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

    const payload = (await request.json().catch(() => ({}))) as IntentPayload;
    const planCode = String(payload?.plan_code || "").trim();
    if (!planCode) {
      return jsonResponse({ error: "plan_code is required." }, 400);
    }

    const plan = await loadPlan(planCode);
    if (!plan || !plan.active) {
      return jsonResponse({ error: "Plan is not available." }, 400);
    }

    const monthlyAmount = Number(plan.monthly_amount_cents || 0);
    if (!Number.isFinite(monthlyAmount) || monthlyAmount <= 0) {
      return jsonResponse({ error: "This subscription plan does not have a billable monthly amount." }, 400);
    }

    const existingCustomer = await findStripeCustomer(stripe, userData.user);
    if (existingCustomer?.id) {
      const subscriptions = await stripe.subscriptions.list({
        customer: existingCustomer.id,
        status: "all",
        limit: 10,
      });
      const currentSubscription = selectPrimarySubscription(subscriptions.data);
      const currentStatus = String(currentSubscription?.status || "").trim();

      if (["trialing", "active", "past_due", "unpaid", "paused", "incomplete"].includes(currentStatus)) {
        return jsonResponse({
          error: "You already have a Stripe subscription on file. Open the billing portal to manage it instead.",
          manage_billing: true,
        }, 409);
      }
    }

    const customer = await getOrCreateStripeCustomer(stripe, userData.user);
    const siteUrl = resolveSiteUrl(request);
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customer.id,
      client_reference_id: userData.user.id,
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      submit_type: "subscribe",
      success_url: `${siteUrl}/account-settings.html?subscription=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/account-settings.html?subscription=cancelled`,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: monthlyAmount,
            recurring: {
              interval: "month",
            },
            product_data: {
              name: `${plan.name} subscription`,
              description: plan.description || `${plan.name} plan`,
            },
          },
        },
      ],
      metadata: {
        user_id: userData.user.id,
        plan_code: plan.code,
        plan_name: plan.name,
      },
      subscription_data: {
        description: `${plan.name} subscription`,
        metadata: {
          user_id: userData.user.id,
          plan_code: plan.code,
          plan_name: plan.name,
        },
      },
    });

    if (!checkoutSession.url) {
      return jsonResponse({ error: "Stripe Checkout did not return a redirect URL." }, 500);
    }

    return jsonResponse({
      ok: true,
      checkout_url: checkoutSession.url,
      session_id: checkoutSession.id,
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, 500);
  }
});