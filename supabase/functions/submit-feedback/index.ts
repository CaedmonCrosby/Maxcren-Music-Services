// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

// ---------------------------------------------------------------------------
// IP-based rate limiting (in-memory, per Deno worker instance).
// Limits unauthenticated callers to 10 submissions per IP per minute.
// ---------------------------------------------------------------------------
const ipHits = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipHits.get(ip);
  if (!entry || now >= entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) {
    return false;
  }
  entry.count++;
  return true;
}
const SUPPORTED_KINDS = new Set(["issue", "idea"]);

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeKind(value: unknown) {
  const normalized = String(value || "issue").trim().toLowerCase();
  return SUPPORTED_KINDS.has(normalized) ? normalized : "issue";
}

function normalizeText(value: unknown, maxLength = 4000) {
  return String(value || "").trim().slice(0, maxLength);
}

function normalizeReportContext(value: unknown) {
  if (!value) {
    return {};
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? { note: trimmed } : {};
  }

  if (typeof value !== "object") {
    return {};
  }

  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return {};
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  // Rate-limit by source IP (effective within a single Deno worker instance).
  const clientIp = (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  ).trim();
  if (!checkRateLimit(clientIp)) {
    return jsonResponse({ ok: false, error: "Too many requests. Please wait a moment and try again." }, 429);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400);
  }

  const kind = normalizeKind(payload?.kind);
  const message = normalizeText(payload?.message, 5000);

  if (!message || message.length < 3) {
    return jsonResponse({ ok: false, error: "Feedback must be at least 3 characters." }, 400);
  }

  const source = normalizeText(payload?.source, 200);
  const page = normalizeText(payload?.page, 200);
  const url = normalizeText(payload?.url, 500);
  const title = normalizeText(payload?.title, 200);
  const browserLanguage = normalizeText(payload?.browser_language, 40);
  const userAgent = normalizeText(payload?.user_agent, 1000);
  const reportContext = normalizeReportContext(payload?.report_context);

  let userId = null;
  let userEmail = "";
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const { data, error } = await admin.auth.getUser(token);
        if (!error && data?.user) {
          userId = data.user.id;
          userEmail = data.user.email || "";
        }
      } catch (error) {
        console.warn("Unable to resolve feedback submitter auth context.", error);
      }
    }
  }

  const { data, error } = await admin
    .from("feedback_submissions")
    .insert({
      kind,
      source: source || null,
      page: page || null,
      url: url || null,
      title: title || null,
      message,
      report_context: reportContext,
      user_id: userId,
      user_email: userEmail || null,
      user_agent: userAgent || null,
      browser_language: browserLanguage || null,
    })
    .select("id, created_at")
    .single();

  if (error) {
    console.error("Unable to store feedback submission.", error);
    return jsonResponse({ ok: false, error: "Unable to store feedback right now." }, 500);
  }

  // Mirror into notification_events so the admin panel can surface user feedback
  // alongside service-request notifications in one place.
  try {
    await admin.from("notification_events").insert({
      service_request_id: null,
      user_id: userId || null,
      channel: "feedback",
      delivery_status: "sent",
      payload: {
        kind,
        message: message.slice(0, 500),
        source: source || null,
        page: page || null,
        user_email: userEmail || null,
      },
    });
  } catch (notifError) {
    // Non-critical — don't fail the main response if this insert fails.
    console.warn("Unable to mirror feedback into notification_events.", notifError);
  }

  return jsonResponse({ ok: true, submission: data });
});