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
  resolvePlanCode,
  selectPrimarySubscription,
} from "../_shared/stripe-subscriptions.ts";
import {
  isLegacyServiceRequestsSchemaError,
  upsertDescriptionFields,
} from "../_shared/service-payment-drafts.ts";

interface CreateRequestPayload {
  title?: string;
  category?: string;
  description?: string;
  notify_by_email?: boolean;
  attachment_paths?: string[];
  status?: string;
  payment_plan_code?: string | null;
  payment_bundle_requested?: boolean;
  bundle_source_request_id?: number | null;
  payment_amount_cents?: number | null;
  payment_currency?: string | null;
  payment_expires_at?: string | null;
  contact_email?: string | null;
}

const LEGACY_PAYMENT_DRAFT_COLUMNS = [
  "payment_plan_code",
  "payment_bundle_requested",
  "bundle_source_request_id",
  "payment_amount_cents",
  "payment_currency",
  "payment_expires_at",
];
const STRATEGY_CATEGORY = "strategy";
const STRATEGY_REQUEST_WINDOW_DAYS = 30;

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

class HttpError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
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

async function loadSubscriptionContext(user: { id: string; email?: string | null }) {
  if (!stripe) {
    return {
      active: false,
      status: "free",
      plan_code: null,
      plan_name: "Free",
      benefits: getPlanBenefits(null, false),
      verified: false,
    };
  }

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
      verified: true,
    };
  } catch (error) {
    console.warn("Unable to verify subscription benefits while creating service request.", error);
    return {
      active: false,
      status: "free",
      plan_code: null,
      plan_name: "Free",
      benefits: getPlanBenefits(null, false),
      verified: false,
    };
  }
}

function normalizeAttachmentPaths(paths: unknown) {
  return Array.isArray(paths)
    ? paths.map((path) => String(path || "").trim()).filter(Boolean)
    : [];
}

function buildRequestDescription(description: unknown, subscriptionContext: Record<string, unknown>) {
  if (!subscriptionContext?.active) {
    return String(description || "").trim();
  }

  const benefits = subscriptionContext.benefits as Record<string, unknown> | undefined;

  return upsertDescriptionFields(description, {
    "Subscription benefits applied": "Yes",
    "Subscription plan": subscriptionContext.plan_name || benefits?.plan_name || "Paid",
    "Subscriber discount percent": Number(benefits?.discount_percent || 0),
    "Priority queue": benefits?.priority_queue ? "Yes" : "No",
    "Revision policy": benefits?.revision_policy_label || "",
    "Dedicated track manager": benefits?.dedicated_track_manager ? "Yes" : "No",
    "Assigned track manager": benefits?.dedicated_track_manager ? "Pending assignment" : "",
    "Guaranteed turnaround": benefits?.guaranteed_turnaround_label || "",
    "Monthly strategy consultation": benefits?.monthly_strategy_consultation ? "Included" : "",
  });
}

async function ensureStrategyConsultationEligible(userId: string, subscriptionContext: Record<string, unknown>) {
  const benefits = subscriptionContext?.benefits as Record<string, unknown> | undefined;

  if (!subscriptionContext?.active || !benefits?.monthly_strategy_consultation) {
    throw new HttpError(
      "An active Pro subscription is required before a monthly strategy consultation can be requested.",
      403,
    );
  }

  const cutoff = new Date(Date.now() - (STRATEGY_REQUEST_WINDOW_DAYS * 24 * 60 * 60 * 1000)).toISOString();
  const { data, error } = await admin
    .from("service_requests")
    .select("id, created_at, status")
    .eq("user_id", userId)
    .eq("category", STRATEGY_CATEGORY)
    .not("status", "eq", "cancelled")
    .gte("created_at", cutoff)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new HttpError(error.message || "Unable to verify your monthly strategy consultation eligibility.", 500);
  }

  if (data?.id) {
    const nextEligible = new Date(new Date(data.created_at).getTime() + (STRATEGY_REQUEST_WINDOW_DAYS * 24 * 60 * 60 * 1000));
    throw new HttpError(
      `Your monthly strategy consultation was already requested recently. The next one becomes available on ${nextEligible.toLocaleDateString()}.`,
      409,
    );
  }
}

function buildInsertPayload(userId: string, payload: CreateRequestPayload, subscriptionContext: Record<string, unknown>) {
  const title = String(payload?.title || "").trim();
  const category = String(payload?.category || "").trim().toLowerCase();
  const description = buildRequestDescription(payload?.description, subscriptionContext);
  const status = String(payload?.status || "").trim().toLowerCase() === "pending_payment"
    ? "pending_payment"
    : "pending_approval";

  const contactEmail = String(payload?.contact_email || "").trim().toLowerCase();

  const insertPayload: Record<string, unknown> = {
    user_id: userId,
    title,
    category,
    description,
    status,
    notify_by_email: payload?.notify_by_email !== false,
    attachment_paths: normalizeAttachmentPaths(payload?.attachment_paths),
    // Always set explicitly — some DBs have NOT NULL without a reliable default path on insert.
    current_checkpoint: 0,
  };

  if (contactEmail.includes("@")) {
    insertPayload.contact_email = contactEmail;
  }

  if (status === "pending_payment") {
    insertPayload.payment_plan_code = payload?.payment_plan_code || null;
    insertPayload.payment_bundle_requested = Boolean(payload?.payment_bundle_requested);
    insertPayload.bundle_source_request_id = payload?.bundle_source_request_id || null;
    insertPayload.payment_amount_cents = payload?.payment_amount_cents ?? null;
    insertPayload.payment_currency = String(payload?.payment_currency || "usd").trim().toLowerCase() || "usd";
    insertPayload.payment_expires_at = payload?.payment_expires_at || null;
  }

  return insertPayload;
}

async function insertRequest(insertPayload: Record<string, unknown>) {
  let { data, error } = await admin
    .from("service_requests")
    .insert(insertPayload)
    .select("id, title, category, description, status, notify_by_email, attachment_paths, created_at, updated_at")
    .single();

  if (error && isLegacyServiceRequestsSchemaError(error)) {
    const legacyPayload = { ...insertPayload };
    for (const columnName of LEGACY_PAYMENT_DRAFT_COLUMNS) {
      delete legacyPayload[columnName];
    }

    const retry = await admin
      .from("service_requests")
      .insert(legacyPayload)
      .select("id, title, category, description, status, notify_by_email, attachment_paths, created_at, updated_at")
      .single();

    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw new Error(error.message || "Unable to create the service request.");
  }

  return data;
}

// ─── Rate Limiting ─────────────────────────────────────────────────────────
// 10 create-service-request calls per user per 5 minutes.
const RL_MAX = 10;
const RL_WINDOW_MS = 300_000;
let _kv: Deno.Kv | null = null;
try { _kv = await Deno.openKv(); } catch { /* KV unavailable */ }
const _userHits = new Map<string, { count: number; resetAt: number }>();
async function checkRateLimit(userId: string): Promise<boolean> {
  if (_kv) {
    const key = ["rl_csr", userId];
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
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Missing Supabase secrets." }, 500);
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

    if (!(await checkRateLimit(userData.user.id))) {
      return jsonResponse({ error: "Too many requests. Please try again in a few minutes." }, 429);
    }

    const payload = (await request.json().catch(() => ({}))) as CreateRequestPayload;
    const title = String(payload?.title || "").trim();
    const category = String(payload?.category || "").trim().toLowerCase();
    const description = String(payload?.description || "").trim();

    if (!title || !category || !description) {
      return jsonResponse({ error: "title, category, and description are required." }, 400);
    }

    const subscriptionContext = await loadSubscriptionContext(userData.user);

    if (category === STRATEGY_CATEGORY) {
      await ensureStrategyConsultationEligible(userData.user.id, subscriptionContext);
    }

    const createdRequest = await insertRequest(buildInsertPayload(userData.user.id, payload, subscriptionContext));

    return jsonResponse({
      ok: true,
      request: createdRequest,
      subscription: {
        active: Boolean(subscriptionContext.active),
        status: subscriptionContext.status,
        plan_code: subscriptionContext.plan_code,
        plan_name: subscriptionContext.plan_name,
        benefits: subscriptionContext.benefits,
      },
    });
  } catch (error) {
    return jsonResponse({
      error: error instanceof Error ? error.message : "Unexpected error",
    }, error instanceof HttpError ? error.status : 500);
  }
});
