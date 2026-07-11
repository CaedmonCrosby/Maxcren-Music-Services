// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail } from "../_shared/from-email.ts";

const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = (Deno.env.get("SITE_URL") || "https://maxcren.com").replace(/\/$/, "");

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function escapeHtml(v: unknown) {
  return String(v || "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email } = await request.json();
    const trimmedEmail = String(email || "").trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      return new Response(JSON.stringify({ ok: false, error: "Valid email required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!resendApiKey) {
      return new Response(JSON.stringify({ ok: false, error: "Email service not configured." }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const guideHtml = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:0;background:#0f172a;color:#e2e8f0;border-radius:14px;overflow:hidden;">
        <img src="${siteUrl}/og-image-rect.png" alt="Maxcren Music Services" style="display:block;width:100%;max-width:600px;height:auto;" />
        <div style="padding:28px;">
          <h1 style="margin:0 0 8px;font-size:1.4rem;color:#ffffff;">Your Mix Prep Checklist</h1>
          <p style="margin:0 0 20px;color:#94a3b8;font-size:0.9rem;">Here's everything you need to send a session that's ready to work on from day one.</p>

          <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:20px;margin-bottom:20px;">
            <h2 style="margin:0 0 14px;font-size:1rem;color:#58d0ff;">1. Export Format</h2>
            <ul style="margin:0;padding-left:20px;color:#dbe4ef;line-height:1.75;">
              <li>Use <strong>24-bit PCM WAV</strong> or 32-bit float — no MP3 exports</li>
              <li>Keep your native session sample rate (44.1 kHz, 48 kHz, or higher)</li>
              <li>Leave at least <strong>1–3 dB of headroom</strong> — don't clip or master-limit before sending</li>
              <li>Name files clearly: <em>ArtistName_SongTitle_Stem_v1.wav</em></li>
            </ul>
          </div>

          <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:20px;margin-bottom:20px;">
            <h2 style="margin:0 0 14px;font-size:1rem;color:#58d0ff;">2. What to Include</h2>
            <ul style="margin:0;padding-left:20px;color:#dbe4ef;line-height:1.75;">
              <li>Your final mix file (or stems if you want full mix work)</li>
              <li>3–5 reference tracks that match the vibe you want</li>
              <li>Notes on tone, punch, vocal feel, or specific problem areas</li>
              <li>Whether the mix is fully finished or still needs balance work</li>
            </ul>
          </div>

          <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:20px;margin-bottom:24px;">
            <h2 style="margin:0 0 14px;font-size:1rem;color:#58d0ff;">3. Common Mistakes to Avoid</h2>
            <ul style="margin:0;padding-left:20px;color:#dbe4ef;line-height:1.75;">
              <li>Sending a mix with heavy bus compression or limiting already applied</li>
              <li>Using lossy formats (MP3, AAC) — always export uncompressed</li>
              <li>Forgetting to check your file actually plays back correctly before uploading</li>
              <li>No reference tracks — they make a real difference in the result</li>
            </ul>
          </div>

          <div style="text-align:center;margin-bottom:24px;">
            <a href="${siteUrl}/mixing-mastering#submission-form" style="display:inline-block;padding:13px 28px;border-radius:999px;background:linear-gradient(90deg,#ff2d55,#ff5e7e);color:#ffffff;text-decoration:none;font-weight:700;font-size:0.95rem;">Submit Your Files</a>
          </div>

          <p style="margin:0;font-size:0.82rem;color:#64748b;text-align:center;">You received this because you requested the mix prep checklist at maxcren.com.</p>
        </div>
      </div>
    `;

    const sendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: trimmedEmail,
        subject: "Your mix prep checklist from Maxcren",
        html: guideHtml,
      }),
    });

    if (!sendRes.ok) {
      const errBody = await sendRes.text();
      return new Response(JSON.stringify({ ok: false, error: `Email delivery failed: ${errBody}` }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
