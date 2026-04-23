// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  DEFAULT_SUBSCRIPTION_PLANS,
  findStripeCustomer,
  getPlanBenefits,
  isPaidSubscriptionStatus,
  jsonResponse,
  resolvePaymentMethodLabel,
  resolvePlanCode,
  selectPrimarySubscription,
} from "../_shared/stripe-subscriptions.ts";

interface StatusPayload {
  session_id?: string;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || Deno.env.get("STRIPE_SECRET-KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

function toId(reference: unknown) {
  if (!reference) {
    return "";
  }

  if (typeof reference === "string") {
    return reference;
  }

  return String((reference as Record<string, unknown>)?.id || "").trim();
}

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

    const payload = (await request.json().catch(() => ({}))) as StatusPayload;
    const sessionId = String(payload?.session_id || "").trim();
    const planRows = await loadPlanRows();

    let customer = null;
    let subscription = null;

    if (sessionId) {
      const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);
      const sessionUserId = String(
        checkoutSession.client_reference_id
        || checkoutSession.metadata?.user_id
        || "",
      ).trim();
      const sessionEmail = String(
        checkoutSession.customer_email
        || checkoutSession.customer_details?.email
        || "",
      ).trim().toLowerCase();

      if (sessionUserId && sessionUserId !== userData.user.id) {
        return jsonResponse({ error: "This checkout session does not belong to the signed-in account." }, 403);
      }

      if (!sessionUserId && sessionEmail && sessionEmail !== String(userData.user.email || "").trim().toLowerCase()) {
        return jsonResponse({ error: "This checkout session does not belong to the signed-in account." }, 403);
      }

      const customerId = toId(checkoutSession.customer);
      const subscriptionId = toId(checkoutSession.subscription);

      if (customerId) {
        const customerRecord = await stripe.customers.retrieve(customerId);
        if (!customerRecord.deleted) {
          customer = customerRecord;
        }
      }

      if (subscriptionId) {
        subscription = await stripe.subscriptions.retrieve(subscriptionId);
      }
    }

    if (!customer) {
      customer = await findStripeCustomer(stripe, userData.user);
    }

    if (!subscription && customer?.id) {
      const subscriptions = await stripe.subscriptions.list({
        customer: customer.id,
        status: "all",
        limit: 10,
      });

      subscription = selectPrimarySubscription(subscriptions.data);
    }

    const subscriptionStatus = String(subscription?.status || "free");
    const hasPaidPlan = isPaidSubscriptionStatus(subscriptionStatus);
    const planCode = resolvePlanCode(subscription, planRows);
    const plan = planRows.find((row) => row.code === planCode) || null;
    const benefits = getPlanBenefits(planCode, hasPaidPlan);
    const monthlyAmount = Number(
      plan?.monthly_amount_cents
      || subscription?.items?.data?.[0]?.price?.unit_amount
      || 0,
    );
    const paymentMethodLabel = customer
      ? await resolvePaymentMethodLabel(stripe, customer, subscription)
      : "No payment method on file";

    return jsonResponse({
      ok: true,
      subscription: {
        active: hasPaidPlan,
        status: subscriptionStatus,
        plan_code: planCode,
        plan_name: hasPaidPlan ? (plan?.name || "Paid plan") : "Free",
        monthly_amount_cents: monthlyAmount,
        next_billing_at: subscription?.current_period_end
          ? new Date(subscription.current_period_end * 1000).toISOString()
          : null,
        cancel_at_period_end: Boolean(subscription?.cancel_at_period_end),
        customer_exists: Boolean(customer?.id),
        provider_customer_id: customer?.id || null,
        provider_subscription_id: subscription?.id || null,
        payment_method_label: paymentMethodLabel,
        benefits,
      },
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, 500);
  }
});