// @ts-nocheck
/**
 * send-referral-followup
 *
 * NOT SCHEDULED. Do not add pg_cron, Supabase cron, or any other scheduler.
 * The referral ask goes out when a mixing/mastering final version is approved
 * (approve-final-version) and when a copyright request is completed
 * (notify-service-update). This file stays in the tree and is not invoked
 * on a delay. An admin can still call it by hand with the service role key:
 *   supabase functions invoke send-referral-followup
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "../_shared/from-email.ts";
import { requireServiceRoleOrAdmin } from "../_shared/privileged-caller.ts";

const MIN_DAYS_AFTER_COMPLETE = 2;
const MAX_DAYS_AFTER_COMPLETE = 10;

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const brandedImageUrl = `${siteUrl}/og-image-rect.png`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

function escapeHtml(value: unknown) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getDescriptionFieldValue(description: unknown, label: string) {
  const normalizedLabel = String(label || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(description || "").match(new RegExp(`^${normalizedLabel}:\\s*(.+)$`, "im"));
  return match?.[1]?.trim() || "";
}

function upsertDescriptionField(description: unknown, label: string, value: string) {
  const prefix = `${label}:`;
  const lines = String(description || "").split(/\r?\n/).filter((l) => l.trim());
  let replaced = false;
  const next = lines.map((line) => {
    if (line.startsWith(prefix)) {
      replaced = true;
      return `${prefix} ${value}`;
    }
    return line;
  });
  if (!replaced) next.push(`${prefix} ${value}`);
  return next.join("\n");
}

function buildBrandedEmail(contentHtml: string) {
  return `
    <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:20px;background:#0f172a;color:#e2e8f0;">
      <div style="padding:20px;border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02));border:1px solid rgba(255,255,255,0.08);overflow:hidden;">
        <img src="${escapeHtml(brandedImageUrl)}" alt="Maxcren Music Services" style="display:block;width:100%;max-width:580px;height:auto;border-radius:14px;margin:0 auto 18px;" />
        ${contentHtml}
      </div>
    </div>
  `;
}

async function sendReferralEmail(toEmail: string, displayName: string, requestTitle: string) {
  const first = String(displayName || "").trim().split(/\s+/)[0] || "there";
  const referralsUrl = `${siteUrl}/account-settings#referrals`;
  const dashboardUrl = `${siteUrl}/dashboard`;

  const html = buildBrandedEmail(`
    <h2 style="margin:0 0 12px;color:#ffffff;">Quick question, ${escapeHtml(first)}</h2>
    <p style="margin:0 0 14px;line-height:1.65;color:#dbe4ef;">
      Your project <strong>${escapeHtml(requestTitle)}</strong> has been in your hands for a few days now.
      If it turned out the way you hoped, would you share Maxcren with one artist who is finishing a release?
    </p>
    <div style="background:rgba(124,106,255,0.14);border:1px solid rgba(124,106,255,0.3);padding:16px 18px;border-radius:14px;margin:16px 0;">
      <p style="margin:0 0 8px;color:#e2e8f0;font-weight:700;">Why this matters</p>
      <p style="margin:0;color:#c4b5fd;font-size:0.95rem;line-height:1.55;">
        They get 15% off their first order, and you get a 20% credit on it.
        Only share it with people you'd genuinely recommend us to.
      </p>
    </div>
    <div style="text-align:center;margin:22px 0 10px;">
      <a href="${escapeHtml(referralsUrl)}" style="display:inline-block;padding:12px 26px;border-radius:999px;background:#7c6aff;color:#ffffff;text-decoration:none;font-weight:700;">Get your referral link</a>
    </div>
    <p style="margin:18px 0 0;color:#94a3b8;font-size:13px;line-height:1.5;">
      No pressure — if the timing is off, ignore this. Your files stay in your
      <a href="${escapeHtml(dashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">dashboard</a>.
    </p>
  `);

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: `${first}, one favor if the release landed`,
      html,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(errText || `Resend ${response.status}`);
  }
  return response.json();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    if (!supabaseUrl || !serviceRoleKey || !resendApiKey) {
      return new Response(JSON.stringify({ error: "Missing Supabase or Resend secrets." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const caller = await requireServiceRoleOrAdmin(request, admin, serviceRoleKey);
    if (!caller.ok) {
      return new Response(JSON.stringify({ error: caller.error }), {
        status: caller.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const now = Date.now();
    const minMs = MIN_DAYS_AFTER_COMPLETE * 24 * 60 * 60 * 1000;
    const maxMs = MAX_DAYS_AFTER_COMPLETE * 24 * 60 * 60 * 1000;
    const minDate = new Date(now - maxMs).toISOString();
    const maxDate = new Date(now - minMs).toISOString();

    const { data: rows, error } = await admin
      .from("service_requests")
      .select("id, user_id, title, category, description, status, updated_at, notify_by_email")
      .eq("status", "completed")
      .in("category", ["mixing", "copyright"])
      .gte("updated_at", minDate)
      .lte("updated_at", maxDate)
      .order("updated_at", { ascending: true })
      .limit(40);

    if (error) throw error;

    const results: Array<Record<string, unknown>> = [];

    for (const row of rows || []) {
      if (getDescriptionFieldValue(row.description, "Referral followup sent")) {
        results.push({ request_id: row.id, skipped: "already_sent" });
        continue;
      }
      if (row.notify_by_email === false) {
        results.push({ request_id: row.id, skipped: "request_portal_only" });
        continue;
      }

      const { data: profile } = await admin
        .from("profiles")
        .select("full_name, username, preferred_contact, notify_by_email, marketing_emails")
        .eq("id", row.user_id)
        .maybeSingle();

      if (profile?.preferred_contact === "portal" || profile?.notify_by_email === false) {
        results.push({ request_id: row.id, skipped: "profile_portal_only" });
        continue;
      }
      // Referral is growth mail — respect marketing opt-out when set false
      if (profile?.marketing_emails === false) {
        results.push({ request_id: row.id, skipped: "marketing_opt_out" });
        continue;
      }

      const { data: userData } = await admin.auth.admin.getUserById(row.user_id);
      const email = userData?.user?.email || "";
      if (!email) {
        results.push({ request_id: row.id, skipped: "no_email" });
        continue;
      }

      try {
        await sendReferralEmail(
          email,
          profile?.full_name || profile?.username || "",
          row.title || "your project",
        );
        const nextDescription = upsertDescriptionField(
          row.description,
          "Referral followup sent",
          new Date().toISOString(),
        );
        await admin
          .from("service_requests")
          .update({ description: nextDescription })
          .eq("id", row.id);

        results.push({ request_id: row.id, sent: true, email });
      } catch (sendErr) {
        results.push({
          request_id: row.id,
          error: sendErr instanceof Error ? sendErr.message : "send_failed",
        });
      }
    }

    return new Response(JSON.stringify({ ok: true, processed: results.length, results }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unexpected error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
