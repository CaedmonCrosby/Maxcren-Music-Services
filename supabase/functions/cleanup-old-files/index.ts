// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface CleanupRequest {
  days_old?: number;
  status_filter?: string[];
  exclude_categories?: string[];
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://maxcren.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const admin = createClient(supabaseUrl, serviceRoleKey);

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Missing Supabase secrets." }, 500);
  }

  // Require an authenticated admin caller.
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!token) {
    return jsonResponse({ error: "Missing authorization." }, 401);
  }

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData?.user) {
    return jsonResponse({ error: "Invalid token." }, 401);
  }

  const { data: roleData } = await admin
    .from("app_roles")
    .select("role")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (roleData?.role !== "admin") {
    return jsonResponse({ error: "Admin access required." }, 403);
  }

  try {
    const body: CleanupRequest = await req.json();
    const daysOld = body.days_old || 730; // Default 24 months
    const statusFilter = body.status_filter || ["completed", "cancelled"];
    const excludedCategories = (Array.isArray(body.exclude_categories) && body.exclude_categories.length > 0
      ? body.exclude_categories
      : ["copyright"])
      .map((value) => String(value || "").trim().toLowerCase())
      .filter(Boolean);

    // Calculate cutoff date
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);

    // Find old service requests with attachments
    const { data: oldRequests, error: fetchError } = await admin
      .from("service_requests")
      .select("id, attachment_paths, category, updated_at")
      .in("status", statusFilter)
      .lt("updated_at", cutoffDate.toISOString())
      .not("attachment_paths", "is", null);

    if (fetchError) {
      throw fetchError;
    }

    let deletedFiles = 0;
    let deletedRequests = 0;

    for (const request of oldRequests || []) {
      const requestCategory = String(request.category || "").trim().toLowerCase();
      if (excludedCategories.includes(requestCategory)) {
        continue;
      }

      const paths = Array.isArray(request.attachment_paths)
        ? request.attachment_paths
        : [request.attachment_paths].filter(Boolean);

      // Delete files from storage
      for (const path of paths) {
        const { error: deleteError } = await admin.storage
          .from("service-files")
          .remove([path]);

        if (!deleteError) {
          deletedFiles++;
        }
      }

      // Clear attachment paths from database
      const { error: updateError } = await admin
        .from("service_requests")
        .update({ attachment_paths: null })
        .eq("id", request.id);

      if (!updateError) {
        deletedRequests++;
      }
    }

    return jsonResponse({
      success: true,
      message: `Cleaned up ${deletedFiles} files from ${deletedRequests} expired non-exempt requests`,
      deleted_files: deletedFiles,
      deleted_requests: deletedRequests,
    });
  } catch (error) {
    console.error("Cleanup error:", error);
    return jsonResponse({ success: false, error: error.message }, 500);
  }
});
