// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "./from-email.ts";
import { clientIp, enforceRateLimit } from "./rate-limit.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const adminEmail = Deno.env.get("ADMIN_EMAIL") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const X_PIXEL_ID = "qz6hq";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_TRACK_EXT = new Set(["mp3", "wav", "aiff", "aif", "flac", "m4a", "mp4"]);
const SIGNED_PATH_RE = /^tracks\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i;

const admin = createClient(supabaseUrl, serviceRoleKey);

function cleanConversionId(value: unknown): string {
  const id = String(value || "").trim();
  if (!id || id.length > 80) return "";
  if (!/^[A-Za-z0-9-]+$/.test(id)) return "";
  return id;
}

function cleanTwclid(value: unknown): string {
  const id = String(value || "").trim();
  if (!id || id.length > 255) return "";
  if (!/^[A-Za-z0-9._~%-]+$/.test(id)) return "";
  return id;
}

function eventSourceUrl(value: unknown, fallback: string): string {
  const raw = String(value || "").trim();
  const candidate = raw || fallback;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("bad protocol");
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.origin + url.pathname;
  } catch {
    try {
      const url = new URL(fallback);
      url.search = "";
      url.hash = "";
      return url.origin + url.pathname;
    } catch {
      return "";
    }
  }
}

// Web conversions: POST https://ads-api.x.com/12/measurement/conversions/{pixel_id}
// Auth for an Events Manager token is the X-Pixel-Token header
// (docs.x.com/x-ads-api/measurement/gtm-server-side.md).
// The web conversions example uses conversion_time as ISO 8601
// (docs.x.com/x-ads-api/measurement/web-conversions.md).
async function sendXWebConversion(input: {
  consent: boolean;
  twclid: string;
  conversionId: string;
  eventSourceUrl: string;
}) {
  const token = String(Deno.env.get("X_PIXEL_TOKEN") || "").trim();
  const eventId = String(Deno.env.get("X_CONVERSION_EVENT_ID") || "").trim();
  if (!token || !eventId || input.consent !== true) return;
  const twclid = String(input.twclid || "").trim();
  const conversionId = String(input.conversionId || "").trim();
  if (!twclid || !conversionId) {
    console.warn("X conversion skipped: missing twclid or conversion id");
    return;
  }
  const res = await fetch(`https://ads-api.x.com/12/measurement/conversions/${X_PIXEL_ID}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Pixel-Token": token,
    },
    body: JSON.stringify({
      conversions: [{
        conversion_time: new Date().toISOString(),
        event_id: eventId,
        event_source_url: input.eventSourceUrl,
        conversion_id: conversionId,
        identifiers: [{ twclid }],
      }],
    }),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.warn("X conversion API failed:", res.status, detail.slice(0, 200));
  }
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await request.json();
    const ip = clientIp(request);

    if (String(body.action || "") === "signed-upload") {
      const uploadLimit = await enforceRateLimit(admin, "preview-upload", ip, 20, 3600);
      if (!uploadLimit.allowed) {
        return new Response(JSON.stringify({ ok: false, error: "Too many uploads. Try again later." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": String(uploadLimit.retryAfter || 60) },
        });
      }
      const filename = String(body.filename || "track");
      const ext = (filename.split(".").pop() || "wav").toLowerCase().replace(/[^a-z0-9]/g, "") || "wav";
      if (!ALLOWED_TRACK_EXT.has(ext)) {
        return new Response(JSON.stringify({ ok: false, error: "Unsupported audio file type." }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const trackPath = `tracks/${crypto.randomUUID()}.${ext}`;
      const { data, error } = await admin.storage.from("preview-tracks").createSignedUploadUrl(trackPath);
      if (error || !data?.signedUrl) {
        throw new Error(error?.message || "Could not create upload URL.");
      }
      return new Response(JSON.stringify({
        ok: true,
        path: trackPath,
        token: data.token,
        signedUrl: data.signedUrl,
      }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.name || "").trim().replace(/\s+/g, " ");
    // Notes removed from the public free-preview form; still accept empty for legacy callers.
    const notes = String(body.notes || "").trim();
    const trackPath = String(body.track_path || "").trim();
    if (trackPath && !SIGNED_PATH_RE.test(trackPath)) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid track path." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!email || !email.includes("@")) {
      return new Response(JSON.stringify({ ok: false, error: "Valid email required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!name || name.length < 2) {
      return new Response(JSON.stringify({ ok: false, error: "Name or artist name is required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (name.length > 80) {
      return new Response(JSON.stringify({ ok: false, error: "Name is too long (max 80 characters)." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const demoConsent = Boolean(body.demo_consent);
    const sourcePageRaw = String(body.source_page || "").trim();
    const sourcePage = sourcePageRaw.includes("free-mastering-sample")
      ? "/free-mastering-sample#free-preview-form"
      : (sourcePageRaw.includes("mixing-mastering")
        ? "/mixing-mastering#free-preview-form"
        : "/free-mastering-sample#free-preview-form");

    const attribution = body.attribution || {};
    const clip = (value, max) => String(value || "").trim().slice(0, max) || null;

    // One free preview per artist; exclude artists who already booked.
    const { data: priorPreview, error: priorPreviewErr } = await admin
      .from("preview_submissions")
      .select("id, status")
      .ilike("email", email)
      .neq("status", "cancelled")
      .limit(1)
      .maybeSingle();
    if (priorPreviewErr) throw priorPreviewErr;
    if (priorPreview?.id) {
      return new Response(JSON.stringify({
        ok: false,
        error: "You've already used your free mastering sample. Book a full master on the mixing & mastering page, or email support@maxcren.com if you need an exception.",
      }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: priorBooking, error: priorBookingErr } = await admin
      .from("service_requests")
      .select("id, status")
      .ilike("contact_email", email)
      .not("status", "in", "(cancelled,pending_payment)")
      .limit(1)
      .maybeSingle();
    if (priorBookingErr) {
      // contact_email may be missing on older schemas — skip booking check rather than hard-fail.
      console.warn("service_requests eligibility check skipped:", priorBookingErr.message);
    } else if (priorBooking?.id) {
      return new Response(JSON.stringify({
        ok: false,
        error: "This email already has a Maxcren booking, so the free mastering sample is for new artists only. Email hello@maxcren.com if you need an exception.",
      }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ipLimit = await enforceRateLimit(admin, "preview-submit-ip", ip, 8, 3600);
    const emailLimit = await enforceRateLimit(admin, "preview-submit-email", email, 8, 3600);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return new Response(JSON.stringify({ ok: false, error: "Too many sample requests. Try again later." }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": String(ipLimit.retryAfter || emailLimit.retryAfter || 60) },
      });
    }

    const firstName = name.split(/\s+/).filter(Boolean)[0] || name;

    const { data: row, error: insertErr } = await admin
      .from("preview_submissions")
      .insert({
        email,
        name,
        client_notes: notes || null,
        track_path: trackPath || null,
        status: "pending",
        demo_consent: demoConsent,
        source_page: sourcePage,
        referrer: clip(attribution.referrer, 500),
        utm_source: clip(attribution.utm_source, 100),
        utm_medium: clip(attribution.utm_medium, 100),
        utm_campaign: clip(attribution.utm_campaign, 100),
      })
      .select("id, access_token")
      .single();

    if (insertErr) throw insertErr;

    const conversionId = String(row.id || cleanConversionId(body.conversion_id) || "");
    const adsConsent = body.consent === true && body.eligible === true;
    try {
      await sendXWebConversion({
        consent: adsConsent,
        twclid: adsConsent ? cleanTwclid(attribution.twclid) : "",
        conversionId,
        eventSourceUrl: eventSourceUrl(body.event_source_url, `${siteUrl}${sourcePage.split("#")[0]}`),
      });
    } catch (xErr) {
      console.warn("X conversion API failed:", xErr && xErr.message ? xErr.message : xErr);
    }

    // Route free previews into Admin → Notifications (channel=feedback is what the admin panel lists)
    try {
      const { error: notifErr } = await admin.from("notification_events").insert({
        channel: "feedback",
        delivery_status: "sent",
        payload: {
          kind: "free_preview",
          type: "free_preview",
          source: "submit-preview-request",
          title: "Free 30s preview request",
          message: `Free preview request from ${name} (${email})`,
          email,
          name,
          notes: notes || null,
          track_path: trackPath || null,
          demo_consent: demoConsent,
          preview_submission_id: row.id,
          access_token: row.access_token,
          page: sourcePage,
          url: `${siteUrl}${sourcePage}`,
        },
        sent_at: new Date().toISOString(),
      });
      if (notifErr) console.warn("notification_events insert failed for preview:", notifErr.message);
    } catch (notifErr) {
      console.warn("notification_events insert failed for preview:", notifErr);
    }

    // Notify admin email
    const safeName = escapeHtml(name);
    const safeEmail = escapeHtml(email);
    const safeFirstName = escapeHtml(firstName);

    if (adminEmail && resendApiKey) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: adminEmail,
          subject: `New free sample request from ${name}`,
          html: `<div style="font-family:Inter,system-ui,-apple-system,'Segoe UI',Arial,sans-serif;max-width:500px;margin:0 auto;padding:24px;background:#161616;color:#e0e0e0;border:1px solid #262626;border-radius:16px;">
            <h2 style="margin:0 0 16px;color:#fff;">New free sample request</h2>
            <p><strong>Name:</strong> ${safeName}</p>
            <p><strong>Email:</strong> ${safeEmail}</p>
            <p style="margin-top:16px;"><a href="${siteUrl}/admin" style="color:#00ff9d;">Open notifications in admin</a></p>
          </div>`,
        }),
      });
    }

    // Confirmation to the artist (brand standard §5: sentence-case subject, one button, sign-off).
    if (resendApiKey) {
      const previewLink = `${siteUrl}/free-preview?t=${row.access_token}`;
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: email,
          subject: `${firstName}, we got your track`,
          html: `<div style="margin:0;padding:24px;background:#0f0f0f;font-family:Inter,system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#e0e0e0;">
            <div style="max-width:540px;margin:0 auto;background:#161616;border:1px solid #262626;border-radius:16px;padding:32px;">
              <h1 style="margin:0 0 16px;font-size:22px;font-weight:800;line-height:1.3;color:#ffffff;">We got your track, ${safeFirstName}</h1>
              <p style="margin:0 0 16px;line-height:1.6;">I'll master 30 seconds of your song and send it back, usually within 1–2 business days. It's a free 30-second sample, not a full master.</p>
              <p style="margin:0 0 24px;line-height:1.6;">When it's ready, listen on your sample page. No account needed.</p>
              <p style="margin:0 0 24px;"><a href="${previewLink}" style="display:inline-block;padding:12px 24px;background:#ff2d55;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;font-size:16px;">Open my sample page</a></p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#a0a0a0;">Questions? Email <a href="mailto:hello@maxcren.com" style="color:#00ff9d;">hello@maxcren.com</a>.</p>
              <p style="margin:0;line-height:1.6;">&mdash; Caedmon<br><span style="color:#a0a0a0;">Lead engineer, Maxcren</span></p>
            </div>
          </div>`,
        }),
      });
    }

    return new Response(JSON.stringify({ ok: true, id: row.id, conversion_id: conversionId }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
