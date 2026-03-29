// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface CleanupRequest {
  days_old?: number;
  status_filter?: string[];
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const supabase = createClient(supabaseUrl, serviceRoleKey);

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const body: CleanupRequest = await req.json();
    const daysOld = body.days_old || 30; // Default 30 days
    const statusFilter = body.status_filter || ["completed", "cancelled"];

    // Calculate cutoff date
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);

    // Find old service requests with attachments
    const { data: oldRequests, error: fetchError } = await supabase
      .from("service_requests")
      .select("id, attachment_paths, created_at")
      .in("status", statusFilter)
      .lt("created_at", cutoffDate.toISOString())
      .not("attachment_paths", "is", null);

    if (fetchError) {
      throw fetchError;
    }

    let deletedFiles = 0;
    let deletedRequests = 0;

    for (const request of oldRequests || []) {
      const paths = Array.isArray(request.attachment_paths) 
        ? request.attachment_paths 
        : [request.attachment_paths].filter(Boolean);

      // Delete files from storage
      for (const path of paths) {
        const { error: deleteError } = await supabase.storage
          .from("service-files")
          .remove([path]);

        if (!deleteError) {
          deletedFiles++;
        }
      }

      // Clear attachment paths from database
      const { error: updateError } = await supabase
        .from("service_requests")
        .update({ attachment_paths: null })
        .eq("id", request.id);

      if (!updateError) {
        deletedRequests++;
      }
    }

    return new Response(JSON.stringify({
      success: true,
      message: `Cleaned up ${deletedFiles} files from ${deletedRequests} old requests`,
      deleted_files: deletedFiles,
      deleted_requests: deletedRequests
    }), {
      headers: { "Content-Type": "application/json" }
    });

  } catch (error) {
    console.error("Cleanup error:", error);
    return new Response(JSON.stringify({
      success: false,
      error: error.message
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}