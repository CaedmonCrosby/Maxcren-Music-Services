// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface NewSubmissionPayload {
  request_id: number;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const notifyWebhookUrl = Deno.env.get("NOTIFY_WEBHOOK_URL") || "";
const adminEmail = Deno.env.get("ADMIN_EMAIL") || "";
const WEBHOOK_TIMEOUT_MS = 10_000;

if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
}

const admin = createClient(supabaseUrl, serviceRoleKey);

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
      .select("id, user_id, title, category, description, attachment_path, notify_by_email")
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

    const notifyByEmail = Boolean(requestRow.notify_by_email && profile?.notify_by_email !== false);

    let channel: "email" | "portal" = notifyByEmail ? "email" : "portal";
    let deliveryStatus: "queued" | "sent" | "failed" = "queued";
    let providerResponse: unknown = null;

    if (notifyByEmail && notifyWebhookUrl) {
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
            type: "new_submission",
            admin_email: adminEmail,
            user_id: requestRow.user_id,
            user_email: user?.user?.email,
            user_name: profile?.full_name || profile?.username || user?.user?.email,
            request_id: requestRow.id,
            title: requestRow.title,
            category: requestRow.category,
            description: requestRow.description,
            attachment_path: requestRow.attachment_path,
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

    if (notifyByEmail && !notifyWebhookUrl) {
      // No provider configured yet; keep event as queued for visibility.
      deliveryStatus = "queued";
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