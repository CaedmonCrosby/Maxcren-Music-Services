// @ts-nocheck
// Saves the optional "what does this song mean" note from /order-confirmed
// and emails it to Caedmon. Deploy with the default JWT check: the browser
// always sends the anon key or the signed-in session.
import Stripe from "npm:stripe@16.12.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { clientIp, enforceRateLimit } from "../_shared/rate-limit.ts";
import { resolveFromEmail } from "../_shared/from-email.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const NOTE_TO = "caedmon@maxcren.com";
const NOTE_MAX = 2000;

const admin = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey)
  : null;
const stripe = stripeSecretKey ? new Stripe(stripeSecretKey) : null;

function corsHeaders(origin) {
  const allowed = origin === "https://maxcren.com"
    || origin === "https://www.maxcren.com"
    || /^https:\/\/[a-z0-9-]+\.maxcren-music-services\.pages\.dev$/.test(origin)
    || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
    ? origin
    : "https://maxcren.com";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isSessionId(value) {
  return /^cs_[A-Za-z0-9_]{8,200}$/.test(String(value || "").trim());
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

async function verifyTurnstile(token, ip) {
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      secret: turnstileSecret,
      response: token,
      remoteip: ip,
    }),
  });
  if (!response.ok) return false;
  const result = await response.json();
  return result?.success === true;
}

async function sendNoteEmail({ message, customerEmail, sessionId, requestId, category }) {
  const replyTo = isEmail(customerEmail) ? customerEmail.trim() : "";
  const subject = "A note about a new order";
  const lines = [
    replyTo ? `From: ${replyTo}` : "From: no email on the checkout",
    `Checkout: ${sessionId}`,
    requestId ? `Request: ${requestId}` : "",
    category ? `Service: ${category}` : "",
    "",
    message,
  ].filter((line) => line !== "");
  const text = lines.join("\n");
  const html = `<p>${escapeHtml(text).replace(/\n/g, "<br>")}</p>`;
  const payload = {
    from: fromEmail,
    to: [NOTE_TO],
    subject,
    text,
    html,
  };
  if (replyTo) payload.reply_to = replyTo;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("submit-order-note: Resend failed", response.status, detail.slice(0, 500));
    return false;
  }
  return true;
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin") || "";
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "I couldn't send that. Try again, or email me." }, 405, origin);
  }
  if (!admin || !stripe || !resendApiKey || !turnstileSecret) {
    console.error("submit-order-note: missing Stripe, Resend, Turnstile, or Supabase secrets.");
    return jsonResponse({ error: "The note form isn't available yet. Email me at caedmon@maxcren.com." }, 503, origin);
  }

  const ip = clientIp(request);
  const ipLimit = await enforceRateLimit(admin, "order-note-ip", ip, 5, 600);
  if (!ipLimit.allowed) {
    return jsonResponse({ error: "Too many notes from this connection. Email me instead." }, 429, origin);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: "I couldn't send that. Try again, or email me." }, 400, origin);
  }

  const sessionId = String(payload?.checkout_session_id || "").trim();
  const message = String(payload?.message || "").trim();
  const turnstileToken = String(payload?.turnstile_token || "").trim();
  if (!isSessionId(sessionId)) {
    return jsonResponse({ error: "I couldn't match that checkout. Use the link from the payment page, or email me." }, 400, origin);
  }
  if (!message) {
    return jsonResponse({ error: "Write a note first." }, 400, origin);
  }
  if (message.length > NOTE_MAX) {
    return jsonResponse({ error: "Keep the note under 2,000 characters." }, 400, origin);
  }
  if (!turnstileToken || turnstileToken.length > 2048) {
    return jsonResponse({ error: "The spam check failed. Try again." }, 400, origin);
  }

  const sessionLimit = await enforceRateLimit(admin, "order-note-session", sessionId, 5, 3600);
  if (!sessionLimit.allowed) {
    return jsonResponse({ error: "Too many notes from this connection. Email me instead." }, 429, origin);
  }

  const human = await verifyTurnstile(turnstileToken, ip);
  if (!human) {
    return jsonResponse({ error: "The spam check failed. Try again." }, 400, origin);
  }

  let checkout;
  try {
    checkout = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (error) {
    console.error("submit-order-note: Stripe retrieve failed", error?.message || error);
    return jsonResponse({ error: "I couldn't match that checkout. Use the link from the payment page, or email me." }, 400, origin);
  }
  if (checkout?.payment_status !== "paid") {
    return jsonResponse({ error: "I couldn't match that checkout. Use the link from the payment page, or email me." }, 400, origin);
  }

  const customerEmail = String(checkout.customer_details?.email || checkout.customer_email || "").trim();
  const requestIdRaw = String(checkout.metadata?.request_id || "").trim();
  const requestId = /^\d+$/.test(requestIdRaw) ? Number(requestIdRaw) : null;
  const category = String(checkout.metadata?.category || "").trim().slice(0, 40);

  const existing = await admin
    .from("order_song_notes")
    .select("id")
    .eq("checkout_session_id", sessionId)
    .maybeSingle();
  if (existing.error) {
    console.error("submit-order-note: lookup failed", existing.error.message);
    return jsonResponse({ error: "I couldn't send that. Try again, or email me." }, 500, origin);
  }
  if (existing.data?.id) {
    return jsonResponse({ ok: true, already_sent: true }, 200, origin);
  }

  const inserted = await admin
    .from("order_song_notes")
    .insert({
      checkout_session_id: sessionId,
      request_id: requestId,
      customer_email: isEmail(customerEmail) ? customerEmail : null,
      message,
    })
    .select("id")
    .single();
  if (inserted.error) {
    if (String(inserted.error.code || "") === "23505") {
      return jsonResponse({ ok: true, already_sent: true }, 200, origin);
    }
    console.error("submit-order-note: insert failed", inserted.error.message);
    return jsonResponse({ error: "I couldn't send that. Try again, or email me." }, 500, origin);
  }

  const sent = await sendNoteEmail({
    message,
    customerEmail,
    sessionId,
    requestId,
    category,
  });
  if (!sent) {
    await admin.from("order_song_notes").delete().eq("id", inserted.data.id);
    return jsonResponse({ error: "I couldn't send that. Try again, or email me." }, 502, origin);
  }

  return jsonResponse({ ok: true }, 200, origin);
});
