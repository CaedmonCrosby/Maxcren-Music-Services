// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "../_shared/from-email.ts";
import { clientIp, enforceRateLimit } from "../_shared/rate-limit.ts";

const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const admin = supabaseUrl && serviceRoleKey ? createClient(supabaseUrl, serviceRoleKey) : null;

const ipHits = new Map<string, { n: number; reset: number }>();

function memoryAllow(ip: string) {
  const now = Date.now();
  const row = ipHits.get(ip);
  if (!row || now >= row.reset) {
    ipHits.set(ip, { n: 1, reset: now + 60 * 60 * 1000 });
    return true;
  }
  if (row.n >= 5) return false;
  row.n += 1;
  return true;
}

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
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const { email } = await request.json();
    const trimmedEmail = String(email || "").trim().toLowerCase().slice(0, 320);
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return new Response(JSON.stringify({ ok: false, error: "Valid email required." }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ip = clientIp(request);
    if (!memoryAllow(ip)) {
      return new Response(JSON.stringify({ ok: false, error: "Too many requests. Try again later." }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (admin) {
      const [byIp, byEmail] = await Promise.all([
        enforceRateLimit(admin, "mix-guide-ip", ip, 8, 3600),
        enforceRateLimit(admin, "mix-guide-email", trimmedEmail, 3, 3600),
      ]);
      if (!byIp.allowed || !byEmail.allowed) {
        return new Response(JSON.stringify({ ok: false, error: "Too many requests. Try again later." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": String(byIp.retryAfter || byEmail.retryAfter || 60) },
        });
      }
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
              <li>Export a WAV. 16-bit is fine. 24-bit or 32-bit float is better if you still have the session. No MP3.</li>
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
      await sendRes.text().catch(() => "");
      return new Response(JSON.stringify({ ok: false, error: "Email delivery failed." }), {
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
