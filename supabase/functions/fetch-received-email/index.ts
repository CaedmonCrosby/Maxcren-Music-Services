// @ts-nocheck
/**
 * Admin helper: fetch full body of a Resend received email by id,
 * and optionally patch the notification_events payload.
 *
 * Requires RESEND_API_KEY. Caller must be an authenticated admin.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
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

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed." }, 405);
  }
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return json({ ok: false, error: "Server misconfigured." }, 500);
  }
  if (!resendApiKey) {
    return json({ ok: false, error: "RESEND_API_KEY is not set on this function." }, 500);
  }

  const authHeader = request.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("is_admin, role")
    .eq("id", userData.user.id)
    .maybeSingle();

  const isAdmin = Boolean(profile?.is_admin || profile?.role === "admin");
  if (!isAdmin) {
    return json({ ok: false, error: "Admin only." }, 403);
  }

  const body = await request.json().catch(() => ({}));
  const emailId = String(body.email_id || "").trim();
  const notificationId = body.notification_id != null ? Number(body.notification_id) : null;

  if (!emailId) {
    return json({ ok: false, error: "email_id is required." }, 400);
  }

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
    return json({
      ok: false,
      error: `Resend API ${res.status}: ${errText.slice(0, 240) || res.statusText}`,
    }, 502);
  }

  const full = await res.json();
  const root = full?.data && typeof full.data === "object" ? full.data : full;
  const textRaw = String(root?.text || root?.plain_text || root?.body_text || "").trim();
  const htmlRaw = String(root?.html || root?.body_html || root?.body || "").trim();
  const textBody = textRaw || (htmlRaw ? htmlToPlainText(htmlRaw) : "");
  const preview = textBody
    ? textBody.replace(/\s+/g, " ").trim().slice(0, 800)
    : "(no body text on this message)";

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
