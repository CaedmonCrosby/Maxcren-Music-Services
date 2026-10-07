// @ts-nocheck
/**
 * Resend inbound / event webhook.
 *
 * Register in Resend Dashboard → Webhooks → Add webhook:
 *   URL: https://dqrrtrndszmeyggxvxfj.supabase.co/functions/v1/resend-webhook
 *   Events: email.received, email.opened, contact.updated
 *   and contact.topics.updated (list emails use the Resend topics below)
 *
 * After creating the webhook, copy the signing secret into Supabase secrets:
 *   RESEND_WEBHOOK_SECRET=whsec_...
 *
 * Optional secrets:
 *   RESEND_API_KEY   — fetch full received body/text for admin notifications
 *   ADMIN_EMAIL      — also email a short alert on email.received
 *   FROM_EMAIL       — sender for that alert (defaults via shared helper)
 *   SITE_URL         — links in admin alert (default https://maxcren.com)
 *   RESEND_NEWSLETTER_TOPIC_ID — overrides the "Newsletter" topic id
 *                      (default cbe75873-5348-47f9-9f87-9f56d819a3aa)
 *   RESEND_ARTICLES_TOPIC_ID   — overrides the "New articles" topic id
 *                      (default 05b31605-16db-4a41-8cff-163b9caf846b)
 *
 * Newsletter opt-out sync (see newsletter-optout.ts): a click on the hosted
 * {{{RESEND_UNSUBSCRIBE_URL}}} link fires contact.updated with
 * unsubscribed=true, and we set newsletter_subscriptions.subscribed and
 * articles to false. Opting out of one topic turns off only that list.
 *
 * JWT verification must be OFF for this function (Resend cannot send a Supabase JWT).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Webhook } from "https://esm.sh/svix@1.37.0";
import { resolveFromEmail, resolvePublicSiteUrl } from "./from-email.ts";
import { installOpenTracking } from "./tracking.ts";
import { installNewsletterOptOut } from "./newsletter-optout.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const webhookSecret = Deno.env.get("RESEND_WEBHOOK_SECRET") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const adminEmail = Deno.env.get("ADMIN_EMAIL") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const newsletterTopicId = (Deno.env.get("RESEND_NEWSLETTER_TOPIC_ID") || "cbe75873-5348-47f9-9f87-9f56d819a3aa").trim();
const articlesTopicId = (Deno.env.get("RESEND_ARTICLES_TOPIC_ID") || "05b31605-16db-4a41-8cff-163b9caf846b").trim();

const admin = createClient(supabaseUrl, serviceRoleKey);
const { ensureResendOpenTracking, handleEmailOpened } = installOpenTracking(admin, resendApiKey);
const { handleContactUpdated, handleContactTopicsUpdated } = installNewsletterOptOut(admin, { newsletterTopicId, articlesTopicId });

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function asString(value: unknown, max = 2000) {
  const s = String(value ?? "").trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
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

function extractBodyFromReceived(full: Record<string, unknown> | null) {
  if (!full || typeof full !== "object") {
    return { text: "", html: "", source: "none" as const };
  }
  // Resend may return the payload at the top level or nested under data.
  const root = (full.data && typeof full.data === "object" ? full.data : full) as Record<string, unknown>;
  const textRaw = asString(root.text ?? root.plain_text ?? root.body_text ?? "", 20000);
  const htmlRaw = asString(root.html ?? root.body_html ?? root.body ?? "", 50000);
  if (textRaw) return { text: textRaw, html: htmlRaw, source: "text" as const };
  if (htmlRaw) return { text: htmlToPlainText(htmlRaw), html: htmlRaw, source: "html" as const };
  return { text: "", html: "", source: "empty" as const };
}

function verifyResendWebhook(rawBody: string, headers: Headers) {
  if (!webhookSecret) {
    throw new Error("RESEND_WEBHOOK_SECRET is not configured.");
  }

  const wh = new Webhook(webhookSecret);
  const payload = wh.verify(rawBody, {
    "svix-id": headers.get("svix-id") || "",
    "svix-timestamp": headers.get("svix-timestamp") || "",
    "svix-signature": headers.get("svix-signature") || "",
  });
  return payload;
}

async function fetchReceivedEmail(emailId: string) {
  if (!resendApiKey || !emailId) {
    console.warn("resend-webhook: skip body fetch — missing RESEND_API_KEY or email_id", {
      hasKey: Boolean(resendApiKey),
      emailId: emailId || null,
    });
    return null;
  }
  try {
    // Official Received Email API (includes text + html).
    const url = `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        Accept: "application/json",
      },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn("resend-webhook: failed to fetch received email body", res.status, errText.slice(0, 300));
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn("resend-webhook: fetch received email error", err?.message || err);
    return null;
  }
}

async function notifyAdminEmail(summary: {
  from: string;
  to: string;
  subject: string;
  emailId: string;
  preview: string;
}) {
  if (!adminEmail || !resendApiKey) return;
  const html = `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
    <h2 style="margin:0 0 12px;color:#fff;">Inbound email received</h2>
    <p style="margin:0 0 8px;"><strong>From:</strong> ${escapeHtml(summary.from)}</p>
    <p style="margin:0 0 8px;"><strong>To:</strong> ${escapeHtml(summary.to)}</p>
    <p style="margin:0 0 8px;"><strong>Subject:</strong> ${escapeHtml(summary.subject || "(no subject)")}</p>
    <p style="margin:12px 0 0;color:#94a3b8;white-space:pre-wrap;font-size:0.9rem;">${escapeHtml(summary.preview || "")}</p>
    <p style="margin:16px 0 0;font-size:0.82rem;color:#64748b;">Resend email id: ${escapeHtml(summary.emailId)}</p>
    <p style="margin:8px 0 0;"><a href="${siteUrl}/admin" style="color:#60a5fa;">Open Admin →</a></p>
  </div>`;

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: adminEmail,
      subject: `Inbound: ${summary.subject || "(no subject)"} — ${summary.from}`,
      html,
    }),
  }).catch((err) => console.warn("resend-webhook: admin alert email failed", err?.message || err));
}

function escapeHtml(value: string) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function handleEmailReceived(data: Record<string, unknown>) {
  const emailId = asString(data.email_id || data.id, 120);
  const from = asString(data.from, 500);
  const toList = Array.isArray(data.to) ? data.to.map((t) => asString(t, 200)).filter(Boolean) : [asString(data.to, 200)];
  const to = toList.join(", ");
  const subject = asString(data.subject, 500);
  const messageId = asString(data.message_id, 300);
  const attachments = Array.isArray(data.attachments) ? data.attachments : [];

  // Webhook metadata has no body — pull full content via Received Email API.
  const full = await fetchReceivedEmail(emailId);
  const extracted = extractBodyFromReceived(full);
  const textBody = asString(extracted.text, 12000);
  const preview = textBody
    ? textBody.replace(/\s+/g, " ").trim().slice(0, 800)
    : attachments.length
      ? `(no body text — ${attachments.length} attachment(s); subject: ${subject || "—"})`
      : resendApiKey
        ? `(no body text returned by Resend for this message; subject: ${subject || "—"})`
        : `(body not loaded — RESEND_API_KEY missing on resend-webhook; subject: ${subject || "—"})`;

  const payload = {
    kind: "inbound_email",
    type: "inbound_email",
    source: "resend-webhook",
    title: subject || "Inbound email",
    message: `Inbound from ${from || "unknown"}: ${subject || "(no subject)"}`,
    email: from,
    from,
    to,
    subject,
    email_id: emailId,
    message_id: messageId,
    attachment_count: attachments.length,
    attachments: attachments.slice(0, 20),
    preview,
    body_text: textBody || null,
    body_source: extracted.source,
    body_fetch_ok: Boolean(full),
    resend_created_at: data.created_at || null,
    received_for: data.received_for || null,
    page: "/admin",
    url: `${siteUrl}/admin`,
  };

  const { data: notifRow, error: notifErr } = await admin.from("notification_events").insert({
    channel: "feedback",
    delivery_status: "sent",
    payload,
    sent_at: new Date().toISOString(),
  }).select("id").maybeSingle();

  if (notifErr) {
    console.error("resend-webhook: notification_events insert failed", notifErr.message);
    throw notifErr;
  }

  await upsertInboxInbound({
    emailId,
    messageId,
    from,
    to,
    subject,
    textBody,
    attachments,
    notificationEventId: notifRow?.id || null,
    createdAt: data.created_at || new Date().toISOString(),
    inReplyTo: asString(data.in_reply_to || data.inReplyTo, 300),
  });

  await notifyAdminEmail({ from, to, subject, emailId, preview });
  return { ok: true, email_id: emailId };
}

function normalizeMessageId(id) {
  return String(id || "").trim().replace(/^<|>$/g, "").toLowerCase();
}

async function upsertInboxInbound({
  emailId,
  messageId,
  from,
  to,
  subject,
  textBody,
  attachments,
  notificationEventId,
  createdAt,
  inReplyTo,
}) {
  let threadKey = normalizeMessageId(messageId)
    || (emailId ? `resend:${emailId}` : `gen:${crypto.randomUUID()}`);

  const parentRef = normalizeMessageId(inReplyTo);
  if (parentRef) {
    const { data: byMsg } = await admin
      .from("inbox_messages")
      .select("thread_key")
      .ilike("message_id", `%${parentRef}%`)
      .limit(1)
      .maybeSingle();
    if (byMsg?.thread_key) {
      threadKey = byMsg.thread_key;
    } else {
      const { data: byKey } = await admin
        .from("inbox_messages")
        .select("thread_key")
        .eq("thread_key", parentRef)
        .limit(1)
        .maybeSingle();
      if (byKey?.thread_key) threadKey = byKey.thread_key;
      else threadKey = parentRef;
    }
  }

  const row = {
    direction: "in",
    thread_key: threadKey,
    resend_email_id: emailId || null,
    message_id: messageId || null,
    in_reply_to: inReplyTo || null,
    from_address: from || "unknown",
    to_address: to || "support@maxcren.com",
    subject: subject || null,
    body_text: textBody || null,
    attachments: Array.isArray(attachments) ? attachments.slice(0, 20) : [],
    notification_event_id: notificationEventId,
    created_at: createdAt || new Date().toISOString(),
  };

  const { error: insertErr } = await admin.from("inbox_messages").insert(row);
  if (insertErr && !/duplicate|unique/i.test(insertErr.message || "")) {
    console.warn("resend-webhook: inbox_messages insert failed", insertErr.message);
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed." }, 405);
  }

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: "Server misconfigured." }, 500);
  }

  const rawBody = await request.text();

  let event: Record<string, unknown>;
  try {
    event = verifyResendWebhook(rawBody, request.headers);
  } catch (err) {
    console.warn("resend-webhook: signature verification failed", err?.message || err);
    return jsonResponse({ ok: false, error: "Invalid webhook signature." }, 400);
  }

  const type = String(event?.type || "");
  const data = (event?.data && typeof event.data === "object" ? event.data : {}) as Record<string, unknown>;

  try {
    await ensureResendOpenTracking();

    if (type === "email.received") {
      const result = await handleEmailReceived(data);
      return jsonResponse({ ok: true, handled: type, ...result });
    }

    if (type === "email.opened") {
      const result = await handleEmailOpened(data, event.created_at);
      return jsonResponse({ ok: true, handled: type, ...result });
    }

    if (type === "contact.updated") {
      const result = await handleContactUpdated(data, event.created_at);
      return jsonResponse({ handled: type, ...result });
    }

    if (type === "contact.topics.updated") {
      const result = await handleContactTopicsUpdated(data, event.created_at);
      return jsonResponse({ handled: type, ...result });
    }

    // Acknowledge other events so Resend does not retry forever if subscribed later.
    console.log("resend-webhook: ignored event type", type);
    return jsonResponse({ ok: true, handled: false, type });
  } catch (err) {
    console.error("resend-webhook: handler error", err?.message || err);
    return jsonResponse({ ok: false, error: err?.message || "Handler failed." }, 500);
  }
});
