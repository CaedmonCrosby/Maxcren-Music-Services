// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface NewSubmissionPayload {
  request_id: number;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const adminEmail = Deno.env.get("ADMIN_EMAIL") || "";
const siteUrl = (Deno.env.get("SITE_URL") || "https://maxcren-music-services.netlify.app").replace(/\/$/, "");
const fromEmail = Deno.env.get("FROM_EMAIL") || "noreply@maxcren.com";

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

// Custom email sending function using Resend
async function sendEmail(to: string, subject: string, html: string) {
  if (!resendApiKey) {
    console.warn("No RESEND_API_KEY configured, skipping email send");
    return { success: false, error: "No API key" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject: subject,
        html: html,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error("Resend API error:", error);
      return { success: false, error };
    }

    const result = await response.json();
    return { success: true, data: result };
  } catch (error) {
    console.error("Email send failed:", error);
    return { success: false, error: error.message };
  }
}

Deno.serve(async (request: Request) => {
  try {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    const payload = (await request.json()) as NewSubmissionPayload;
    if (!payload?.request_id) {
      return new Response(JSON.stringify({ error: "Invalid payload" }), { status: 400 });
    }

    const { data: requestRow, error: requestError } = await admin
      .from("service_requests")
      .select("id, user_id, title, category, description, attachment_paths, notify_by_email")
      .eq("id", payload.request_id)
      .single();

    if (requestError || !requestRow) {
      return new Response(JSON.stringify({ error: requestError?.message || "Request not found" }), {
        status: 404,
      });
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("id, username, full_name, preferred_contact, notify_by_email")
      .eq("id", requestRow.user_id)
      .maybeSingle();

    const { data: user } = await admin.auth.admin.getUserById(requestRow.user_id);

    const attachmentPaths = Array.isArray(requestRow.attachment_paths)
      ? requestRow.attachment_paths.filter(Boolean)
      : [requestRow.attachment_paths].filter(Boolean);

    const notifyByEmail = Boolean(requestRow.notify_by_email && profile?.notify_by_email !== false);

    let channel: "email" | "portal" = notifyByEmail ? "email" : "portal";
    let deliveryStatus: "queued" | "sent" | "failed" = "queued";
    let providerResponse: unknown = null;

    // Send email notification to admin
    if (adminEmail) {
      const adminEmailSubject = `New Service Request: ${requestRow.title}`;
      const adminEmailHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #333;">New Service Request Submitted</h2>
          <div style="background: #f5f5f5; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0; color: #2c5aa0;">Request Details</h3>
            <p><strong>Request ID:</strong> ${requestRow.id}</p>
            <p><strong>Title:</strong> ${requestRow.title}</p>
            <p><strong>Category:</strong> ${requestRow.category || 'Not specified'}</p>
            <p><strong>Description:</strong> ${requestRow.description}</p>
            <p><strong>Attachment:</strong> ${attachmentPaths.length ? `Yes (${attachmentPaths.length})` : 'No'}</p>
          </div>
          <div style="background: #e8f4fd; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0; color: #2c5aa0;">Client Information</h3>
            <p><strong>Name:</strong> ${profile?.full_name || profile?.username || 'Not provided'}</p>
            <p><strong>Email:</strong> ${user?.user?.email || 'Not available'}</p>
            <p><strong>User ID:</strong> ${requestRow.user_id}</p>
          </div>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${siteUrl}/admin" style="background: #00ff9d; color: #000; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold;">View in Admin Panel</a>
          </div>
          <p style="color: #666; font-size: 12px;">This is an automated notification from Maxcren Music Services.</p>
        </div>
      `;

      const adminEmailResult = await sendEmail(adminEmail, adminEmailSubject, adminEmailHtml);
      deliveryStatus = adminEmailResult.success ? "sent" : "failed";
      providerResponse = adminEmailResult;
    }

    const { error: eventError } = await admin.from("notification_events").insert({
      user_id: requestRow.user_id,
      service_request_id: requestRow.id,
      channel,
      delivery_status: deliveryStatus,
      payload: {
        type: "new_submission",
        provider_response: providerResponse,
      },
    });

    if (eventError) {
      console.error("Failed to log notification event:", eventError);
    }

    return new Response(JSON.stringify({ success: true }), { status: 200 });
  } catch (error) {
    console.error("Error in notify-new-submission:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500 });
  }
});