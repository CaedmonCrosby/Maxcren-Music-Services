// @ts-nocheck
/**
 * Admin-only: send an inbox reply or new message via Resend, then store it.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";

const FROM_DIRECTORY = {
  "support@maxcren.com": "Maxcren Support <support@maxcren.com>",
  "hello@maxcren.com": "Maxcren <hello@maxcren.com>",
  "admin@maxcren.com": "Maxcren Admin <admin@maxcren.com>",
  "caedmon@maxcren.com": "Caedmon <caedmon@maxcren.com>",
};
const DEFAULT_FROM = FROM_DIRECTORY["support@maxcren.com"];

function corsHeadersFor(request) {
  const origin = String(request.headers.get("origin") || "");
  const allow = origin === "https://www.maxcren.com" ? origin : "https://maxcren.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

let currentRequest = null;
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(currentRequest), "Content-Type": "application/json" },
  });
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function extractEmail(raw) {
  const s = String(raw || "").trim();
  const angle = s.match(/<([^>]+)>/);
  const email = (angle ? angle[1] : s).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "";
  return email;
}

function parseEmailList(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || "").split(/[,;\n]+|\s+/);
  const emails = [];
  const seen = new Set();
  parts.forEach((part) => {
    const email = extractEmail(part).toLowerCase();
    if (!email || seen.has(email)) return;
    seen.add(email);
    emails.push(email);
  });
  return emails;
}

function normalizeMessageId(id) {
  return String(id || "").trim().replace(/^<|>$/g, "").toLowerCase();
}

function replySubject(subject) {
  const s = String(subject || "").trim() || "(no subject)";
  return /^re\s*:/i.test(s) ? s : `Re: ${s}`;
}

function textToHtml(text) {
  const blocks = String(text || "").trim().split(/\n{2,}/);
  return blocks
    .map((block) => `<p style="margin:0 0 12px;white-space:pre-wrap;">${escapeHtml(block)}</p>`)
    .join("");
}

async function isUserAdmin(admin, userId) {
  try {
    const { data: roleRow } = await admin
      .from("app_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    if (String(roleRow?.role || "").toLowerCase() === "admin") return true;
  } catch {
    /* ignore */
  }
  return false;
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
    return json({ ok: false, error: "Server misconfigured." }, 500);
  }
  if (!resendApiKey) {
    return json({ ok: false, error: "RESEND_API_KEY is not set." }, 500);
  }

  const jwt = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!jwt) return json({ ok: false, error: "Unauthorized." }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user) {
    return json({ ok: false, error: "Unauthorized. Sign in again and retry." }, 401);
  }
  if (!(await isUserAdmin(admin, userData.user.id))) {
    return json({ ok: false, error: "Admin only." }, 403);
  }

  const body = await request.json().catch(() => ({}));
  const replyText = String(body.body_text || body.body || "").trim();
  const parentId = body.parent_id != null ? Number(body.parent_id) : null;
  const fromKey = extractEmail(body.from).toLowerCase();
  const fromFormatted = FROM_DIRECTORY[fromKey] || DEFAULT_FROM;
  const fromAddress = extractEmail(fromFormatted);
  let toAddresses = parseEmailList(body.to);
  let subject = String(body.subject || "").trim();
  let threadKey = String(body.thread_key || "").trim();
  let inReplyTo = String(body.in_reply_to || "").trim();

  if (!replyText) {
    return json({ ok: false, error: "Write a message before sending." }, 200);
  }

  let quoted = "";
  let quotedFrom = "";
  let quotedAt = "";

  if (parentId) {
    const { data: parent, error: parentErr } = await admin
      .from("inbox_messages")
      .select("id, thread_key, message_id, from_address, to_address, subject, body_text, created_at")
      .eq("id", parentId)
      .maybeSingle();
    if (parentErr || !parent) {
      return json({ ok: false, error: "Could not find the message you are replying to." }, 200);
    }
    threadKey = parent.thread_key;
    inReplyTo = parent.message_id || inReplyTo;
    if (!toAddresses.length) {
      toAddresses = parseEmailList(parent.from_address || parent.to_address);
    }
    subject = subject || replySubject(parent.subject);
    quoted = String(parent.body_text || "").trim();
    quotedFrom = parent.from_address || "";
    quotedAt = parent.created_at || "";
  }

  if (!toAddresses.length) {
    return json({ ok: false, error: "Need at least one valid To address. Separate multiple addresses with a comma." }, 200);
  }
  if (!subject) {
    return json({ ok: false, error: "Need a subject." }, 200);
  }
  if (!threadKey) {
    threadKey = `out:${crypto.randomUUID()}`;
  }

  const headers = {};
  if (inReplyTo) {
    const mid = inReplyTo.includes("<") ? inReplyTo : `<${inReplyTo}>`;
    headers["In-Reply-To"] = mid;
    headers["References"] = mid;
  }

  const html = `
    <div style="font-family:Inter,system-ui,sans-serif;font-size:15px;line-height:1.55;color:#111;">
      ${textToHtml(replyText)}
      ${quoted ? `<div style="margin-top:20px;padding-left:12px;border-left:2px solid #ccc;color:#555;">
        <p style="margin:0 0 8px;">On ${escapeHtml(quotedAt || "an earlier message")}, ${escapeHtml(quotedFrom || "they")} wrote:</p>
        <pre style="margin:0;white-space:pre-wrap;font-family:inherit;">${escapeHtml(quoted)}</pre>
      </div>` : ""}
    </div>
  `.trim();

  const sendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromFormatted,
      to: toAddresses,
      reply_to: fromAddress,
      subject,
      text: quoted
        ? `${replyText}\n\nOn ${quotedAt || "an earlier message"}, ${quotedFrom || "they"} wrote:\n${quoted}`
        : replyText,
      html,
      headers: Object.keys(headers).length ? headers : undefined,
    }),
  });

  const sendJson = await sendRes.json().catch(() => ({}));
  if (!sendRes.ok) {
    const detail = sendJson?.message || sendJson?.error || sendRes.statusText;
    return json({ ok: false, error: `Resend could not send: ${detail}` }, 200);
  }

  const sentId = sendJson?.id || null;
  const now = new Date().toISOString();

  const { data: stored, error: storeErr } = await admin
    .from("inbox_messages")
    .insert({
      direction: "out",
      thread_key: threadKey,
      resend_email_id: sentId,
      message_id: sentId ? `resend-out:${sentId}` : null,
      in_reply_to: inReplyTo || null,
      from_address: fromFormatted,
      to_address: toAddresses.join(", "),
      subject,
      body_text: replyText,
      body_html: html,
      attachments: [],
      sent_by: userData.user.id,
      read_at: now,
      created_at: now,
    })
    .select("id, thread_key, created_at")
    .maybeSingle();

  if (storeErr) {
    console.error("reply-inbox-email: store failed", storeErr.message);
    return json({
      ok: true,
      sent: true,
      stored: false,
      resend_id: sentId,
      warning: "Email sent, but it was not saved in the inbox list. Refresh and check Sent if needed.",
    });
  }

  return json({
    ok: true,
    sent: true,
    stored: true,
    resend_id: sentId,
    message: stored,
    thread_key: threadKey,
  });
});
