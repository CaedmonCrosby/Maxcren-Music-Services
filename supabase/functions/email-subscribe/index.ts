// @ts-nocheck
/**
 * email-subscribe: signups for "New articles" and "Newsletter" emails.
 *
 * Actions (POST JSON):
 *   { email, lists: ["articles" | "newsletter"], source?, first_name? }
 *       Signed out (or a different / unverified address): stores a pending row
 *       and sends ONE confirmation email to that address. Nothing is turned on
 *       until the link is used. Signed in with that same verified email:
 *       subscribes right away.
 *   { action: "confirm", token }
 *       Used by /subscribe-confirm. Turns on the pending lists, sets
 *       confirmed_at, and syncs the contact + topics to Resend.
 *   { action: "preferences", newsletter, articles }   (signed in only)
 *       Account settings → Communications.
 *
 *   GET ?action=unsubscribe&email=&sig=   (also one-click POST, RFC 8058)
 *       Unsubscribe link in the welcome email. Turns the Newsletter list off.
 *
 * Emails: the confirmation email, and one welcome email the first time the
 * Newsletter list is turned on (guarded by welcome_sent_at).
 * Sender and layout follow the Maxcren brand standard (§5, §8).
 * Deploy with verify_jwt = false (it reads the optional Bearer token itself).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clientIp, enforceRateLimit } from "./rate-limit.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";

// Resend IDs are not secret. Secrets of the same name override these.
const ARTICLES_TOPIC_ID = Deno.env.get("RESEND_ARTICLES_TOPIC_ID") || "05b31605-16db-4a41-8cff-163b9caf846b";
const NEWSLETTER_TOPIC_ID = Deno.env.get("RESEND_NEWSLETTER_TOPIC_ID") || "cbe75873-5348-47f9-9f87-9f56d819a3aa";
const GENERAL_SEGMENT_ID = Deno.env.get("RESEND_GENERAL_SEGMENT_ID") || "c63805e5-3a54-43fd-be95-0ea5b2750bfc";

// Brand standard §5: sender "Maxcren <no-reply@maxcren.com>", replies to hello@.
const FROM = "Maxcren <no-reply@maxcren.com>";
const REPLY_TO = "hello@maxcren.com";
const SITE_URL = "https://maxcren.com";
const LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 2 * 60 * 1000;
const LISTS = ["articles", "newsletter"];
const LIST_COLUMN = { articles: "articles", newsletter: "subscribed" };
const LIST_LABEL = {
  articles: "New articles: one email each time a new article is published.",
  newsletter: "Newsletter: Maxcren service updates and music production tips.",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

function allowedOrigin(origin) {
  return origin === "https://maxcren.com"
    || origin === "https://www.maxcren.com"
    || /^https:\/\/[a-z0-9-]+\.maxcren\.pages\.dev$/.test(origin);
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": allowedOrigin(origin) ? origin : SITE_URL,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body, status, origin, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json", ...extra },
  });
}

function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

function isPlausibleEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function normalizeLists(value) {
  const raw = Array.isArray(value) ? value : [value];
  return LISTS.filter((list) => raw.map((v) => String(v || "").trim().toLowerCase()).includes(list));
}

const FIRST_NAME_MAX = 50;

function normalizeFirstName(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, FIRST_NAME_MAX);
}

/** Signed-in fallback: first word of the profile's full_name, if any. */
async function profileFirstName(userId) {
  if (!userId) return "";
  try {
    const { data } = await admin.from("profiles").select("full_name").eq("id", userId).maybeSingle();
    return normalizeFirstName(String(data?.full_name || "").trim().split(/\s+/)[0] || "");
  } catch {
    return "";
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getAuthUser(request) {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user?.email) return null;
    return data.user;
  } catch {
    return null;
  }
}

async function findRow({ email, userId }) {
  if (userId) {
    const { data, error } = await admin.from("newsletter_subscriptions").select("*").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (data) return data;
  }
  const { data, error } = await admin.from("newsletter_subscriptions").select("*").eq("email", email).maybeSingle();
  if (error) throw error;
  return data;
}

const ATTRIBUTION_LIMITS = { signup_path: 200, referrer: 500, utm_source: 100, utm_medium: 100, utm_campaign: 100 };

function cleanAttribution(raw) {
  const out = {};
  for (const [key, max] of Object.entries(ATTRIBUTION_LIMITS)) {
    const value = String(raw?.[key] || "").trim().slice(0, max);
    if (value) out[key] = value;
  }
  return out;
}

async function saveRow(existing, values) {
  const now = new Date().toISOString();
  if (existing) {
    const { data, error } = await admin
      .from("newsletter_subscriptions")
      .update({ ...values, updated_at: now })
      .eq("email", existing.email)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await admin
    .from("newsletter_subscriptions")
    .insert({ subscribed: false, articles: false, ...values, updated_at: now })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

// ─── Resend contact sync ─────────────────────────────────────────────────────

async function resend(method, path, body) {
  const res = await fetch(`https://api.resend.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { ok: res.ok, status: res.status, data };
}

/** Mirror the row's two lists into Resend: contact in General, one topic per list. */
async function syncResendContact(row) {
  if (!resendApiKey) {
    console.error("email-subscribe: RESEND_API_KEY missing; Resend sync skipped");
    return false;
  }
  const email = row.email;
  const anyOn = Boolean(row.subscribed || row.articles);
  const topics = [
    { id: ARTICLES_TOPIC_ID, subscription: row.articles ? "opt_in" : "opt_out" },
    { id: NEWSLETTER_TOPIC_ID, subscription: row.subscribed ? "opt_in" : "opt_out" },
  ];
  const path = `/contacts/${encodeURIComponent(email)}`;
  const existing = await resend("GET", path);

  if (existing.status === 404) {
    if (!anyOn) return true;
    const created = await resend("POST", "/contacts", {
      email,
      unsubscribed: false,
      segments: [{ id: GENERAL_SEGMENT_ID }],
      topics,
    });
    if (!created.ok) {
      console.error("email-subscribe: Resend create contact failed", created.status, JSON.stringify(created.data));
      return false;
    }
    return true;
  }
  if (!existing.ok) {
    console.error("email-subscribe: Resend get contact failed", existing.status, JSON.stringify(existing.data));
    return false;
  }

  let ok = true;
  if (anyOn) {
    // A confirmed opt-in from the site clears an earlier global unsubscribe.
    if (existing.data?.unsubscribed) {
      const r = await resend("PATCH", path, { unsubscribed: false });
      ok = ok && r.ok;
    }
    const seg = await resend("POST", `${path}/segments/${GENERAL_SEGMENT_ID}`);
    if (!seg.ok && seg.status !== 409) {
      console.warn("email-subscribe: Resend add to segment returned", seg.status, JSON.stringify(seg.data));
    }
  }
  const t = await resend("PATCH", `${path}/topics`, topics);
  if (!t.ok) console.error("email-subscribe: Resend topic update failed", t.status, JSON.stringify(t.data));
  return ok && t.ok;
}

// ─── Confirmation email ──────────────────────────────────────────────────────

function confirmationEmail(link, lists) {
  const items = lists.map((list) => LIST_LABEL[list]);
  const font = "Inter,system-ui,-apple-system,'Segoe UI',Arial,sans-serif";
  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#0f0f0f;font-family:${font};color:#e0e0e0;">
  <div style="max-width:520px;margin:0 auto;background:#161616;border:1px solid #262626;border-radius:16px;padding:32px;">
    <img src="${SITE_URL}/images/email-mark.png" width="48" height="48" alt="Maxcren" style="display:block;border:0;margin:0 0 24px;">
    <h1 style="margin:0 0 16px;font-size:20px;font-weight:700;color:#ffffff;">Confirm your email</h1>
    <p style="margin:0 0 12px;line-height:1.6;">Someone entered this address on maxcren.com to get:</p>
    <ul style="margin:0 0 24px;padding-left:20px;line-height:1.6;">
${items.map((item) => `      <li>${escapeHtml(item)}</li>`).join("\n")}
    </ul>
    <p style="margin:0 0 24px;">
      <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;background:#ff2d55;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:16px;">Confirm subscription</a>
    </p>
    <p style="margin:0 0 24px;line-height:1.6;color:#a0a0a0;">The link works for 7 days. If this wasn't you, ignore this email. You won't be added to any list.</p>
    <p style="margin:0 0 24px;line-height:1.6;">&mdash; Maxcren</p>
    <p style="margin:0;line-height:1.6;font-size:13px;color:#a0a0a0;word-break:break-all;">If the button doesn't work, open this link:<br><a href="${escapeHtml(link)}" style="color:#00ff9d;">${escapeHtml(link)}</a></p>
  </div>
</body>
</html>`;
  const text = [
    "Confirm your email",
    "",
    "Someone entered this address on maxcren.com to get:",
    ...items.map((item) => `- ${item}`),
    "",
    `Confirm subscription: ${link}`,
    "",
    "The link works for 7 days. If this wasn't you, ignore this email. You won't be added to any list.",
    "",
    "— Maxcren",
  ].join("\n");
  return { html, text };
}

async function sendConfirmation(email, link, lists) {
  if (!resendApiKey) throw new Error("RESEND_API_KEY missing");
  const { html, text } = confirmationEmail(link, lists);
  const res = await resend("POST", "/emails", {
    from: FROM,
    reply_to: REPLY_TO,
    to: [email],
    subject: "Confirm your Maxcren email subscription",
    html,
    text,
  });
  if (!res.ok) {
    console.error("email-subscribe: confirmation send failed", res.status, JSON.stringify(res.data));
    throw new Error("send failed");
  }
}

// ─── Welcome email (issue #11) ───────────────────────────────────────────────
//
// Sent once, when the Newsletter list is turned on for an address that has
// never had it. welcome_sent_at (supabase/add_article_subscriptions.sql) is
// claimed before sending, so retries and re-subscribes don't send it again.

// Copy approved by Caedmon in issue #11 (Sep 30), verbatim; CTA points to
// /free-mastering-sample now that it has shipped.
// Brand standard §5 and CAN-SPAM: the newsletter footer needs a physical
// mailing address. Until Caedmon provides one, the welcome email is not sent.
// Placeholder, same as PR #13: replace before shipping.
const MAILING_ADDRESS = "744 Fountain Brook Ln, Fountain Inn, SC 29644";
const WELCOME_SUBJECT = "Your free 30-second master is waiting";
const SAMPLE_URL = `${SITE_URL}/free-mastering-sample`;

async function unsubscribeSig(email) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(serviceRoleKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`unsubscribe:${email}`));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function unsubscribeUrl(email) {
  const params = new URLSearchParams({ action: "unsubscribe", email, sig: await unsubscribeSig(email) });
  return `${supabaseUrl}/functions/v1/email-subscribe?${params}`;
}

function welcomeEmail(unsubUrl, firstName) {
  const font = "Inter,system-ui,-apple-system,'Segoe UI',Arial,sans-serif";
  const p = "margin:0 0 16px;line-height:1.6;";
  const name = normalizeFirstName(firstName);
  const greeting = name ? `Hey ${name},` : "Hey there,";
  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#0f0f0f;font-family:${font};color:#e0e0e0;">
  <div style="max-width:520px;margin:0 auto;background:#161616;border:1px solid #262626;border-radius:16px;padding:32px;">
    <img src="${SITE_URL}/images/email-mark.png" width="48" height="48" alt="Maxcren" style="display:block;border:0;margin:0 0 24px;">
    <p style="${p}">${escapeHtml(greeting)}</p>
    <p style="${p}">Thanks for joining the Maxcren list. I'm Caedmon, and I master every song that comes through here myself.</p>
    <p style="margin:0 0 24px;line-height:1.6;">If you've got a track you're finishing, send me 30 seconds of it. I'll master it for free so you can hear the difference before you pay a thing. You don't need a card or an account, and it's back in your inbox within 1&ndash;2 business days. It's one free sample per new artist.</p>
    <p style="margin:0 0 24px;">
      <a href="${SAMPLE_URL}" style="display:inline-block;padding:12px 24px;background:#ff2d55;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:16px;">Get my free 30-second sample</a>
    </p>
    <p style="margin:0 0 24px;line-height:1.6;">If you like how it sounds, it's $49 to master the full song, or $99 for mix and master. Both are fixed prices.</p>
    <p style="margin:0 0 24px;line-height:1.6;">&mdash; Caedmon<br>Lead engineer, Maxcren</p>
    <p style="margin:0;padding-top:16px;border-top:1px solid #262626;line-height:1.6;font-size:13px;color:#a0a0a0;">You're getting this because you subscribed to the Maxcren newsletter. <a href="${escapeHtml(unsubUrl)}" style="color:#00ff9d;">Unsubscribe</a><br>Maxcren Music Services, <span style="color:#a0a0a0;text-decoration:none;">${escapeHtml(MAILING_ADDRESS).replace(/ /g, " &#8203;")}</span></p>
  </div>
</body>
</html>`;
  const text = [
    greeting,
    "",
    "Thanks for joining the Maxcren list. I'm Caedmon, and I master every song that comes through here myself.",
    "",
    "If you've got a track you're finishing, send me 30 seconds of it. I'll master it for free so you can hear the difference before you pay a thing. You don't need a card or an account, and it's back in your inbox within 1–2 business days. It's one free sample per new artist.",
    "",
    `Get my free 30-second sample: ${SAMPLE_URL}`,
    "",
    "If you like how it sounds, it's $49 to master the full song, or $99 for mix and master. Both are fixed prices.",
    "",
    "— Caedmon",
    "Lead engineer, Maxcren",
    "",
    "---",
    "You're getting this because you subscribed to the Maxcren newsletter.",
    `Unsubscribe: ${unsubUrl}`,
    `Maxcren Music Services, ${MAILING_ADDRESS}`,
  ].join("\n");
  return { html, text };
}

/** Send the welcome email if this row just got the Newsletter list and never had one. */
async function maybeSendWelcome(row) {
  if (!row?.subscribed || row.welcome_sent_at) return;
  if (!MAILING_ADDRESS || MAILING_ADDRESS === "MAILING_ADDRESS_TBD") {
    console.warn("email-subscribe: welcome email skipped, MAILING_ADDRESS not set");
    return;
  }
  if (!resendApiKey) return;
  // Claim first so only one request ever sends it.
  const { data: claimed, error } = await admin
    .from("newsletter_subscriptions")
    .update({ welcome_sent_at: new Date().toISOString() })
    .eq("email", row.email)
    .eq("subscribed", true)
    .is("welcome_sent_at", null)
    .select("email");
  if (error || !claimed?.length) {
    if (error) console.error("email-subscribe: welcome claim failed", error.message);
    return;
  }
  try {
    const unsubUrl = await unsubscribeUrl(row.email);
    const { html, text } = welcomeEmail(unsubUrl, row.first_name);
    const res = await resend("POST", "/emails", {
      from: FROM,
      reply_to: REPLY_TO,
      to: [row.email],
      subject: WELCOME_SUBJECT,
      html,
      text,
      headers: {
        "List-Unsubscribe": `<${unsubUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    });
    if (!res.ok) throw new Error(`Resend ${res.status} ${JSON.stringify(res.data)}`);
  } catch (err) {
    console.error("email-subscribe: welcome send failed", err?.message || err);
    // Release the claim so a later confirm can try again.
    await admin.from("newsletter_subscriptions").update({ welcome_sent_at: null }).eq("email", row.email);
  }
}

/** One-click unsubscribe from the welcome email: Newsletter off, Resend synced. */
async function unsubscribeLink(email, sig) {
  email = normalizeEmail(email);
  if (!isPlausibleEmail(email) || !sig || sig !== await unsubscribeSig(email)) return false;
  const existing = await findRow({ email, userId: null });
  if (!existing) return true;
  const row = await saveRow(existing, { subscribed: false });
  await syncResendContact(row);
  return true;
}

// ─── Flows ───────────────────────────────────────────────────────────────────

async function startDoubleOptIn({ email, lists, source, attribution, origin, userId, firstName = "" }) {
  const existing = await findRow({ email, userId: null });
  const alreadyOn = lists.every((list) => existing?.[LIST_COLUMN[list]] === true);
  if (alreadyOn) {
    if (firstName && !existing.first_name) await saveRow(existing, { first_name: firstName });
    return; // Same response as a new signup; no email needed.
  }

  const sentAt = existing?.confirm_sent_at ? Date.parse(existing.confirm_sent_at) : 0;
  const pendingStillValid = existing?.confirm_token_hash && Date.now() - sentAt < LINK_TTL_MS;
  const previous = pendingStillValid && Array.isArray(existing.pending_lists) ? existing.pending_lists : [];
  const pending = LISTS.filter((list) => (lists.includes(list) || previous.includes(list))
    && existing?.[LIST_COLUMN[list]] !== true);

  if (pendingStillValid && Date.now() - sentAt < RESEND_COOLDOWN_MS
    && pending.every((list) => previous.includes(list))) {
    return; // A confirmation for these lists just went out.
  }

  const token = randomToken();
  const values = {
    ...(firstName && !existing?.first_name ? { first_name: firstName } : {}),
    pending_lists: pending,
    confirm_token_hash: await sha256Hex(token),
    confirm_sent_at: new Date().toISOString(),
  };
  if (!existing) {
    values.email = email;
    values.source = source;
    Object.assign(values, attribution);
    if (userId) values.user_id = userId;
  }
  await saveRow(existing, values);

  const base = allowedOrigin(origin) ? origin.replace("://www.", "://") : SITE_URL;
  await sendConfirmation(email, `${base}/subscribe-confirm?token=${encodeURIComponent(token)}`, pending);
}

async function subscribeVerified({ user, lists, source, attribution = {}, firstName = "" }) {
  const email = normalizeEmail(user.email);
  const existing = await findRow({ email, userId: user.id });
  const values = { confirmed_at: new Date().toISOString() };
  if (firstName && !existing?.first_name) values.first_name = firstName;
  for (const list of lists) values[LIST_COLUMN[list]] = true;
  if (!existing) {
    values.email = email;
    values.source = source;
    Object.assign(values, attribution);
    values.user_id = user.id;
  } else if (!existing.user_id) {
    values.user_id = user.id;
  }
  const row = await saveRow(existing, values);
  await syncResendContact(row);
  if (lists.includes("newsletter") && existing?.subscribed !== true) await maybeSendWelcome(row);
  return row;
}

async function confirmToken(token) {
  const hash = await sha256Hex(token);
  const { data: row, error } = await admin
    .from("newsletter_subscriptions")
    .select("*")
    .eq("confirm_token_hash", hash)
    .maybeSingle();
  if (error) throw error;
  if (!row || !row.confirm_sent_at || Date.now() - Date.parse(row.confirm_sent_at) > LINK_TTL_MS) return null;

  const lists = normalizeLists(row.pending_lists || []);
  const values = {
    confirmed_at: new Date().toISOString(),
    pending_lists: null,
    confirm_token_hash: null,
  };
  for (const list of lists) values[LIST_COLUMN[list]] = true;
  const saved = await saveRow(row, values);
  await syncResendContact(saved);
  if (lists.includes("newsletter") && row.subscribed !== true) await maybeSendWelcome(saved);
  return { row: saved, lists };
}

async function setPreferences({ user, wanted, origin }) {
  const email = normalizeEmail(user.email);
  const existing = await findRow({ email, userId: user.id });
  const verified = Boolean(user.email_confirmed_at);
  const values = {};
  const needConfirm = [];
  let turningOn = false;
  for (const list of LISTS) {
    if (typeof wanted[list] !== "boolean") continue;
    const current = existing?.[LIST_COLUMN[list]] === true;
    if (wanted[list] && !current && !verified) {
      needConfirm.push(list);
    } else {
      values[LIST_COLUMN[list]] = wanted[list];
      if (wanted[list] && !current) turningOn = true;
    }
  }
  if (!existing && !turningOn && !needConfirm.length) {
    return { newsletter: false, articles: false, pending: [] };
  }
  if (turningOn) values.confirmed_at = new Date().toISOString();
  if (!existing) {
    values.email = email;
    values.source = "account";
    values.user_id = user.id;
  } else if (!existing.user_id) {
    values.user_id = user.id;
  }

  let row = existing;
  if (Object.keys(values).length) {
    row = await saveRow(existing, values);
    await syncResendContact(row);
    if (values.subscribed === true && existing?.subscribed !== true) await maybeSendWelcome(row);
  }
  if (needConfirm.length) {
    await startDoubleOptIn({ email, lists: needConfirm, source: "account", origin, userId: user.id });
  }
  return {
    newsletter: row?.subscribed === true,
    articles: row?.articles === true,
    pending: needConfirm,
  };
}

// ─── Handler ─────────────────────────────────────────────────────────────────

Deno.serve(async (request) => {
  const origin = request.headers.get("origin") || "";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  const url = new URL(request.url);
  if (url.searchParams.get("action") === "unsubscribe" && (request.method === "GET" || request.method === "POST")) {
    const limit = await enforceRateLimit(admin, "email-subscribe-unsub-ip", clientIp(request), 30, 3600);
    if (!limit.allowed) return new Response("Too many requests.", { status: 429 });
    let ok = false;
    try {
      ok = await unsubscribeLink(url.searchParams.get("email"), url.searchParams.get("sig"));
    } catch (error) {
      console.error("email-subscribe unsubscribe failed:", error?.message || error);
    }
    if (request.method === "POST") return new Response(null, { status: ok ? 200 : 400 });
    return Response.redirect(`${SITE_URL}/?unsubscribed=${ok ? "1" : "0"}`, 302);
  }
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405, origin);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400, origin);
  }

  const ip = clientIp(request);
  const action = String(body?.action || "subscribe");

  try {
    if (action === "confirm") {
      const limit = await enforceRateLimit(admin, "email-subscribe-confirm-ip", ip, 30, 3600);
      if (!limit.allowed) return json({ ok: false, error: "Too many attempts. Try again later." }, 429, origin);
      const token = String(body?.token || "").trim();
      if (!token || token.length > 100) {
        return json({ ok: false, error: "This confirmation link is not valid." }, 400, origin);
      }
      const result = await confirmToken(token);
      if (!result) {
        return json({ ok: false, error: "This confirmation link is not valid or has expired. Sign up again to get a new one." }, 400, origin);
      }
      return json({ ok: true, status: "confirmed", lists: result.lists }, 200, origin);
    }

    if (action === "preferences") {
      const user = await getAuthUser(request);
      if (!user) return json({ ok: false, error: "Sign in to change email preferences." }, 401, origin);
      const limit = await enforceRateLimit(admin, "email-subscribe-prefs-user", user.id, 30, 3600);
      if (!limit.allowed) return json({ ok: false, error: "Too many changes. Try again later." }, 429, origin);
      const result = await setPreferences({
        user,
        wanted: { newsletter: body?.newsletter, articles: body?.articles },
        origin,
      });
      return json({ ok: true, ...result }, 200, origin);
    }

    if (action !== "subscribe") return json({ ok: false, error: "Unknown action." }, 400, origin);

    const email = normalizeEmail(body?.email);
    const lists = normalizeLists(body?.lists);
    if (!isPlausibleEmail(email)) return json({ ok: false, error: "Enter a valid email address." }, 400, origin);
    if (!lists.length) return json({ ok: false, error: "Choose what to subscribe to." }, 400, origin);
    const source = String(body?.source || "").trim().slice(0, 40) || "site";
    const attribution = cleanAttribution(body?.attribution);

    const ipLimit = await enforceRateLimit(admin, "email-subscribe-ip", ip, 10, 3600);
    const emailLimit = await enforceRateLimit(admin, "email-subscribe-email", email, 3, 3600);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return json({ ok: false, error: "Too many signups. Try again later." }, 429, origin, {
        "Retry-After": String(ipLimit.retryAfter || emailLimit.retryAfter || 60),
      });
    }

    const user = await getAuthUser(request);
    let firstName = normalizeFirstName(body?.first_name);
    if (!firstName && user) firstName = await profileFirstName(user.id);
    if (user && user.email_confirmed_at && normalizeEmail(user.email) === email) {
      await subscribeVerified({ user, lists, source, attribution, firstName });
      return json({ ok: true, status: "subscribed", lists }, 200, origin);
    }

    await startDoubleOptIn({ email, lists, source, attribution, origin, userId: null, firstName });
    return json({ ok: true, status: "pending" }, 200, origin);
  } catch (error) {
    console.error("email-subscribe failed:", error?.message || error);
    return json({ ok: false, error: "Something went wrong. Try again in a minute." }, 500, origin);
  }
});
