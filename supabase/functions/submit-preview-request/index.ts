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

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ALLOWED_TRACK_EXT = new Set(["mp3", "wav", "aiff", "aif", "flac", "m4a", "mp4"]);
const SIGNED_PATH_RE = /^tracks\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i;

const admin = createClient(supabaseUrl, serviceRoleKey);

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
        error: "You've already used your free preview. Book a full master on the mixing & mastering page, or email hello@maxcren.com if you need an exception.",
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
        error: "This email already has a Maxcren booking, so the free preview is for new artists only. Email hello@maxcren.com if you need an exception.",
      }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ipLimit = await enforceRateLimit(admin, "preview-submit-ip", ip, 8, 3600);
    const emailLimit = await enforceRateLimit(admin, "preview-submit-email", email, 8, 3600);
    if (!ipLimit.allowed || !emailLimit.allowed) {
      return new Response(JSON.stringify({ ok: false, error: "Too many preview requests. Try again later." }), {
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
      })
      .select("id, access_token")
      .single();

    if (insertErr) throw insertErr;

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
    if (adminEmail && resendApiKey) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: adminEmail,
          subject: `New free preview request from ${name}`,
          html: `<div style="font-family:sans-serif;max-width:500px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 16px;color:#fff;">New Free Preview Request</h2>
            <p><strong>Name:</strong> ${name}</p>
            <p><strong>Email:</strong> ${email}</p>
            <p style="margin-top:16px;"><a href="${siteUrl}/admin" style="color:#60a5fa;">Open Notifications in Admin →</a></p>
          </div>`,
        }),
      });
    }

    // Confirm to client (personalized — name required)
    if (resendApiKey) {
      const previewLink = `${siteUrl}/free-preview?t=${row.access_token}`;
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: email,
          subject: `${firstName}, we got your track — preview on the way`,
          html: `<div style="font-family:sans-serif;max-width:540px;margin:0 auto;padding:28px;background:#0f172a;color:#e2e8f0;border-radius:14px;">
            <img src="${siteUrl}/og-image-rect.png" alt="Maxcren" style="width:100%;border-radius:10px;margin-bottom:20px;">
            <h1 style="margin:0 0 10px;font-size:1.25rem;color:#fff;">We got it, ${firstName}!</h1>
            <p style="color:#94a3b8;line-height:1.6;margin-bottom:16px;">Your track is in the queue at a real studio — not a black hole. We'll mix/master a 30-second preview and send it over, usually within 1–2 business days. (Thirty seconds of proof, not a free full master.)</p>
            <p style="color:#94a3b8;line-height:1.6;margin-bottom:20px;">When it's ready, use this link to listen — no account required:<br><a href="${previewLink}" style="color:#ff2d55;">${previewLink}</a></p>
            <p style="margin:0 0 18px;padding:14px 16px;border-radius:12px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04);color:#cbd5e1;line-height:1.55;">Want paid deliveries in one place later? Optionally <a href="${siteUrl}/auth?mode=signup" style="color:#fff;">create a free dashboard account</a> with this same email. Listening to this preview does not require that.</p>
            <p style="font-size:0.82rem;color:#64748b;">Questions? Reply to this email or contact hello@maxcren.com.</p>
          </div>`,
        }),
      });
    }

    return new Response(JSON.stringify({ ok: true, id: row.id }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
