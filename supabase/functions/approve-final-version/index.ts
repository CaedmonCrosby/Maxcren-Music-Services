// @ts-nocheck
/**
 * Client approves the delivered mixing/mastering master.
 * That is the final-approval moment: record it, then email the referral ask once.
 * Revisions can still be requested afterward; this does not schedule a delayed follow-up.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveFromEmail, resolvePublicSiteUrl } from "../_shared/from-email.ts";
import { buildReferralAskHtml } from "../_shared/referral-email.ts";
import {
  descriptionFieldIsYes,
  getDescriptionFieldValue,
  upsertDescriptionFields,
} from "../_shared/service-payment-drafts.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const notifyWebhookUrl = Deno.env.get("NOTIFY_WEBHOOK_URL") || "";
const fromEmail = resolveFromEmail(Deno.env.get("FROM_EMAIL"));
const siteUrl = resolvePublicSiteUrl(Deno.env.get("SITE_URL"));
const brandedImageUrl = `${siteUrl}/og-image-rect.png`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function referralAskMarker(description) {
  return getDescriptionFieldValue(description, "Referral ask emailed");
}

function referralAskIsFinal(description) {
  const value = referralAskMarker(description).toLowerCase();
  return value === "yes" || value === "skipped";
}

// A fresh "Sending <iso>" claim blocks a second email while the first is in flight.
function referralAskClaimIsFresh(description) {
  const raw = referralAskMarker(description);
  if (!/^sending\b/i.test(raw)) return false;
  const claimedAt = Date.parse(raw.replace(/^sending\s*/i, ""));
  if (!Number.isFinite(claimedAt)) return true;
  return Date.now() - claimedAt < 2 * 60 * 1000;
}

function buildBrandedEmail(contentHtml) {
  return `
    <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:20px;background:#0f172a;color:#e2e8f0;">
      <div style="padding:20px;border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.02));border:1px solid rgba(255,255,255,0.08);overflow:hidden;">
        <img src="${escapeHtml(brandedImageUrl)}" alt="Maxcren Music Services" style="display:block;width:100%;max-width:580px;height:auto;border-radius:14px;margin:0 auto 18px;" />
        ${contentHtml}
      </div>
    </div>
  `;
}

async function resolveUserEmail(userId) {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error) return "";
  return data?.user?.email || "";
}

async function callerIsAdmin(userId) {
  const { data: roleRow } = await admin
    .from("app_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  return String(roleRow?.role || "") === "admin";
}

async function emailAllowed(userId, requestRow) {
  if (requestRow?.notify_by_email === false) return false;
  const { data: profile } = await admin
    .from("profiles")
    .select("notify_by_email, preferred_contact")
    .eq("id", userId)
    .maybeSingle();
  if (profile?.notify_by_email === false) return false;
  if (profile?.preferred_contact === "portal") return false;
  return true;
}

async function sendApprovalEmail(userEmail, requestRow) {
  const dashboardUrl = `${siteUrl}/dashboard?request=${encodeURIComponent(requestRow.id)}#request-feed`;
  const html = buildBrandedEmail(`
    <h2 style="margin:0 0 12px;color:#ffffff;">You approved the final version</h2>
    <p style="margin:0 0 10px;"><strong>Request:</strong> ${escapeHtml(requestRow.title)}</p>
    <p style="margin:0 0 14px;line-height:1.6;color:#dbe4ef;">This master is the approved final version. Your dashboard still has the download. If you do need a change after all, request a revision there.</p>
    <p style="margin:0 0 16px;"><a href="${escapeHtml(dashboardUrl)}" style="color:#cbd5e1;text-decoration:underline;">Open this request</a></p>
    ${buildReferralAskHtml(siteUrl)}
  `);
  const subject = `Final version approved: ${String(requestRow.title || "Your master").replace(/[\r\n]+/g, " ").slice(0, 140)}`;

  if (notifyWebhookUrl) {
    const response = await fetch(notifyWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "final_approval",
        user_email: userEmail,
        request_id: requestRow.id,
        title: requestRow.title,
        category: "mixing",
        status: "completed",
        subject,
        html,
        referral_ask: true,
      }),
    });
    return response.ok;
  }

  if (!resendApiKey || !userEmail) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [userEmail],
      subject,
      html,
    }),
  });
  return response.ok;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ ok: false, error: "Server is missing Supabase credentials." }, 500);
    }

    const authHeader = request.headers.get("Authorization") || "";
    const jwt = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
    if (!jwt) return json({ ok: false, error: "Authorization required." }, 401);

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return json({ ok: false, error: "Invalid or expired token." }, 401);
    }

    const payload = await request.json().catch(() => ({}));
    const requestId = Number(payload?.request_id || 0);
    if (!requestId) return json({ ok: false, error: "request_id is required." }, 400);

    const callerId = userData.user.id;
    const requestSelect = "id, user_id, title, category, status, description, notify_by_email";
    const { data: ownedRow, error: ownedError } = await admin
      .from("service_requests")
      .select(requestSelect)
      .eq("id", requestId)
      .eq("user_id", callerId)
      .maybeSingle();

    if (ownedError) return json({ ok: false, error: "Unable to load this request." }, 500);

    let requestRow = ownedRow;
    if (!requestRow) {
      if (!(await callerIsAdmin(callerId))) {
        return json({ ok: false, error: "Request not found." }, 404);
      }
      const { data: adminRow, error: adminError } = await admin
        .from("service_requests")
        .select(requestSelect)
        .eq("id", requestId)
        .maybeSingle();
      if (adminError) return json({ ok: false, error: "Unable to load this request." }, 500);
      if (!adminRow?.user_id) return json({ ok: false, error: "Request not found." }, 404);
      requestRow = adminRow;
    }

    if (String(requestRow.category || "") !== "mixing") {
      return json({ ok: false, error: "Only a mixing or mastering request can be approved here." }, 400);
    }
    if (String(requestRow.status || "") !== "completed") {
      return json({ ok: false, error: "Approve the final version after the master is delivered and revisions are finished." }, 409);
    }

    const ownerId = requestRow.user_id;
    let description = String(requestRow.description || "");
    const alreadyApproved = descriptionFieldIsYes(description, "Final version approved");
    if (!alreadyApproved) {
      description = upsertDescriptionFields(description, {
        "Final version approved": "Yes",
        "Final version approved at": new Date().toISOString(),
      });
    }

    let emailSent = referralAskMarker(description).toLowerCase() === "yes";
    const shouldSend = !emailSent && !referralAskIsFinal(description) && !referralAskClaimIsFresh(description);
    if (shouldSend) {
      description = upsertDescriptionFields(description, {
        "Referral ask emailed": `Sending ${new Date().toISOString()}`,
      });
    }

    if (!alreadyApproved || shouldSend) {
      const { error: updateError } = await admin
        .from("service_requests")
        .update({ description })
        .eq("id", requestRow.id)
        .eq("user_id", ownerId);
      if (updateError) return json({ ok: false, error: "Could not save final approval." }, 500);
    }

    if (shouldSend) {
      const allowed = await emailAllowed(ownerId, requestRow);
      if (!allowed) {
        description = upsertDescriptionFields(description, { "Referral ask emailed": "Skipped" });
        emailSent = false;
      } else {
        const userEmail = await resolveUserEmail(ownerId);
        const sent = await sendApprovalEmail(userEmail, requestRow);
        description = upsertDescriptionFields(description, {
          "Referral ask emailed": sent ? "Yes" : "",
        });
        emailSent = sent === true;
      }
      await admin
        .from("service_requests")
        .update({ description })
        .eq("id", requestRow.id)
        .eq("user_id", ownerId);
    }

    return json({ ok: true, approved: true, email_sent: emailSent === true });
  } catch (error) {
    console.error("approve-final-version failed", error instanceof Error ? error.message : "unexpected");
    return json({ ok: false, error: "Could not approve this version." }, 500);
  }
});
