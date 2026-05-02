// @ts-ignore Deno global
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export default async (request: Request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    // @ts-ignore - Deno is available in Netlify Edge Functions
    const supabase = createClient(
      // @ts-ignore
      Deno.env.get("SUPABASE_URL")!,
      // @ts-ignore
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const authorization = request.headers.get("authorization") || "";
    const bearerMatch = authorization.match(/^Bearer\s+(.+)$/i);
    const accessToken = bearerMatch?.[1] || "";

    if (!accessToken) {
      return jsonResponse({ error: "Authorization header required" }, 401);
    }

    const payload = await request.json().catch(() => null);
    const userId = String(payload?.userId || "").trim();

    if (!userId) {
      return jsonResponse({ error: "User ID required" }, 400);
    }

    const { data: tokenUserData, error: tokenUserError } = await supabase.auth.getUser(accessToken);

    if (tokenUserError || !tokenUserData?.user) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }

    if (tokenUserData.user.id !== userId) {
      return jsonResponse({ error: "You can only delete your own account" }, 403);
    }

    const { error } = await supabase.auth.admin.deleteUser(userId);

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }

    return jsonResponse({ success: true }, 200);
  } catch (err) {
    return jsonResponse({ error: "Internal server error" }, 500);
  }
};