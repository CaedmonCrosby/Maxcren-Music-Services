// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  corsHeaders,
  findStripeCustomer,
  jsonResponse,
  resolvePortalConfigurationId,
  resolveSiteUrl,
} from "../_shared/stripe-subscriptions.ts";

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

    const customer = await findStripeCustomer(stripe, userData.user);
    if (!customer?.id) {
      return jsonResponse({
        error: "No billing profile exists for this account yet. Start a subscription first.",
      }, 404);
    }

    const siteUrl = resolveSiteUrl(request);
    const configurationId = await resolvePortalConfigurationId(stripe, siteUrl);

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customer.id,
      configuration: configurationId || undefined,
      return_url: `${siteUrl}/account-settings.html?billing=updated`,
    });

    if (!portalSession.url) {
      return jsonResponse({ error: "Stripe Billing Portal did not return a session URL." }, 500);
    }

    return jsonResponse({
      ok: true,
      url: portalSession.url,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    const normalizedMessage = String(message).toLowerCase();

    if (normalizedMessage.includes("billing portal") || normalizedMessage.includes("customer portal")) {
      return jsonResponse({
        error: "Stripe Billing Portal is not enabled for this account yet. Enable Customer Portal in Stripe and try again.",
      }, 500);
    }

    return jsonResponse({ error: message }, 500);
  }
});