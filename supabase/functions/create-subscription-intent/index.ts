// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface IntentPayload {
  plan_code: string;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const admin = createClient(supabaseUrl, serviceRoleKey);

Deno.serve(async (request: Request) => {
  try {
    if (request.method !== "POST") {
      return new Response("Method not allowed", { status: 405 });
    }

    const authHeader = request.headers.get("Authorization") || "";
    const jwt = authHeader.replace("Bearer ", "").trim();

    if (!jwt) {
      return new Response(JSON.stringify({ error: "Missing bearer token" }), { status: 401 });
    }

    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), { status: 401 });
    }

    const payload = (await request.json()) as IntentPayload;
    if (!payload?.plan_code) {
      return new Response(JSON.stringify({ error: "plan_code is required" }), { status: 400 });
    }

    const { data: plan, error: planError } = await admin
      .from("subscription_plans")
      .select("code, active")
      .eq("code", payload.plan_code)
      .single();

    if (planError || !plan || !plan.active) {
      return new Response(JSON.stringify({ error: "Plan is not available" }), { status: 400 });
    }

    const { data: row, error: insertError } = await admin
      .from("customer_subscriptions")
      .insert({
        user_id: userData.user.id,
        plan_code: payload.plan_code,
        status: "pending",
      })
      .select("id, user_id, plan_code, status, created_at")
      .single();

    if (insertError) {
      return new Response(JSON.stringify({ error: insertError.message }), { status: 500 });
    }

    // Replace this with Stripe/PayPal client secret generation later.
    return new Response(
      JSON.stringify({
        ok: true,
        intent: row,
        next_step: "Attach payment provider checkout session creation here",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unexpected error" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
});
