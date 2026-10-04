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
  getStoredPaymentIntentId,
  isLegacyServiceRequestsSchemaError,
  isDraftExpired,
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

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

const SERVICE_REQUEST_SELECT = "id, user_id, title, category, description, status, attachment_paths, created_at, updated_at, payment_plan_code, payment_bundle_requested, bundle_source_request_id, payment_amount_cents, payment_currency, payment_intent_id, payment_attempt_count, payment_last_error, payment_expires_at, payment_finalized_at";
const LEGACY_SERVICE_REQUEST_SELECT = "id, user_id, title, category, description, status, attachment_paths, created_at, updated_at";
const BUNDLE_SOURCE_SELECT = "id, user_id, category, status, description, payment_bundle_requested";
const LEGACY_BUNDLE_SOURCE_SELECT = "id, user_id, category, status, description";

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
  } catch (error) {
    console.warn("Unable to load subscription context for payment session.", error);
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

function getStoredDraftCurrency(requestRow: Record<string, unknown>, fallbackCurrency = "usd") {
  return String(
    requestRow?.payment_currency
      || getDescriptionFieldValue(requestRow?.description, "Draft payment currency")
      || fallbackCurrency,
  ).trim().toLowerCase() || fallbackCurrency;
}

function getStoredDraftLastError(requestRow: Record<string, unknown>) {
  return String(
    requestRow?.payment_last_error
      || getDescriptionFieldValue(requestRow?.description, "Draft payment last error")
      || "",
  ).trim() || null;
}

function getStoredDraftAttemptCount(requestRow: Record<string, unknown>) {
  const candidate = Number(
    requestRow?.payment_attempt_count
      || getDescriptionFieldValue(requestRow?.description, "Draft payment attempt count")
      || 0,
  );
  return Number.isFinite(candidate) && candidate >= 0 ? candidate : 0;
}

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

function getCategoryLabel(category: string) {
  if (category === "mixing") {
    return "Mixing / Mastering";
  }

  if (category === "copyright") {
    return "Copyright Registration";
  }

  return "Service Payment";
}

function getMaxApplicableReferralCreditCents(amountCents: number) {
  const normalizedAmount = Number(amountCents || 0);
  return Math.max(normalizedAmount - MIN_STRIPE_PAYMENT_AMOUNT_CENTS, 0);
}

function getOriginRedirectUrl(category: string) {
  if (category === "mixing") {
    return "/mixing-mastering";
  }

  if (category === "copyright") {
    return "/copyright";
  }

  return "/dashboard";
}

function getFinalizeFunctionName(category: string) {
  if (category === "mixing") {
    return "submit-mixing";
  }

  return "submit-copyright";
}

function getSuccessRedirectUrl(requestId: number, category: string, bundleRequested: boolean) {
  if (category === "mixing") {
    return bundleRequested
      ? `/copyright?plan=standard&bundle=1&source_request_id=${encodeURIComponent(requestId)}#registration-form`
      : "/dashboard?success=mixing-submitted";
  }

  return "/dashboard?success=copyright-submitted";
}

function canReusePaymentIntent(paymentIntent: Stripe.PaymentIntent | null, requestRow: Record<string, unknown>, userId: string, sessionData: Record<string, unknown>) {
  if (!paymentIntent) {
    return false;
  }

  const metadata = paymentIntent.metadata || {};
  if (
    String(metadata.request_id || "") !== String(requestRow.id) ||
    String(metadata.user_id || "") !== userId ||
    String(metadata.category || "") !== String(requestRow.category || "") ||
    String(metadata.plan || "") !== String(sessionData.plan_code || "") ||
    String(metadata.bundle || "0") !== (sessionData.bundle_requested ? "1" : "0") ||
    String(metadata.bundle_source_request_id || "") !== String(sessionData.bundle_source_request_id || "") ||
    String(metadata.referral_credit_applied_cents || "0") !== String(sessionData.referral_credit_applied_cents || 0)
  ) {
    return false;
  }

  if (Number(paymentIntent.amount || 0) !== Number(sessionData.amount_cents || 0)) {
    return false;
  }

  if (String(paymentIntent.currency || "").toLowerCase() !== String(sessionData.currency || "usd").toLowerCase()) {
    return false;
  }

  return [
    "requires_payment_method",
    "requires_confirmation",
    "requires_action",
    "processing",
    "succeeded",
  ].includes(String(paymentIntent.status || ""));
}

async function cancelPaymentIntentIfPossible(paymentIntentId: string) {
  if (!stripe || !paymentIntentId) {
    return;
  }

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (["requires_payment_method", "requires_confirmation", "requires_action", "processing"].includes(String(paymentIntent.status || ""))) {
      await stripe.paymentIntents.cancel(paymentIntentId);
    }
  } catch (error) {
    console.warn("Unable to cancel previous payment intent.", error);
  }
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
    throw new Error(primaryQuery.error.message || "Unable to verify the linked mixing request for bundle pricing.");
  }

  const legacyQuery = await admin
    .from("service_requests")
    .select(LEGACY_BUNDLE_SOURCE_SELECT)
    .eq("id", bundleSourceRequestId)
    .eq("user_id", userId)
    .maybeSingle();

  if (legacyQuery.error) {
    throw new Error(legacyQuery.error.message || "Unable to verify the linked mixing request for bundle pricing.");
  }

  return legacyQuery.data ? { ...legacyQuery.data, __legacy_payment_schema: true } : null;
}

async function loadPriorBundleRedemption(requestRow: Record<string, unknown>, userId: string, bundleSourceRequestId: number) {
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
      throw new Error(primaryQuery.error.message || "Unable to verify existing bundle redemptions.");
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
    throw new Error(legacyQuery.error.message || "Unable to verify existing bundle redemptions.");
  }

  return (legacyQuery.data || []).find((row) =>
    descriptionFieldIsYes(row.description, "Bundle pricing requested")
      && Number(getDescriptionFieldValue(row.description, "Bundle source mixing request id") || 0) === bundleSourceRequestId,
  ) || null;
}

async function reserveReferralCredits(userId: string, requestedAmountCents: number) {
  const normalizedAmount = Math.max(0, Math.round(Number(requestedAmountCents || 0)));
  if (!userId || normalizedAmount <= 0) {
    return 0;
  }

  try {
    const { data, error } = await admin.rpc("reserve_referral_credits", {
      target_user_id: userId,
      requested_amount_cents: normalizedAmount,
    });

    if (error) {
      console.warn("Unable to reserve referral credits for payment session.", error);
      return 0;
    }

    const reservedCents = Number(data || 0);
    return Number.isFinite(reservedCents) && reservedCents > 0 ? Math.round(reservedCents) : 0;
  } catch (error) {
    console.warn("Unexpected referral credit reservation failure.", error);
    return 0;
  }
}

async function resolveCopyrightBundle(requestRow: Record<string, unknown>, userId: string, normalizedPlan: string) {
  const bundleRequested = Boolean(requestRow.payment_bundle_requested)
    || descriptionFieldIsYes(requestRow.description, "Bundle pricing requested");
  const bundleSourceRequestId = Number(requestRow.bundle_source_request_id || getDescriptionFieldValue(requestRow.description, "Bundle source mixing request id") || 0);

  if (!bundleRequested) {
    return {
      bundle_requested: false,
      bundle_applied: false,
      bundle_source_request_id: null,
    };
  }

  if (normalizedPlan !== BUNDLE_ELIGIBLE_PLAN) {
    throw new Error("Bundle pricing only applies to the Standard copyright package.");
  }

  if (!bundleSourceRequestId) {
    throw new Error("Bundle pricing requires the linked mixing/mastering request.");
  }

  const bundleSourceRequest = await loadBundleSourceRequest(userId, bundleSourceRequestId);
  if (!bundleSourceRequest || bundleSourceRequest.category !== "mixing") {
    throw new Error("The linked mixing/mastering request could not be verified for bundle pricing.");
  }

  if (["pending_payment", "cancelled"].includes(String(bundleSourceRequest.status || ""))) {
    throw new Error("Bundle pricing becomes available after the linked mixing/mastering request is fully saved.");
  }

  const sourceBundleSelected = Boolean(bundleSourceRequest.payment_bundle_requested)
    || descriptionFieldIsYes(bundleSourceRequest.description, "Bundle selected");
  if (!sourceBundleSelected) {
    throw new Error("The linked mixing/mastering request was not submitted with bundle pricing enabled.");
  }

  const priorBundleRequest = await loadPriorBundleRedemption(requestRow, userId, bundleSourceRequestId);

  if (priorBundleRequest?.id) {
    throw new Error("This mixing/mastering bundle has already been used for a copyright checkout.");
  }

  return {
    bundle_requested: true,
    bundle_applied: true,
    bundle_source_request_id: bundleSourceRequestId,
  };
}

async function resolveSessionData(requestRow: Record<string, unknown>, user: { id: string; email?: string | null }) {
  const category = String(requestRow.category || "").trim().toLowerCase();
  const currency = getStoredDraftCurrency(requestRow, "usd");
  const subscription = await loadSubscriptionContext(user);
  const discountPercent = Number(subscription?.benefits?.discount_percent || 0);

  if (category === "mixing") {
    const knownPlans = Object.keys(MIXING_PLAN_PRICES);
    const rawPlan = String(requestRow.payment_plan_code || "").trim()
      || extractKnownPlanFromTitle(requestRow.title, knownPlans)
      || getDescriptionFieldValue(requestRow.description, "Selected plan")
      || getDescriptionFieldValue(requestRow.description, "plan")
      || getDescriptionFieldValue(requestRow.description, "Plan");
    const planAliases: Record<string, string> = {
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
      : (planAliases[rawPlan.toLowerCase()] || rawPlan);

    if (!MIXING_PLAN_PRICES[planCode]) {
      throw new Error("This mixing request does not have a valid fixed-price plan saved for checkout. Unlock again from free preview, or start a new Master Only request.");
    }

    const bundleRequested = Boolean(requestRow.payment_bundle_requested)
      || descriptionFieldIsYes(requestRow.description, "Bundle selected");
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
      user.id,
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
      Math.max(discountedAmountCents - storedReferralCreditAppliedCents, MIN_STRIPE_PAYMENT_AMOUNT_CENTS),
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
      finalize_function: getFinalizeFunctionName(category),
      success_redirect_url: getSuccessRedirectUrl(Number(requestRow.id || 0), category, bundleRequested),
      cancel_redirect_url: getOriginRedirectUrl(category),
    };
  }

  if (category === "copyright") {
    const knownPlans = Object.keys(COPYRIGHT_PLAN_PRICES);
    const planCode = String(requestRow.payment_plan_code || "").trim()
      || extractKnownPlanFromTitle(requestRow.title, knownPlans);

    if (!COPYRIGHT_PLAN_PRICES[planCode]) {
      throw new Error("This copyright request does not have a valid pricing plan saved for checkout.");
    }

    const bundleState = await resolveCopyrightBundle(requestRow, user.id, planCode);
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
      user.id,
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
      Math.max(discountedAmountCents - storedReferralCreditAppliedCents, MIN_STRIPE_PAYMENT_AMOUNT_CENTS),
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
      finalize_function: getFinalizeFunctionName(category),
      success_redirect_url: getSuccessRedirectUrl(Number(requestRow.id || 0), category, false),
      cancel_redirect_url: getOriginRedirectUrl(category),
    };
  }

  throw new Error("Only mixing and copyright payment drafts are supported by the internal payment page right now.");
}

function listedDiscountCents(sessionData: Record<string, unknown>, extraCents: number) {
  return Number(sessionData.subscriber_discount_amount_cents || 0)
    + Number(sessionData.referral_friend_discount_cents || 0)
    + Number(extraCents || 0);
}

async function applyReservedReferralCredits(requestRow: Record<string, unknown>, userId: string, sessionData: Record<string, unknown>) {
  const amountBeforeCreditsCents = Number(sessionData.amount_before_referral_credits_cents || sessionData.amount_cents || 0);
  const maxApplicableCreditsCents = getMaxApplicableReferralCreditCents(amountBeforeCreditsCents);
  const storedAppliedCreditsCents = Math.min(
    Number(sessionData.referral_credit_applied_cents || 0),
    maxApplicableCreditsCents,
  );

  if (storedAppliedCreditsCents > 0) {
    sessionData.referral_credit_applied_cents = storedAppliedCreditsCents;
    sessionData.amount_cents = resolveDraftAmountCents(
      requestRow,
      Math.max(amountBeforeCreditsCents - storedAppliedCreditsCents, MIN_STRIPE_PAYMENT_AMOUNT_CENTS),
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
  sessionData.amount_cents = Math.max(amountBeforeCreditsCents - reservedCreditsCents, MIN_STRIPE_PAYMENT_AMOUNT_CENTS);
  sessionData.discount_amount_cents = listedDiscountCents(sessionData, reservedCreditsCents);

  if (reservedCreditsCents > 0) {
    requestRow.description = upsertDescriptionFields(requestRow.description, {
      "Referral credit applied cents": reservedCreditsCents,
      "Referral credit reserved at": new Date().toISOString(),
    });
  }
}

async function createPaymentIntent(requestRow: Record<string, unknown>, userData: Record<string, unknown>, sessionData: Record<string, unknown>, expiresAt: string) {
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Number(sessionData.amount_cents || 0),
    currency: String(sessionData.currency || "usd"),
    payment_method_types: ["card"],
    receipt_email: String(userData.email || "").trim() || undefined,
    description: String(requestRow.title || `${sessionData.category_label} request`).trim(),
    metadata: {
      request_id: String(requestRow.id),
      user_id: String(userData.id || ""),
      category: String(sessionData.category || ""),
      plan: String(sessionData.plan_code || ""),
      bundle: sessionData.bundle_requested ? "1" : "0",
      bundle_source_request_id: String(sessionData.bundle_source_request_id || ""),
      subscription_plan_code: String(sessionData.subscription_plan_code || ""),
      subscription_discount_percent: String(sessionData.subscriber_discount_percent || 0),
      referral_credit_applied_cents: String(sessionData.referral_credit_applied_cents || 0),
    },
  });

  if (!paymentIntent.client_secret) {
    throw new Error("Stripe payment intent did not return a client secret.");
  }

  const friendDiscountCents = Number(sessionData.referral_friend_discount_cents || 0);
  const nextDescription = upsertDescriptionFields(requestRow.description, {
    "Draft payment intent id": paymentIntent.id,
    "Draft payment amount cents": sessionData.amount_cents,
    "Draft payment currency": sessionData.currency,
    "Draft payment attempt count": getStoredDraftAttemptCount(requestRow) + 1,
    "Draft payment last error": "",
    "Draft payment expires at": expiresAt,
    "Referral credit applied cents": sessionData.referral_credit_applied_cents || "",
    "Referral credit reserved at": sessionData.referral_credit_applied_cents ? new Date().toISOString() : "",
    "Referral friend discount reserved": friendDiscountCents > 0 ? "Yes" : "",
    "Referral friend discount cents": friendDiscountCents > 0 ? String(friendDiscountCents) : "",
  });

  const updatePayload = isLegacyRequestRow(requestRow)
    ? {
        description: nextDescription,
      }
    : {
        description: nextDescription,
        payment_plan_code: sessionData.plan_code,
        payment_bundle_requested: sessionData.bundle_requested,
        bundle_source_request_id: sessionData.bundle_source_request_id,
        payment_amount_cents: sessionData.amount_cents,
        payment_currency: sessionData.currency,
        payment_intent_id: paymentIntent.id,
        payment_attempt_count: getStoredDraftAttemptCount(requestRow) + 1,
        payment_last_error: null,
        payment_expires_at: expiresAt,
      };

  const { error: updateError } = await admin
    .from("service_requests")
    .update(updatePayload)
    .eq("id", requestRow.id)
    .eq("user_id", requestRow.user_id);

  if (updateError) {
    throw new Error(updateError.message || "Unable to save the payment session details.");
  }

  return paymentIntent;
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
    const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
    if (!jwt) {
      return jsonResponse({ error: "Missing bearer token." }, 401);
    }

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return jsonResponse({ error: "Invalid token." }, 401);
    }

    const payload = (await request.json().catch(() => ({}))) as SessionPayload;
    const requestId = Number(payload?.request_id || 0);
    if (!requestId) {
      return jsonResponse({ error: "request_id is required." }, 400);
    }

    const { data: requestRow, error: requestError } = await loadRequestRow(userData.user.id, requestId);

    if (requestError) {
      return jsonResponse({ error: requestError.message || "Unable to load this payment draft." }, 500);
    }

    if (!requestRow) {
      return jsonResponse({ error: "Payment draft not found.", redirect_url: "/dashboard" }, 404);
    }

    if (String(requestRow.status || "") !== "pending_payment") {
      return jsonResponse({
        error: "This request is no longer awaiting payment.",
        redirect_url: getSuccessRedirectUrl(Number(requestRow.id || 0), String(requestRow.category || ""), false),
      }, 409);
    }

    const sessionData = await resolveSessionData(requestRow, userData.user);
    await applyReservedReferralCredits(requestRow, userData.user.id, sessionData);
    const expiresAt = getDraftExpiryIso(requestRow);

    const storedPaymentIntentId = getStoredPaymentIntentId(requestRow);

    let existingPaymentIntent = null;
    if (storedPaymentIntentId) {
      try {
        existingPaymentIntent = await stripe.paymentIntents.retrieve(storedPaymentIntentId);
      } catch (error) {
        console.warn("Unable to retrieve stored payment intent.", error);
      }
    }

    if (isDraftExpired({ ...requestRow, payment_expires_at: expiresAt })) {
      if (existingPaymentIntent?.status === "succeeded") {
        return jsonResponse({
          ok: true,
          payment_session: {
            request_id: requestRow.id,
            title: requestRow.title,
            category: sessionData.category,
            category_label: sessionData.category_label,
            plan_code: sessionData.plan_code,
            base_amount_cents: sessionData.base_amount_cents,
            amount_before_referral_credits_cents: sessionData.amount_before_referral_credits_cents,
            amount_cents: sessionData.amount_cents,
            discount_amount_cents: sessionData.discount_amount_cents,
            subscriber_discount_amount_cents: sessionData.subscriber_discount_amount_cents,
            referral_credit_applied_cents: sessionData.referral_credit_applied_cents,
            currency: sessionData.currency,
            payment_intent_id: existingPaymentIntent.id,
            payment_status: existingPaymentIntent.status,
            client_secret: existingPaymentIntent.client_secret || null,
            expires_at: expiresAt,
            bundle_requested: sessionData.bundle_requested,
            bundle_applied: sessionData.bundle_applied,
            bundle_source_request_id: sessionData.bundle_source_request_id,
            subscriber_discount_percent: sessionData.subscriber_discount_percent,
            subscription_plan_code: sessionData.subscription_plan_code,
            subscription_plan_name: sessionData.subscription_plan_name,
            finalize_function: sessionData.finalize_function,
            success_redirect_url: sessionData.success_redirect_url,
            cancel_redirect_url: sessionData.cancel_redirect_url,
          },
        });
      }

      await cancelPaymentIntentIfPossible(storedPaymentIntentId);
      await archiveAndDeletePaymentDraft(admin, requestRow, "expired_after_hold_window");
      return jsonResponse({
        error: "This payment draft expired after 24 hours. Start a new request when you are ready.",
        redirect_url: sessionData.cancel_redirect_url,
        expired: true,
      }, 410);
    }

    if (!requestRow.payment_expires_at && !isLegacyRequestRow(requestRow)) {
      await admin
        .from("service_requests")
        .update({ payment_expires_at: expiresAt })
        .eq("id", requestRow.id)
        .eq("user_id", requestRow.user_id);
    }

    let paymentIntent = null;
    if (canReusePaymentIntent(existingPaymentIntent, requestRow, userData.user.id, sessionData)) {
      paymentIntent = existingPaymentIntent;

      const nextLastError = existingPaymentIntent?.last_payment_error?.message || null;
      if (
        nextLastError !== getStoredDraftLastError(requestRow)
        || getStoredDraftAmountCents(requestRow, 0) !== Number(sessionData.amount_cents || 0)
      ) {
        const updatePayload = isLegacyRequestRow(requestRow)
          ? {
              description: upsertDescriptionFields(requestRow.description, {
                "Draft payment intent id": paymentIntent.id,
                "Draft payment amount cents": sessionData.amount_cents,
                "Draft payment currency": sessionData.currency,
                "Draft payment last error": nextLastError || "",
                "Draft payment expires at": expiresAt,
                "Referral credit applied cents": sessionData.referral_credit_applied_cents || "",
              }),
            }
          : {
              description: upsertDescriptionFields(requestRow.description, {
                "Referral credit applied cents": sessionData.referral_credit_applied_cents || "",
              }),
              payment_plan_code: sessionData.plan_code,
              payment_bundle_requested: sessionData.bundle_requested,
              bundle_source_request_id: sessionData.bundle_source_request_id,
              payment_amount_cents: sessionData.amount_cents,
              payment_currency: sessionData.currency,
              payment_last_error: nextLastError,
              payment_expires_at: expiresAt,
            };

        await admin
          .from("service_requests")
          .update(updatePayload)
          .eq("id", requestRow.id)
          .eq("user_id", requestRow.user_id);
      }
    } else {
      await cancelPaymentIntentIfPossible(storedPaymentIntentId);
      paymentIntent = await createPaymentIntent(requestRow, userData.user, sessionData, expiresAt);
    }

    return jsonResponse({
      ok: true,
      payment_session: {
        request_id: requestRow.id,
        title: requestRow.title,
        category: sessionData.category,
        category_label: sessionData.category_label,
        plan_code: sessionData.plan_code,
        base_amount_cents: sessionData.base_amount_cents,
        amount_before_referral_credits_cents: sessionData.amount_before_referral_credits_cents,
        amount_cents: sessionData.amount_cents,
        discount_amount_cents: sessionData.discount_amount_cents,
        subscriber_discount_amount_cents: sessionData.subscriber_discount_amount_cents,
        referral_credit_applied_cents: sessionData.referral_credit_applied_cents,
        currency: sessionData.currency,
        payment_intent_id: paymentIntent?.id || storedPaymentIntentId || null,
        payment_status: paymentIntent?.status || null,
        client_secret: paymentIntent?.client_secret || null,
        expires_at: expiresAt,
        bundle_requested: sessionData.bundle_requested,
        bundle_applied: sessionData.bundle_applied,
        bundle_source_request_id: sessionData.bundle_source_request_id,
        subscriber_discount_percent: sessionData.subscriber_discount_percent,
        subscription_plan_code: sessionData.subscription_plan_code,
        subscription_plan_name: sessionData.subscription_plan_name,
        finalize_function: sessionData.finalize_function,
        success_redirect_url: sessionData.success_redirect_url,
        cancel_redirect_url: sessionData.cancel_redirect_url,
        payment_last_error: paymentIntent?.last_payment_error?.message || getStoredDraftLastError(requestRow),
      },
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, 500);
  }
});
