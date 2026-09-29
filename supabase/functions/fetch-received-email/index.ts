// @ts-nocheck
/**
 * Admin helper: fetch full body of a Resend received email by id,
 * and optionally patch the notification_events payload.
 *
 * Requires RESEND_API_KEY. Caller must be an authenticated admin (app_roles).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_ANON_KEY".replace("ANON", "PUBLISHABLE")) || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";

function corsHeadersFor(request: Request) {
  const origin = String(request.headers.get("origin") || "");
  const allow = origin === "https://www.maxcren.com" ? origin : "https://maxcren.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

let currentRequest: Request | null = null;

function json(body: Record<string, unknown>, status = 200) {
  const headers = corsHeadersFor(currentRequest || new Request("https://maxcren.com/"));
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

function htmlToPlainText(html: string) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<\/tr>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

async function isUserAdmin(admin: ReturnType<typeof createClient>, userId: string) {
  // Canonical role table used by the rest of the app
  try {
    const { data: roleRow } = await admin
      .from("app_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    if (String(roleRow?.role || "").toLowerCase() === "admin") return true;
  } catch {
    /* table may not exist in older envs */
  }

  return false;
}

function extractBodyFromResendPayload(full: Record<string, unknown>) {
  const root = (full?.data && typeof full.data === "object" ? full.data : full) as Record<string, unknown>;
  const textRaw = String(root?.text || root?.plain_text || root?.body_text || "").trim();
  const htmlRaw = String(root?.html || root?.body_html || root?.body || "").trim();
  const textBody = textRaw || (htmlRaw ? htmlToPlainText(htmlRaw) : "");
  return {
    root,
    textRaw,
    htmlRaw,
    textBody,
    preview: textBody
      ? textBody.replace(/\s+/g, " ").trim().slice(0, 800)
      : "(no body text on this message)",
  };
}

Deno.serve(async (request) => {
  currentRequest = request;
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeadersFor(request) });
  }
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed." }, 405);
  }
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ ok: false, error: "Server misconfigured (missing Supabase secrets)." }, 500);
  }
  if (!resendApiKey) {
    return json({ ok: false, error: "RESEND_API_KEY is not set on this function. Set the secret and redeploy fetch-received-email." }, 500);
  }

  const authHeader = request.headers.get("Authorization") || "";
  const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!jwt) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);

  // Validate user via service role (works even if ANON_KEY is missing on the function)
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user) {
    return json({ ok: false, error: "Unauthorized. Sign in again and retry." }, 401);
  }

  const isAdmin = await isUserAdmin(admin, userData.user.id);
  if (!isAdmin) {
    return json({ ok: false, error: "Admin only." }, 403);
  }

  const body = await request.json().catch(() => ({}));
  const emailId = String(body.email_id || "").trim();
  const notificationId = body.notification_id != null ? Number(body.notification_id) : null;

  if (!emailId) {
    return json({ ok: false, error: "email_id is required." }, 400);
  }

  // Official Received Email API
  const res = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
    {
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        Accept: "application/json",
      },
    },
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    let detail = errText.slice(0, 400) || res.statusText;
    try {
      const parsed = JSON.parse(errText);
      detail = parsed?.message || parsed?.error || detail;
    } catch {
      /* keep raw */
    }
    // Return 200 with ok:false so the browser client can read the message
    // (Supabase invoke hides non-2xx bodies as a generic FunctionsHttpError).
    return json({
      ok: false,
      error: `Resend could not return this message (${res.status}): ${detail}`,
      email_id: emailId,
      resend_status: res.status,
    }, 200);
  }

  const full = await res.json();
  const { root, textRaw, htmlRaw, textBody, preview } = extractBodyFromResendPayload(full);

  if (notificationId && Number.isFinite(notificationId)) {
    const { data: row } = await admin
      .from("notification_events")
      .select("id, payload")
      .eq("id", notificationId)
      .maybeSingle();

    if (row?.payload && typeof row.payload === "object") {
      const nextPayload = {
        ...row.payload,
        body_text: textBody || null,
        preview,
        body_source: textRaw ? "text" : htmlRaw ? "html" : "empty",
        body_fetch_ok: true,
      };
      await admin
        .from("notification_events")
        .update({ payload: nextPayload })
        .eq("id", notificationId);
    }
  }

  const { error: inboxErr } = await admin
    .from("inbox_messages")
    .update({
      body_text: textBody || null,
      body_html: htmlRaw || null,
    })
    .eq("resend_email_id", emailId);
  if (inboxErr) {
    console.warn("fetch-received-email: inbox body update failed", inboxErr.message);
  }

  return json({
    ok: true,
    email_id: emailId,
    body_text: textBody || null,
    preview,
    has_html: Boolean(htmlRaw),
    subject: root?.subject || null,
    from: root?.from || null,
  });
});
