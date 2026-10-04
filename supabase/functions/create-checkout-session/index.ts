// @ts-nocheck
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  applyPercentageDiscount,
  corsHeaders,
  DEFAULT_SUBSCRIPTION_PLANS,
  findStripeCustomer,
  getPlanBenefits,
  isPaidSubscriptionStatus,
  jsonResponse,
  resolvePlanCode,
  resolveSiteUrl,
  selectPrimarySubscription,
} from "../_shared/stripe-subscriptions.ts";
import {
  archiveAndDeletePaymentDraft,
  descriptionFieldIsYes,
  extractKnownPlanFromTitle,
  getDescriptionFieldValue,
  getDraftExpiryIso,
  getMixingStemsReturnAddonCents,
  getStoredReferralCreditAppliedCents,
  isDraftExpired,
  isLegacyServiceRequestsSchemaError,
  upsertDescriptionFields,
} from "../_shared/service-payment-drafts.ts";
import {
  priceReferralFriendDiscount,
  REFERRAL_FRIEND_DISCOUNT_PERCENT,
} from "../_shared/referral-friend-discount.ts";

interface SessionPayload {
  request_id: number;
}

const MIXING_PLAN_PRICES: Record<string, number> = {
  "Master Only": 4900,
  "Mix and Master": 9900,
};

const COPYRIGHT_PLAN_PRICES: Record<string, number> = {
  Basic: 9900,
  Standard: 14900,
  Premium: 19900,
};

const BUNDLE_ELIGIBLE_PLAN = "Standard";
const BUNDLE_DISCOUNT_RATE = 0.2;
const MIN_STRIPE_PAYMENT_AMOUNT_CENTS = 50;
const CHECKOUT_SESSION_EXPIRY_HOURS = 23;

const SERVICE_REQUEST_SELECT =
  "id, user_id, title, category, description, status, attachment_paths, created_at, updated_at, payment_plan_code, payment_bundle_requested, bundle_source_request_id, payment_amount_cents, payment_currency, payment_intent_id, payment_attempt_count, payment_last_error, payment_expires_at, payment_finalized_at";
const LEGACY_SERVICE_REQUEST_SELECT =
  "id, user_id, title, category, description, status, attachment_paths, created_at, updated_at";
const BUNDLE_SOURCE_SELECT =
  "id, user_id, category, status, description, payment_bundle_requested";
const LEGACY_BUNDLE_SOURCE_SELECT = "id, user_id, category, status, description";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

// ─── Helpers ────────────────────────────────────────────────────────────────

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
    const matchedPlan = planRows.find((plan) => plan.code === planCode) || null;
    const benefits = getPlanBenefits(planCode, active);

    return {
      active,
      status,
      plan_code: planCode,
      plan_name: matchedPlan?.name || benefits.plan_name || (active ? "Paid" : "Free"),
      benefits,
    };
  } catch {
    return {
      active: false,
      status: "free",
      plan_code: null,
      plan_name: "Free",
      benefits: getPlanBenefits(null, false),
    };
  }
}

function isLegacyRequestRow(requestRow: Record<string, unknown>) {
  return Boolean(requestRow?.__legacy_payment_schema);
}

function getStoredDraftCurrency(requestRow: Record<string, unknown>, fallbackCurrency = "usd") {
  return String(
    requestRow?.payment_currency
      || getDescriptionFieldValue(requestRow?.description, "Draft payment currency")
      || fallbackCurrency,
  ).trim().toLowerCase() || fallbackCurrency;
}

function getStoredDraftAmountCents(requestRow: Record<string, unknown>, fallbackAmount: number) {
  const candidate = Number(
    requestRow?.payment_amount_cents
      || getDescriptionFieldValue(requestRow?.description, "Draft payment amount cents")
      || fallbackAmount,
  );
  return Number.isFinite(candidate) && candidate > 0 ? candidate : fallbackAmount;
}

function resolveDraftAmountCents(
  requestRow: Record<string, unknown>,
  computedAmount: number,
  legacyAcceptedAmounts: number[] = [],
) {
  const storedAmount = Number(
    requestRow?.payment_amount_cents
      || getDescriptionFieldValue(requestRow?.description, "Draft payment amount cents")
      || 0,
  );

  if (!Number.isFinite(storedAmount) || storedAmount <= 0) {
    return computedAmount;
  }

  const acceptedAmounts = new Set(
    [computedAmount, ...legacyAcceptedAmounts]
      .map((value) => Number(value || 0))
      .filter((value) => Number.isFinite(value) && value > 0),
  );

  return acceptedAmounts.has(storedAmount) ? computedAmount : storedAmount;
}

function getMaxApplicableReferralCreditCents(amountCents: number) {
  const normalizedAmount = Number(amountCents || 0);
  return Math.max(normalizedAmount - MIN_STRIPE_PAYMENT_AMOUNT_CENTS, 0);
}

function getCategoryLabel(category: string) {
  if (category === "mixing") return "Mixing / Mastering";
  if (category === "copyright") return "Copyright Registration";
  return "Service Payment";
}

function getOriginRedirectUrl(category: string) {
  if (category === "mixing") return "/mixing-mastering";
  if (category === "copyright") return "/copyright";
  return "/dashboard";
}

function getSuccessRedirectUrl(
  requestId: number,
  category: string,
  bundleRequested: boolean,
) {
  if (category === "mixing") {
    return bundleRequested
      ? `/copyright?plan=standard&bundle=1&source_request_id=${encodeURIComponent(requestId)}#registration-form`
      : "/dashboard?success=mixing-submitted";
  }
  return "/dashboard?success=copyright-submitted";
}

function buildProductName(
  category: string,
  planCode: string,
  bundleApplied: boolean,
) {
  const categoryLabel = getCategoryLabel(category);
  const parts = [`${categoryLabel} — ${planCode}`];
  if (bundleApplied) {
    parts.push("(Bundle discount applied)");
  }
  return parts.join(" ");
}

// ─── Request loading with legacy schema fallback ────────────────────────────

async function loadRequestRow(userId: string, requestId: number) {
  const primaryQuery = await admin
    .from("service_requests")
    .select(SERVICE_REQUEST_SELECT)
    .eq("id", requestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!primaryQuery.error) {
    return { data: primaryQuery.data, legacySchema: false };
  }

  if (!isLegacyServiceRequestsSchemaError(primaryQuery.error)) {
    return { data: null, error: primaryQuery.error, legacySchema: false };
  }

  const legacyQuery = await admin
    .from("service_requests")
    .select(LEGACY_SERVICE_REQUEST_SELECT)
    .eq("id", requestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (legacyQuery.error) {
    return { data: null, error: legacyQuery.error, legacySchema: true };
  }

  return {
    data: legacyQuery.data ? { ...legacyQuery.data, __legacy_payment_schema: true } : null,
    legacySchema: true,
  };
}

async function loadBundleSourceRequest(userId: string, bundleSourceRequestId: number) {
  const primaryQuery = await admin
    .from("service_requests")
    .select(BUNDLE_SOURCE_SELECT)
    .eq("id", bundleSourceRequestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!primaryQuery.error) {
    return primaryQuery.data;
  }

  if (!isLegacyServiceRequestsSchemaError(primaryQuery.error)) {
    throw new Error(
      primaryQuery.error.message ||
        "Unable to verify the linked mixing request for bundle pricing.",
    );
  }

  const legacyQuery = await admin
    .from("service_requests")
    .select(LEGACY_BUNDLE_SOURCE_SELECT)
    .eq("id", bundleSourceRequestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (legacyQuery.error) {
    throw new Error(
      legacyQuery.error.message ||
        "Unable to verify the linked mixing request for bundle pricing.",
    );
  }

  return legacyQuery.data ? { ...legacyQuery.data, __legacy_payment_schema: true } : null;
}

async function loadPriorBundleRedemption(
  requestRow: Record<string, unknown>,
  userId: string,
  bundleSourceRequestId: number,
) {
  if (!isLegacyRequestRow(requestRow)) {
    const primaryQuery = await admin
      .from("service_requests")
      .select("id")
      .eq("user_id", userId)
      .eq("category", "copyright")
      .eq("payment_bundle_requested", true)
      .eq("bundle_source_request_id", bundleSourceRequestId)
      .neq("id", requestRow.id)
      .not("status", "eq", "cancelled")
      .limit(1)
      .maybeSingle();

    if (!primaryQuery.error) {
      return primaryQuery.data;
    }

    if (!isLegacyServiceRequestsSchemaError(primaryQuery.error)) {
      throw new Error(
        primaryQuery.error.message || "Unable to verify existing bundle redemptions.",
      );
    }
  }

  const legacyQuery = await admin
    .from("service_requests")
    .select("id, status, description")
    .eq("user_id", userId)
    .eq("category", "copyright")
    .neq("id", requestRow.id)
    .not("status", "eq", "cancelled");

  if (legacyQuery.error) {
    throw new Error(
      legacyQuery.error.message || "Unable to verify existing bundle redemptions.",
    );
  }

  return (legacyQuery.data || []).find(
    (row) =>
      descriptionFieldIsYes(row.description, "Bundle pricing requested") &&
      Number(
        getDescriptionFieldValue(
          row.description,
          "Bundle source mixing request id",
        ) || 0,
      ) === bundleSourceRequestId,
  ) || null;
}

async function resolveCopyrightBundle(
  requestRow: Record<string, unknown>,
  userId: string,
  normalizedPlan: string,
) {
  const bundleRequested =
    Boolean(requestRow.payment_bundle_requested) ||
    descriptionFieldIsYes(requestRow.description, "Bundle pricing requested");
  const bundleSourceRequestId = Number(
    requestRow.bundle_source_request_id ||
      getDescriptionFieldValue(
        requestRow.description,
        "Bundle source mixing request id",
      ) ||
      0,
  );

  if (!bundleRequested) {
    return { bundle_requested: false, bundle_applied: false, bundle_source_request_id: null };
  }

  if (normalizedPlan !== BUNDLE_ELIGIBLE_PLAN) {
    throw new Error("Bundle pricing only applies to the Standard copyright package.");
  }

  if (!bundleSourceRequestId) {
    throw new Error("Bundle pricing requires the linked mixing/mastering request.");
  }

  const bundleSourceRequest = await loadBundleSourceRequest(userId, bundleSourceRequestId);
  if (!bundleSourceRequest || bundleSourceRequest.category !== "mixing") {
    throw new Error(
      "The linked mixing/mastering request could not be verified for bundle pricing.",
    );
  }

  if (["pending_payment", "cancelled"].includes(String(bundleSourceRequest.status || ""))) {
    throw new Error(
      "Bundle pricing becomes available after the linked mixing/mastering request is fully saved.",
    );
  }

  const sourceBundleSelected =
    Boolean(bundleSourceRequest.payment_bundle_requested) ||
    descriptionFieldIsYes(bundleSourceRequest.description, "Bundle selected");
  if (!sourceBundleSelected) {
    throw new Error(
      "The linked mixing/mastering request was not submitted with bundle pricing enabled.",
    );
  }

  const priorBundleRequest = await loadPriorBundleRedemption(
    requestRow,
    userId,
    bundleSourceRequestId,
  );
  if (priorBundleRequest?.id) {
    throw new Error(
      "This mixing/mastering bundle has already been used for a copyright checkout.",
    );
  }

  return { bundle_requested: true, bundle_applied: true, bundle_source_request_id: bundleSourceRequestId };
}

// ─── Referral credit reservation ────────────────────────────────────────────

async function reserveReferralCredits(userId: string, requestedAmountCents: number) {
  const normalizedAmount = Math.max(0, Math.round(Number(requestedAmountCents || 0)));
  if (!userId || normalizedAmount <= 0) return 0;

  try {
    const { data, error } = await admin.rpc("reserve_referral_credits", {
      target_user_id: userId,
      requested_amount_cents: normalizedAmount,
    });

    if (error) {
      console.warn("Unable to reserve referral credits.", error);
      return 0;
    }

    const reservedCents = Number(data || 0);
    return Number.isFinite(reservedCents) && reservedCents > 0 ? Math.round(reservedCents) : 0;
  } catch {
    return 0;
  }
}

function listedDiscountCents(sessionData: Record<string, unknown>, extraCents: number) {
  return Number(sessionData.subscriber_discount_amount_cents || 0)
    + Number(sessionData.referral_friend_discount_cents || 0)
    + Number(extraCents || 0);
}

async function applyReservedReferralCredits(
  requestRow: Record<string, unknown>,
  userId: string,
  sessionData: Record<string, unknown>,
) {
  const amountBeforeCreditsCents = Number(
    sessionData.amount_before_referral_credits_cents || sessionData.amount_cents || 0,
  );
  const maxApplicableCreditsCents = getMaxApplicableReferralCreditCents(amountBeforeCreditsCents);
  const storedAppliedCreditsCents = Math.min(
    Number(sessionData.referral_credit_applied_cents || 0),
    maxApplicableCreditsCents,
  );

  if (storedAppliedCreditsCents > 0) {
    sessionData.referral_credit_applied_cents = storedAppliedCreditsCents;
    sessionData.amount_cents = resolveDraftAmountCents(
      requestRow,
      Math.max(
        amountBeforeCreditsCents - storedAppliedCreditsCents,
        MIN_STRIPE_PAYMENT_AMOUNT_CENTS,
      ),
      [amountBeforeCreditsCents, Number(sessionData.base_amount_cents || 0)],
    );
    sessionData.discount_amount_cents = listedDiscountCents(sessionData, storedAppliedCreditsCents);
    return;
  }

  if (maxApplicableCreditsCents <= 0) {
    sessionData.referral_credit_applied_cents = 0;
    sessionData.amount_cents = amountBeforeCreditsCents;
    sessionData.discount_amount_cents = listedDiscountCents(sessionData, 0);
    return;
  }

  const reservedCreditsCents = await reserveReferralCredits(userId, maxApplicableCreditsCents);
  sessionData.referral_credit_applied_cents = reservedCreditsCents;
  sessionData.amount_cents = Math.max(
    amountBeforeCreditsCents - reservedCreditsCents,
    MIN_STRIPE_PAYMENT_AMOUNT_CENTS,
  );
  sessionData.discount_amount_cents = listedDiscountCents(sessionData, reservedCreditsCents);

  if (reservedCreditsCents > 0) {
    requestRow.description = upsertDescriptionFields(requestRow.description, {
      "Referral credit applied cents": reservedCreditsCents,
      "Referral credit reserved at": new Date().toISOString(),
    });
  }
}

// ─── Pricing resolution ─────────────────────────────────────────────────────

async function resolveSessionData(
  requestRow: Record<string, unknown>,
  userId: string,
  user: { id: string; email?: string | null },
) {
  const category = String(requestRow.category || "").trim().toLowerCase();
  const currency = getStoredDraftCurrency(requestRow, "usd");
  const subscription = await loadSubscriptionContext(user);
  const discountPercent = Number(subscription?.benefits?.discount_percent || 0);

  if (category === "mixing") {
    const knownPlans = Object.keys(MIXING_PLAN_PRICES);
    const rawPlan =
      String(requestRow.payment_plan_code || "").trim() ||
      extractKnownPlanFromTitle(requestRow.title, knownPlans) ||
      getDescriptionFieldValue(requestRow.description, "Selected plan") ||
      getDescriptionFieldValue(requestRow.description, "plan") ||
      getDescriptionFieldValue(requestRow.description, "Plan");
    const planAliases = {
      "master only": "Master Only",
      master_only: "Master Only",
      "master-only": "Master Only",
      mastering: "Master Only",
      "mix and master": "Mix and Master",
      mix_and_master: "Mix and Master",
      "mix-and-master": "Mix and Master",
      "mix + master": "Mix and Master",
    };
    const planCode = MIXING_PLAN_PRICES[rawPlan]
      ? rawPlan
      : (planAliases[String(rawPlan || "").toLowerCase()] || rawPlan);

    if (!MIXING_PLAN_PRICES[planCode]) {
      throw new Error(
        "This mixing request does not have a valid fixed-price plan saved for checkout. Unlock again from free preview, or start a new Master Only request.",
      );
    }

    const bundleRequested =
      Boolean(requestRow.payment_bundle_requested) ||
      descriptionFieldIsYes(requestRow.description, "Bundle selected");
    const planAmountCents = MIXING_PLAN_PRICES[planCode];
    // Separate Stems Return: $9 per uploaded stem file (from description + attachments)
    const stemsReturnAddonCents = getMixingStemsReturnAddonCents(requestRow);
    const baseAmountCents = planAmountCents + stemsReturnAddonCents;
    const afterSubscriberCents = subscription.active
      ? applyPercentageDiscount(baseAmountCents, discountPercent)
      : baseAmountCents;
    const friendPrice = await priceReferralFriendDiscount(
      admin,
      requestRow,
      userId,
      afterSubscriberCents,
      MIN_STRIPE_PAYMENT_AMOUNT_CENTS,
    );
    const discountedAmountCents = friendPrice.amountCents;
    const friendDiscountCents = friendPrice.discountCents;
    const subscriberDiscountAmountCents = Math.max(baseAmountCents - afterSubscriberCents, 0);
    const storedReferralCreditAppliedCents = Math.min(
      getStoredReferralCreditAppliedCents(requestRow),
      getMaxApplicableReferralCreditCents(discountedAmountCents),
    );
    const amountCents = resolveDraftAmountCents(
      requestRow,
      Math.max(
        discountedAmountCents - storedReferralCreditAppliedCents,
        MIN_STRIPE_PAYMENT_AMOUNT_CENTS,
      ),
      // Accept plan-only drafts as well as full base/discounted so legacy rows
      // with stems-return metadata still charge the recomputed total.
      [planAmountCents, baseAmountCents, afterSubscriberCents, discountedAmountCents],
    );

    return {
      category,
      category_label: getCategoryLabel(category),
      plan_code: planCode,
      base_amount_cents: baseAmountCents,
      amount_before_referral_credits_cents: discountedAmountCents,
      amount_cents: amountCents,
      subscriber_discount_amount_cents: subscriberDiscountAmountCents,
      referral_friend_discount_cents: friendDiscountCents,
      referral_friend_discount_percent: friendDiscountCents > 0 ? REFERRAL_FRIEND_DISCOUNT_PERCENT : 0,
      referral_credit_applied_cents: storedReferralCreditAppliedCents,
      discount_amount_cents: subscriberDiscountAmountCents + friendDiscountCents + storedReferralCreditAppliedCents,
      stems_return_addon_cents: stemsReturnAddonCents,
      currency,
      bundle_requested: bundleRequested,
      bundle_applied: false,
      bundle_source_request_id: null,
      subscriber_discount_percent: discountPercent,
      subscription_plan_code: subscription.plan_code,
      subscription_plan_name: subscription.plan_name,
      subscriber_benefits: subscription.benefits,
      success_redirect_url: getSuccessRedirectUrl(
        Number(requestRow.id || 0),
        category,
        bundleRequested,
      ),
      cancel_redirect_url: getOriginRedirectUrl(category),
    };
  }

  if (category === "copyright") {
    const knownPlans = Object.keys(COPYRIGHT_PLAN_PRICES);
    const planCode =
      String(requestRow.payment_plan_code || "").trim() ||
      extractKnownPlanFromTitle(requestRow.title, knownPlans);

    if (!COPYRIGHT_PLAN_PRICES[planCode]) {
      throw new Error(
        "This copyright request does not have a valid pricing plan saved for checkout.",
      );
    }

    const bundleState = await resolveCopyrightBundle(requestRow, userId, planCode);
    const listAmountCents = COPYRIGHT_PLAN_PRICES[planCode];
    const baseAmountCents = bundleState.bundle_applied
      ? Math.round(listAmountCents * (1 - BUNDLE_DISCOUNT_RATE))
      : listAmountCents;
    const afterSubscriberCents = subscription.active
      ? applyPercentageDiscount(baseAmountCents, discountPercent)
      : baseAmountCents;
    const friendPrice = await priceReferralFriendDiscount(
      admin,
      requestRow,
      userId,
      afterSubscriberCents,
      MIN_STRIPE_PAYMENT_AMOUNT_CENTS,
    );
    const discountedAmountCents = friendPrice.amountCents;
    const friendDiscountCents = friendPrice.discountCents;
    const subscriberDiscountAmountCents = Math.max(baseAmountCents - afterSubscriberCents, 0);
    const storedReferralCreditAppliedCents = Math.min(
      getStoredReferralCreditAppliedCents(requestRow),
      getMaxApplicableReferralCreditCents(discountedAmountCents),
    );
    const amountCents = resolveDraftAmountCents(
      requestRow,
      Math.max(
        discountedAmountCents - storedReferralCreditAppliedCents,
        MIN_STRIPE_PAYMENT_AMOUNT_CENTS,
      ),
      [listAmountCents, baseAmountCents, afterSubscriberCents, discountedAmountCents],
    );

    return {
      category,
      category_label: getCategoryLabel(category),
      plan_code: planCode,
      base_amount_cents: baseAmountCents,
      amount_before_referral_credits_cents: discountedAmountCents,
      amount_cents: amountCents,
      subscriber_discount_amount_cents: subscriberDiscountAmountCents,
      referral_friend_discount_cents: friendDiscountCents,
      referral_friend_discount_percent: friendDiscountCents > 0 ? REFERRAL_FRIEND_DISCOUNT_PERCENT : 0,
      referral_credit_applied_cents: storedReferralCreditAppliedCents,
      discount_amount_cents: subscriberDiscountAmountCents + friendDiscountCents + storedReferralCreditAppliedCents,
      currency,
      bundle_requested: bundleState.bundle_requested,
      bundle_applied: bundleState.bundle_applied,
      bundle_source_request_id: bundleState.bundle_source_request_id,
      subscriber_discount_percent: discountPercent,
      subscription_plan_code: subscription.plan_code,
      subscription_plan_name: subscription.plan_name,
      subscriber_benefits: subscription.benefits,
      success_redirect_url: getSuccessRedirectUrl(
        Number(requestRow.id || 0),
        category,
        false,
      ),
      cancel_redirect_url: getOriginRedirectUrl(category),
    };
  }

  throw new Error(
    "Only mixing and copyright payment drafts are supported right now.",
  );
}

// ─── Existing session reuse ──────────────────────────────────────────────────

function getStoredCheckoutSessionId(requestRow: Record<string, unknown>) {
  return String(
    getDescriptionFieldValue(requestRow?.description, "Checkout session id") || "",
  ).trim();
}

async function tryReuseExistingSession(
  requestRow: Record<string, unknown>,
  expectedAmountCents: number,
): Promise<Stripe.Checkout.Session | null> {
  const storedId = getStoredCheckoutSessionId(requestRow);
  if (!storedId) return null;

  try {
    const session = await stripe.checkout.sessions.retrieve(storedId);
    if (session.status === "open" && Number(session.amount_total || 0) === Number(expectedAmountCents || 0)) {
      return session;
    }
    return null;
  } catch {
    return null;
  }
}

// ─── Rate Limiting ─────────────────────────────────────────────────────────
// 5 checkout-session requests per user per 5 minutes.
const RL_MAX = 5;
const RL_WINDOW_MS = 300_000;
let _kv: Deno.Kv | null = null;
try { _kv = await Deno.openKv(); } catch { /* KV unavailable */ }
const _userHits = new Map<string, { count: number; resetAt: number }>();
async function checkRateLimit(userId: string): Promise<boolean> {
  if (_kv) {
    const key = ["rl_ccs", userId];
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

// ─── Deno.serve ──────────────────────────────────────────────────────────────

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
    const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
    if (!jwt) {
      return jsonResponse({ error: "Missing bearer token." }, 401);
    }

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return jsonResponse({ error: "Invalid token." }, 401);
    }

    const user = userData.user;

    if (!(await checkRateLimit(user.id))) {
      return jsonResponse({ error: "Too many requests. Please try again in a few minutes." }, 429);
    }

    const payload = (await request.json().catch(() => ({}))) as SessionPayload;
    const requestId = Number(payload?.request_id || 0);
    if (!requestId) {
      return jsonResponse({ error: "request_id is required." }, 400);
    }

    const { data: requestRow, error: requestError } = await loadRequestRow(user.id, requestId);

    if (requestError) {
      return jsonResponse(
        { error: requestError.message || "Unable to load this payment draft." },
        500,
      );
    }

    if (!requestRow) {
      return jsonResponse({ error: "Payment draft not found.", redirect_url: "/dashboard" }, 404);
    }

    if (String(requestRow.status || "") !== "pending_payment") {
      return jsonResponse(
        {
          error: "This request is no longer awaiting payment.",
          redirect_url: "/dashboard",
        },
        409,
      );
    }

    // Resolve pricing (subscription discounts, bundle, referral credits)
    const sessionData = await resolveSessionData(requestRow, user.id, user);
    await applyReservedReferralCredits(requestRow, user.id, sessionData);

    const expiresAt = getDraftExpiryIso(requestRow);

    if (isDraftExpired({ ...requestRow, payment_expires_at: expiresAt })) {
      await archiveAndDeletePaymentDraft(admin, requestRow, "expired_after_hold_window");
      return jsonResponse(
        {
          error:
            "This payment draft expired after 48 hours. Start a new request when you are ready.",
          redirect_url: sessionData.cancel_redirect_url,
          expired: true,
        },
        410,
      );
    }

    // Reuse an existing open Stripe Checkout Session if possible
    const existingSession = await tryReuseExistingSession(requestRow, sessionData.amount_cents);
    if (existingSession) {
      return jsonResponse({
        ok: true,
        payment_session: {
          url: existingSession.url,
          session_id: existingSession.id,
          request_id: requestId,
          title: requestRow.title,
          expires_at: expiresAt,
          ...sessionData,
        },
      });
    }

    // Build Stripe Checkout Session
    const siteUrl = resolveSiteUrl(request);
    const successUrl = `${siteUrl}/payment?request_id=${encodeURIComponent(requestId)}&checkout_session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${siteUrl}/payment?request_id=${encodeURIComponent(requestId)}&checkout_cancelled=1`;

    const productName = buildProductName(
      sessionData.category,
      sessionData.plan_code,
      sessionData.bundle_applied,
    );

    const discountNote = (() => {
      const parts: string[] = [];
      if (sessionData.subscriber_discount_amount_cents > 0) {
        parts.push(
          `${sessionData.subscription_plan_name || "Subscriber"} discount applied`,
        );
      }
      if (sessionData.referral_friend_discount_cents > 0) {
        parts.push("15% off your first order");
      }
      if (sessionData.referral_credit_applied_cents > 0) {
        parts.push("Referral credits applied");
      }
      if (sessionData.bundle_applied) {
        parts.push("Bundle discount applied");
      }
      return parts.length > 0 ? parts.join("; ") : undefined;
    })();

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      {
        price_data: {
          currency: sessionData.currency,
          product_data: {
            name: productName,
            description: discountNote,
          },
          unit_amount: sessionData.amount_cents,
        },
        quantity: 1,
      },
    ];

    const checkoutExpiresAt =
      Math.floor(Date.now() / 1000) + CHECKOUT_SESSION_EXPIRY_HOURS * 60 * 60;

    // Idempotency key: stable for retries from the same user/request/amount,
    // but rotates if the charged amount changes (e.g. credits applied later).
    const idempotencyKey = `checkout_${requestId}_${user.id}_${sessionData.amount_cents}`;

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: String(user.email || "").trim() || undefined,
      line_items: lineItems,
      success_url: successUrl,
      cancel_url: cancelUrl,
      expires_at: checkoutExpiresAt,
      metadata: {
        request_id: String(requestId),
        user_id: user.id,
        category: sessionData.category,
        plan: sessionData.plan_code,
        bundle: sessionData.bundle_requested ? "1" : "0",
        bundle_source_request_id: String(
          sessionData.bundle_source_request_id || "",
        ),
        referral_credit_applied_cents: String(
          sessionData.referral_credit_applied_cents || 0,
        ),
        success_redirect_url: sessionData.success_redirect_url,
      },
      payment_intent_data: {
        description: String(
          requestRow.title || `${sessionData.category_label} request`,
        ).trim(),
        metadata: {
          request_id: String(requestId),
          user_id: user.id,
          category: sessionData.category,
          plan: sessionData.plan_code,
          bundle: sessionData.bundle_requested ? "1" : "0",
          bundle_source_request_id: String(
            sessionData.bundle_source_request_id || "",
          ),
          referral_credit_applied_cents: String(
            sessionData.referral_credit_applied_cents || 0,
          ),
        },
      },
    }, { idempotencyKey });

    // Store session ID, payment metadata, and subscriber benefits in the DB
    const benefits = sessionData.subscriber_benefits || {};
    const benefitFields = benefits.active
      ? {
          "Subscription benefits applied": "Yes",
          "Subscription plan": sessionData.subscription_plan_name || "",
          "Subscriber discount percent": sessionData.subscriber_discount_percent || 0,
          "Priority queue": benefits.priority_queue ? "Yes" : "No",
          "Revision policy": benefits.revision_policy_label || "",
          "Dedicated track manager": benefits.dedicated_track_manager ? "Yes" : "No",
          "Guaranteed turnaround": benefits.guaranteed_turnaround_label || "",
        }
      : {};

    const friendDiscountCents = Number(sessionData.referral_friend_discount_cents || 0);
    const nextDescription = upsertDescriptionFields(requestRow.description, {
      "Checkout session id": checkoutSession.id,
      "Draft payment amount cents": sessionData.amount_cents,
      "Draft payment currency": sessionData.currency,
      "Draft payment expires at": expiresAt,
      "Referral credit applied cents": sessionData.referral_credit_applied_cents || "",
      "Referral friend discount reserved": friendDiscountCents > 0 ? "Yes" : "",
      "Referral friend discount cents": friendDiscountCents > 0 ? String(friendDiscountCents) : "",
      ...benefitFields,
    });

    const updatePayload = isLegacyRequestRow(requestRow)
      ? { description: nextDescription }
      : {
          description: nextDescription,
          payment_plan_code: sessionData.plan_code,
          payment_bundle_requested: sessionData.bundle_requested,
          bundle_source_request_id: sessionData.bundle_source_request_id,
          payment_amount_cents: sessionData.amount_cents,
          payment_currency: sessionData.currency,
          payment_expires_at: expiresAt,
        };

    await admin
      .from("service_requests")
      .update(updatePayload)
      .eq("id", requestId)
      .eq("user_id", user.id);

    return jsonResponse({
      ok: true,
      payment_session: {
        url: checkoutSession.url,
        session_id: checkoutSession.id,
        request_id: requestId,
        title: requestRow.title,
        expires_at: expiresAt,
        ...sessionData,
      },
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error" },
      500,
    );
  }
});
