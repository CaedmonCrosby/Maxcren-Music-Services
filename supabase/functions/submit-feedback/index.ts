// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clientIp, enforceRateLimit } from "./rate-limit.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const ALLOWED_ORIGINS = ["https://maxcren.com", "https://www.maxcren.com"];

function getCorsHeaders(requestOrigin: string) {
  const allowed =
    ALLOWED_ORIGINS.includes(requestOrigin) ||
    /^https:\/\/[a-z0-9-]+--maxcren\.netlify\.app$/.test(requestOrigin) ||
    /^https:\/\/[a-z0-9-]+\.maxcren-music-services\.pages\.dev$/.test(requestOrigin)
      ? requestOrigin
      : "https://maxcren.com";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

// ---------------------------------------------------------------------------
// IP-based rate limiting using Deno KV for shared state across all worker
// instances. Falls back to a per-instance Map if KV is unavailable.
// ---------------------------------------------------------------------------
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

let _kv: Deno.Kv | null = null;
try {
  _kv = await Deno.openKv();
} catch {
  // Deno KV unavailable — fall back to per-instance in-memory limiting.
}

const _ipHits = new Map<string, { count: number; resetAt: number }>();

async function checkRateLimit(ip: string): Promise<boolean> {
  if (_kv) {
    const key = ["rl", ip];
    for (let i = 0; i < 5; i++) {
      const entry = await _kv.get<{ count: number; resetAt: number }>(key);
      const now = Date.now();
      let next: { count: number; resetAt: number };
      if (!entry.value || now >= entry.value.resetAt) {
        next = { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
      } else {
        if (entry.value.count >= RATE_LIMIT_MAX) return false;
        next = { count: entry.value.count + 1, resetAt: entry.value.resetAt };
      }
      const result = await _kv.atomic().check(entry).set(key, next).commit();
      if (result.ok) return true;
      // Atomic check failed — another request raced us; retry.
    }
    return true; // Allow after retries rather than incorrectly blocking a valid user.
  }
  // Fallback: in-memory (per-worker, not globally consistent).
  const now = Date.now();
  const entry = _ipHits.get(ip);
  if (!entry || now >= entry.resetAt) {
    _ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX) return false;
  entry.count++;
  return true;
}
const SUPPORTED_KINDS = new Set(["issue", "idea"]);

function jsonResponse(body: Record<string, unknown>, status = 200, corsHeaders: Record<string, string> = getCorsHeaders("")) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeKind(value: unknown) {
  const normalized = String(value || "issue").trim().toLowerCase();
  return SUPPORTED_KINDS.has(normalized) ? normalized : "issue";
}

function isInstructionalClientMessage(message: string) {
  const patterns = [
    /send a code first/i,
    /turn email 2fa/i,
    /enter your current password/i,
    /enter a new password/i,
    /confirmation do not match/i,
    /passwords? do not match/i,
    /current password is incorrect/i,
    /password is incorrect/i,
    /that code is incorrect/i,
    /that code expired/i,
    /code is incorrect/i,
    /incorrect authenticator code/i,
    /enter the 6-digit code/i,
    /could not be verified/i,
    /check the code/i,
    /invalid or already-used backup code/i,
    /enter a backup code/i,
    /choose a new password/i,
    /please enter/i,
    /please write/i,
    /page does not have focus/i,
    /not allowed at this time/i,
    /microsoft password manager/i,
    /operation is not allowed/i,
    /passkey setup was cancelled/i,
    /passkey verification was cancelled/i,
  ];
  return patterns.some((pattern) => pattern.test(message));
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

function slimReportContextForNotification(reportContext: Record<string, unknown>) {
  const pick = (key: string, max = 400) => {
    const value = reportContext?.[key];
    if (value === undefined || value === null || value === "") return "";
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return String(value).slice(0, max);
    }
    try {
      return JSON.stringify(value).slice(0, max);
    } catch {
      return "";
    }
  };
  const slim: Record<string, unknown> = {};
  for (const key of [
    "button",
    "last_click",
    "click_trail",
    "action",
    "bucket",
    "stored_path",
    "tried_paths",
    "storage_error",
    "form_step",
    "viewport",
    "mode",
  ]) {
    const value = pick(key, key === "click_trail" || key === "tried_paths" ? 800 : 400);
    if (value) slim[key] = value;
  }
  const lines = reportContext?.context_lines;
  if (Array.isArray(lines) && lines.length) {
    slim.context_lines = lines.slice(0, 20).map((line) => String(line || "").slice(0, 300)).filter(Boolean);
  }
  return slim;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin") || "";
  const corsHeaders = getCorsHeaders(origin);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405, corsHeaders);
  }

  const sourceIp = clientIp(request);
  if (!await checkRateLimit(sourceIp)) {
    return jsonResponse({ ok: false, error: "Too many requests. Please wait a moment and try again." }, 429, corsHeaders);
  }
  const durableLimit = await enforceRateLimit(admin, "feedback-ip", sourceIp, 30, 3600);
  if (!durableLimit.allowed) {
    return jsonResponse({ ok: false, error: "Too many requests. Please wait a moment and try again." }, 429, corsHeaders);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400, corsHeaders);
  }

  const kind = normalizeKind(payload?.kind);
  const message = normalizeText(payload?.message, 5000);

  if (!message || message.length < 3) {
    return jsonResponse({ ok: false, error: "Feedback must be at least 3 characters." }, 400, corsHeaders);
  }

  if (kind === "issue" && isInstructionalClientMessage(message)) {
    return jsonResponse({ ok: true, ignored: true }, 200, corsHeaders);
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
    return jsonResponse({ ok: false, error: "Unable to store feedback right now." }, 500, corsHeaders);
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
        title: title || null,
        url: url || null,
        user_email: userEmail || null,
        button: String(reportContext?.button || reportContext?.last_click || "").slice(0, 160) || null,
        report_context: slimReportContextForNotification(reportContext),
      },
    });
  } catch (notifError) {
    // Non-critical — don't fail the main response if this insert fails.
    console.warn("Unable to mirror feedback into notification_events.", notifError);
  }

  return jsonResponse({ ok: true, submission: data }, 200, corsHeaders);
});
