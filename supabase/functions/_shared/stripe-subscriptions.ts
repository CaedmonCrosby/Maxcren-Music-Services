// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    code: "starter",
    name: "Starter",
    description: "Foundational customer account plan",
    monthly_amount_cents: 900,
    active: true,
  },
  {
    code: "studio",
    name: "Studio",
    description: "2 Master Only credits per month with priority processing and 15% off additional projects",
    monthly_amount_cents: 4900,
    active: true,
  },
  {
    code: "pro",
    name: "Pro",
    description: "Growing artist support plan",
    monthly_amount_cents: 2900,
    active: true,
  },
  {
    code: "business",
    name: "Business",
    description: "Team and high-volume support plan",
    monthly_amount_cents: 7900,
    active: true,
  },
];

export const ACTIVE_SUBSCRIPTION_STATUSES = new Set([
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "paused",
  "incomplete",
]);

const FREE_BENEFITS = {
  active: false,
  discount_percent: 0,
  priority_queue: false,
  dedicated_track_manager: false,
  monthly_strategy_consultation: false,
  guaranteed_turnaround_label: "7-10 business days",
  revision_policy_label: "Standard revisions",
};

const STARTER_BENEFITS = {
  active: true,
  discount_percent: 0,
  priority_queue: false,
  dedicated_track_manager: false,
  monthly_strategy_consultation: false,
  guaranteed_turnaround_label: "7-10 business days",
  revision_policy_label: "Standard revisions",
};

const STUDIO_BENEFITS = {
  active: true,
  discount_percent: 15,
  priority_queue: true,
  dedicated_track_manager: false,
  monthly_strategy_consultation: false,
  guaranteed_turnaround_label: "3-5 business days",
  revision_policy_label: "2 credits/mo included",
};

const PRO_BENEFITS = {
  active: true,
  discount_percent: 10,
  priority_queue: true,
  dedicated_track_manager: true,
  monthly_strategy_consultation: true,
  guaranteed_turnaround_label: "3-5 business days",
  revision_policy_label: "Unlimited revisions",
};

const SUBSCRIPTION_BENEFITS_BY_PLAN: Record<string, Record<string, unknown>> = {
  free: FREE_BENEFITS,
  starter: STARTER_BENEFITS,
  studio: STUDIO_BENEFITS,
  pro: PRO_BENEFITS,
  business: PRO_BENEFITS,
};

const FALLBACK_SITE_URL = "https://maxcren.com";
const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function isAllowedSiteUrl(value: string) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }

    return host === "maxcren.com"
      || host.endsWith(".maxcren.com")
      || ALLOWED_LOCAL_HOSTS.has(host);
  } catch {
    return false;
  }
}

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

export function resolveSiteUrl(request: Request) {
  const configuredSiteUrl = String(Deno.env.get("SITE_URL") || "").trim();
  const originHeader = String(request.headers.get("origin") || "").trim();
  const refererHeader = String(request.headers.get("referer") || "").trim();

  const candidates = [configuredSiteUrl, originHeader];

  if (refererHeader) {
    try {
      candidates.push(new URL(refererHeader).origin);
    } catch {
      // Ignore malformed referer values and fall back below.
    }
  }

  for (const candidate of candidates) {
    if (candidate && isAllowedSiteUrl(candidate)) {
      return trimTrailingSlash(candidate);
    }
  }

  return trimTrailingSlash(configuredSiteUrl || FALLBACK_SITE_URL);
}

function getPreferredCustomerName(user: { email?: string; user_metadata?: Record<string, unknown> }) {
  const fullName = String(user?.user_metadata?.full_name || "").trim();
  if (fullName) {
    return fullName;
  }

  const username = String(user?.user_metadata?.username || "").trim();
  if (username) {
    return username;
  }

  return undefined;
}

async function listCustomersByEmail(stripe: Stripe, email: string) {
  const normalizedEmail = String(email || "").trim();
  if (!normalizedEmail) {
    return [];
  }

  const customers = await stripe.customers.list({
    email: normalizedEmail,
    limit: 10,
  });

  return customers.data.filter((customer) => !customer.deleted);
}

export async function findStripeCustomer(stripe: Stripe, user: { id: string; email?: string | null }) {
  const email = String(user?.email || "").trim();
  if (!email) {
    return null;
  }

  const customers = await listCustomersByEmail(stripe, email);
  if (customers.length === 0) {
    return null;
  }

  const exactMatch = customers.find((customer) => String(customer.metadata?.user_id || "") === user.id);
  if (exactMatch) {
    return exactMatch;
  }

  const unclaimedMatch = customers.find((customer) => !String(customer.metadata?.user_id || "").trim());
  return unclaimedMatch || null;
}

export async function getOrCreateStripeCustomer(
  stripe: Stripe,
  user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> },
) {
  const email = String(user?.email || "").trim();
  if (!email) {
    throw new Error("Your account needs a valid email before billing can be started.");
  }

  const preferredName = getPreferredCustomerName(user);
  const existingCustomer = await findStripeCustomer(stripe, user);

  if (existingCustomer) {
    const nextMetadata = {
      ...(existingCustomer.metadata || {}),
      user_id: user.id,
    };

    const needsUpdate = String(existingCustomer.metadata?.user_id || "") !== user.id
      || String(existingCustomer.email || "") !== email
      || (preferredName && String(existingCustomer.name || "") !== preferredName);

    if (!needsUpdate) {
      return existingCustomer;
    }

    return await stripe.customers.update(existingCustomer.id, {
      email,
      name: preferredName,
      metadata: nextMetadata,
    });
  }

  return await stripe.customers.create({
    email,
    name: preferredName,
    metadata: {
      user_id: user.id,
    },
  });
}

export function selectPrimarySubscription(subscriptions: Array<Record<string, unknown>>) {
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    return null;
  }

  const statusRank = {
    trialing: 6,
    active: 5,
    past_due: 4,
    unpaid: 3,
    paused: 2,
    incomplete: 1,
    canceled: 0,
    incomplete_expired: -1,
  };

  const sorted = [...subscriptions].sort((left, right) => {
    const leftRank = statusRank[String(left?.status || "")] ?? -2;
    const rightRank = statusRank[String(right?.status || "")] ?? -2;

    if (leftRank !== rightRank) {
      return rightRank - leftRank;
    }

    return Number(right?.created || 0) - Number(left?.created || 0);
  });

  return sorted[0] || null;
}

export function resolvePlanCode(subscription: Record<string, unknown> | null, plans = DEFAULT_SUBSCRIPTION_PLANS) {
  if (!subscription) {
    return null;
  }

  const metadataPlanCode = String(subscription.metadata?.plan_code || "").trim();
  if (metadataPlanCode) {
    return metadataPlanCode;
  }

  const unitAmount = Number(subscription.items?.data?.[0]?.price?.unit_amount || 0);
  if (!Number.isFinite(unitAmount) || unitAmount <= 0) {
    return null;
  }

  const matchingPlan = plans.find((plan) => Number(plan.monthly_amount_cents || 0) === unitAmount);
  return matchingPlan?.code || null;
}

async function resolvePaymentMethod(stripe: Stripe, paymentMethodReference: unknown) {
  const objectReference = paymentMethodReference as Record<string, unknown> | null;
  if (objectReference?.object === "payment_method") {
    return objectReference;
  }

  const paymentMethodId = typeof paymentMethodReference === "string"
    ? paymentMethodReference
    : String(objectReference?.id || "").trim();

  if (!paymentMethodId) {
    return null;
  }

  try {
    return await stripe.paymentMethods.retrieve(paymentMethodId);
  } catch {
    return null;
  }
}

function formatPaymentMethodLabel(paymentMethod: Record<string, unknown> | null) {
  if (!paymentMethod) {
    return "No payment method on file";
  }

  if (paymentMethod.type === "card" && paymentMethod.card?.last4) {
    const brand = String(paymentMethod.card?.brand || "Card");
    const formattedBrand = brand.charAt(0).toUpperCase() + brand.slice(1);
    return `${formattedBrand} ending in ${paymentMethod.card.last4}`;
  }

  if (paymentMethod.type === "us_bank_account" && paymentMethod.us_bank_account?.last4) {
    return `Bank account ending in ${paymentMethod.us_bank_account.last4}`;
  }

  return "Saved payment method on file";
}

export async function resolvePaymentMethodLabel(
  stripe: Stripe,
  customerOrId: Record<string, unknown> | string | null,
  subscription: Record<string, unknown> | null,
) {
  const subscriptionPaymentMethod = await resolvePaymentMethod(
    stripe,
    subscription?.default_payment_method || null,
  );

  if (subscriptionPaymentMethod) {
    return formatPaymentMethodLabel(subscriptionPaymentMethod);
  }

  let customer = customerOrId;
  if (typeof customerOrId === "string") {
    try {
      customer = await stripe.customers.retrieve(customerOrId);
    } catch {
      customer = null;
    }
  }

  if (!customer || customer.deleted) {
    return "No payment method on file";
  }

  const customerPaymentMethod = await resolvePaymentMethod(
    stripe,
    customer.invoice_settings?.default_payment_method || null,
  );

  return formatPaymentMethodLabel(customerPaymentMethod);
}

export async function resolvePortalConfigurationId(stripe: Stripe, siteUrl: string) {
  const configuredId = String(Deno.env.get("STRIPE_BILLING_PORTAL_CONFIGURATION_ID") || "").trim();
  if (configuredId) {
    return configuredId;
  }

  try {
    const configurations = await stripe.billingPortal.configurations.list({ limit: 20 });
    const existingConfiguration = configurations.data.find((configuration) => (
      String(configuration.metadata?.integration || "") === "maxcren-account-settings"
      || String(configuration.name || "") === "Maxcren Account Settings"
    ));

    if (existingConfiguration) {
      return existingConfiguration.id;
    }

    const createdConfiguration = await stripe.billingPortal.configurations.create({
      name: "Maxcren Account Settings",
      default_return_url: `${siteUrl}/account-settings`,
      metadata: {
        integration: "maxcren-account-settings",
      },
      business_profile: {
        headline: "Manage your Maxcren subscription and billing details.",
        privacy_policy_url: `${siteUrl}/privacy-policy`,
        terms_of_service_url: `${siteUrl}/terms-of-service`,
      },
      features: {
        customer_update: {
          enabled: true,
          allowed_updates: ["address", "email", "name"],
        },
        invoice_history: {
          enabled: true,
        },
        payment_method_update: {
          enabled: true,
        },
        subscription_cancel: {
          enabled: true,
          mode: "at_period_end",
          cancellation_reason: {
            enabled: true,
            options: [
              "too_expensive",
              "missing_features",
              "unused",
              "switched_service",
              "other",
            ],
          },
        },
      },
    });

    return createdConfiguration.id;
  } catch (error) {
    console.warn("Unable to prepare a dedicated Stripe Billing Portal configuration:", error);
    return null;
  }
}

export function isPaidSubscriptionStatus(status: unknown) {
  return ACTIVE_SUBSCRIPTION_STATUSES.has(String(status || "").trim().toLowerCase());
}

export function getPlanBenefits(planCode: unknown, active = false) {
  if (!active) {
    return {
      ...FREE_BENEFITS,
      plan_code: null,
      plan_name: "Free",
    };
  }

  const normalizedPlanCode = String(planCode || "").trim().toLowerCase();
  const matchedBenefits = SUBSCRIPTION_BENEFITS_BY_PLAN[normalizedPlanCode] || STARTER_BENEFITS;

  return {
    ...matchedBenefits,
    plan_code: normalizedPlanCode || null,
    plan_name: normalizedPlanCode
      ? normalizedPlanCode.charAt(0).toUpperCase() + normalizedPlanCode.slice(1)
      : "Paid",
  };
}

export function applyPercentageDiscount(amountCents: unknown, discountPercent: unknown) {
  const normalizedAmount = Number(amountCents || 0);
  const normalizedPercent = Number(discountPercent || 0);

  if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
    return 0;
  }

  if (!Number.isFinite(normalizedPercent) || normalizedPercent <= 0) {
    return Math.round(normalizedAmount);
  }

  return Math.round(normalizedAmount * (1 - (normalizedPercent / 100)));
}
