// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface NotifyPayload {
  request_id: number;
  status?: "active" | "pending_approval" | "completed" | "cancelled";
  progress_update?: string;
  type?: "status_update" | "progress_update";
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const notifyWebhookUrl = Deno.env.get("NOTIFY_WEBHOOK_URL") || "";
const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
const fromEmail = Deno.env.get("FROM_EMAIL") || "noreply@maxcren.com";
const WEBHOOK_TIMEOUT_MS = 10_000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

Deno.serve(async (request: Request) => {
  try {
    if (request.method === "OPTIONS") {
      return new Response("ok", { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405, headers: corsHeaders });
    }

    const payload = (await request.json()) as NotifyPayload;
    if (!payload?.request_id || (!payload?.status && !payload?.progress_update)) {
      return new Response(
        JSON.stringify({ error: "Invalid payload - must include request_id and either status or progress_update" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: requestRow, error: requestError } = await admin
      .from("service_requests")
      .select("id, user_id, title, status, notify_by_email, category")
      .eq("id", payload.request_id)
      .single();

    if (requestError || !requestRow) {
      return new Response(JSON.stringify({ error: requestError?.message || "Request not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: userLookup } = await admin.auth.admin.getUserById(requestRow.user_id);
    const userEmail = userLookup?.user?.email || null;

    const { data: profile } = await admin
      .from("profiles")
      .select("id, preferred_contact, notify_by_email")
      .eq("id", requestRow.user_id)
      .maybeSingle();

    const preferredContact = profile?.preferred_contact || "email";
    const requestWantsEmail = Boolean(requestRow.notify_by_email);
    const profileAllowsEmail = profile?.notify_by_email !== false;

    // Respect the preferred_contact setting from the user's profile
    let channel: "email" | "portal" = "portal";
    if (preferredContact !== "portal" && requestWantsEmail && profileAllowsEmail) {
      channel = "email";
    }
    let deliveryStatus: "queued" | "sent" | "failed" = "queued";
    let providerResponse: unknown = null;

    if (channel === "email" && notifyWebhookUrl) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort("Webhook request timed out."), WEBHOOK_TIMEOUT_MS);

      try {
        const webhookResponse = await fetch(notifyWebhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          signal: controller.signal,
          body: JSON.stringify({
            type: payload.type || "status_update",
            user_id: requestRow.user_id,
            user_email: userEmail,
            user_name: userEmail,
            request_id: requestRow.id,
            title: requestRow.title,
            category: requestRow.category,
            status: payload.status,
            progress_update: payload.progress_update,
          }),
        });

        deliveryStatus = webhookResponse.ok ? "sent" : "failed";
        providerResponse = await webhookResponse.text();
      } catch (error) {
        deliveryStatus = "failed";
        providerResponse = error instanceof Error ? error.message : "Webhook request failed";
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (channel === "email" && !notifyWebhookUrl && resendApiKey && userEmail) {
      try {
        const updateLine = payload.progress_update
          ? `<p style=\"margin:0 0 10px;\"><strong>Update:</strong> ${payload.progress_update}</p>`
          : "";
        const statusLine = payload.status
          ? `<p style=\"margin:0 0 10px;\"><strong>Status:</strong> ${payload.status}</p>`
          : "";

        const resendResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [userEmail],
            subject: `Service update: ${requestRow.title}`,
            html: `
              <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;padding:20px;background:#0f172a;color:#e2e8f0;">
                <h2 style="margin:0 0 12px;color:#ffffff;">Your service request was updated</h2>
                <p style="margin:0 0 10px;"><strong>Request:</strong> ${requestRow.title}</p>
                <p style="margin:0 0 10px;"><strong>Category:</strong> ${requestRow.category || "other"}</p>
                ${statusLine}
                ${updateLine}
                <p style="margin:16px 0 0;color:#94a3b8;">Log in to your dashboard for full details.</p>
              </div>
            `,
          }),
        });

        deliveryStatus = resendResponse.ok ? "sent" : "failed";
        providerResponse = await resendResponse.text();
      } catch (error) {
        deliveryStatus = "failed";
        providerResponse = error instanceof Error ? error.message : "Resend request failed";
      }
    }

    if (channel === "email" && !notifyWebhookUrl) {
      // If no provider is configured at all, keep event as queued for visibility.
      if (!resendApiKey || !userEmail) {
        deliveryStatus = "queued";
      }
    }

    const { error: eventError } = await admin.from("notification_events").insert({
      user_id: requestRow.user_id,
      service_request_id: requestRow.id,
      channel,
      delivery_status: deliveryStatus,
      payload: {
        status: payload.status,
        provider_response: providerResponse,
      },
    });

    if (eventError) {
      return new Response(JSON.stringify({ error: eventError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        channel,
        delivery_status: deliveryStatus,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unexpected error",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});