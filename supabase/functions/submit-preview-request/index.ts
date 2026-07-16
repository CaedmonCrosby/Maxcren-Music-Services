// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail } from "../_shared/from-email.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const adminEmail = Deno.env.get("ADMIN_EMAIL") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = (Deno.env.get("SITE_URL") || "https://maxcren.com").replace(/\/$/, "");

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.name || "").trim();
    const notes = String(body.notes || "").trim();
    const trackPath = String(body.track_path || "").trim(); // set after client-side upload

    if (!email || !email.includes("@")) {
      return new Response(JSON.stringify({ ok: false, error: "Valid email required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: row, error: insertErr } = await admin
      .from("preview_submissions")
      .insert({ email, name: name || null, client_notes: notes || null, track_path: trackPath || null, status: "pending" })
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
          message: `Free preview request from ${name || email}`,
          email,
          name: name || null,
          notes: notes || null,
          track_path: trackPath || null,
          preview_submission_id: row.id,
          access_token: row.access_token,
          page: "/mixing-mastering#free-preview-form",
          url: `${siteUrl}/mixing-mastering#free-preview-form`,
        },
        sent_at: new Date().toISOString(),
      });
      if (notifErr) console.warn("notification_events insert failed for preview:", notifErr.message);
    } catch (notifErr) {
      console.warn("notification_events insert failed for preview:", notifErr);
    }

    // Notify admin email
    if (adminEmail && resendApiKey) {
      const previewLink = `${siteUrl}/free-preview?t=${row.access_token}`;
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: adminEmail,
          subject: `New free preview request from ${name || email}`,
          html: `<div style="font-family:sans-serif;max-width:500px;margin:0 auto;padding:24px;background:#0f172a;color:#e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 16px;color:#fff;">New Free Preview Request</h2>
            <p><strong>Name:</strong> ${name || "—"}</p>
            <p><strong>Email:</strong> ${email}</p>
            <p><strong>Notes:</strong> ${notes || "—"}</p>
            <p style="margin-top:16px;"><a href="${siteUrl}/admin" style="color:#60a5fa;">Open Notifications in Admin →</a></p>
          </div>`,
        }),
      });
    }

    // Confirm to client
    if (resendApiKey) {
      const previewLink = `${siteUrl}/free-preview?t=${row.access_token}`;
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromEmail,
          to: email,
          subject: "We got your track — your 30-second preview is on the way",
          html: `<div style="font-family:sans-serif;max-width:540px;margin:0 auto;padding:28px;background:#0f172a;color:#e2e8f0;border-radius:14px;">
            <img src="${siteUrl}/og-image-rect.png" alt="Maxcren" style="width:100%;border-radius:10px;margin-bottom:20px;">
            <h1 style="margin:0 0 10px;font-size:1.25rem;color:#fff;">${name ? `We got it, ${name.split(" ")[0]}!` : "We got your track!"}</h1>
            <p style="color:#94a3b8;line-height:1.6;margin-bottom:16px;">Your track is in the queue. We'll mix/master a 30-second preview and send it to you — usually within 1–2 business days.</p>
            <p style="color:#94a3b8;line-height:1.6;margin-bottom:20px;">When it's ready, use this link to listen:<br><a href="${previewLink}" style="color:#ff2d55;">${previewLink}</a></p>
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
