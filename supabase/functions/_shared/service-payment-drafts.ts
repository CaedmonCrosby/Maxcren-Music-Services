// @ts-nocheck

export const SERVICE_PAYMENT_HOLD_HOURS = 24;

export function getAttachmentPaths(source: unknown) {
  if (Array.isArray(source)) {
    return source.filter(Boolean).map((value) => String(value).trim()).filter(Boolean);
  }

  if (typeof source === "string" && source.trim()) {
    return [source.trim()];
  }

  if (source && typeof source === "object") {
    const attachmentPaths = (source as Record<string, unknown>).attachment_paths;
    return getAttachmentPaths(attachmentPaths);
  }

  return [];
}

export function getDraftExpiryIso(requestRow: Record<string, unknown>, holdHours = SERVICE_PAYMENT_HOLD_HOURS) {
  const explicitValue = String(requestRow?.payment_expires_at || "").trim();
  if (explicitValue) {
    return explicitValue;
  }

  const createdAt = String(requestRow?.created_at || "").trim();
  const anchor = createdAt ? new Date(createdAt) : new Date();
  anchor.setHours(anchor.getHours() + holdHours);
  return anchor.toISOString();
}

export function isDraftExpired(requestRow: Record<string, unknown>, now = new Date()) {
  const expiresAt = getDraftExpiryIso(requestRow);
  return new Date(expiresAt).getTime() <= now.getTime();
}

export function getDescriptionFieldValue(description: unknown, label: string) {
  const normalizedDescription = String(description || "");
  const normalizedLabel = String(label || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = normalizedDescription.match(new RegExp(`^${normalizedLabel}:\\s*(.+)$`, "im"));
  return match?.[1]?.trim() || "";
}

export function descriptionFieldIsYes(description: unknown, label: string) {
  return getDescriptionFieldValue(description, label).toLowerCase() === "yes";
}

export function extractKnownPlanFromTitle(title: unknown, knownPlans: string[]) {
  const normalizedTitle = String(title || "").trim();
  if (!normalizedTitle || !Array.isArray(knownPlans) || !knownPlans.length) {
    return "";
  }

  const lowerTitle = normalizedTitle.toLowerCase();
  for (const plan of knownPlans) {
    const normalizedPlan = String(plan || "").trim();
    if (!normalizedPlan) {
      continue;
    }

    const lowerPlan = normalizedPlan.toLowerCase();
    if (lowerTitle === lowerPlan || lowerTitle.startsWith(`${lowerPlan}:`)) {
      return normalizedPlan;
    }
  }

  return "";
}

export async function archiveAndDeletePaymentDraft(admin: any, requestRow: Record<string, unknown>, reason: string) {
  const attachmentPaths = getAttachmentPaths(requestRow?.attachment_paths);

  if (attachmentPaths.length > 0) {
    const { error: storageError } = await admin.storage
      .from("service-files")
      .remove(attachmentPaths);

    if (storageError) {
      throw new Error(storageError.message || "Unable to remove uploaded files for this draft.");
    }
  }

  const { error: cleanupEventError } = await admin
    .from("payment_draft_cleanup_events")
    .insert({
      service_request_id: requestRow.id,
      user_id: requestRow.user_id,
      category: requestRow.category || null,
      title: requestRow.title || null,
      reason,
      attachment_paths: attachmentPaths,
      snapshot: requestRow,
    });

  if (cleanupEventError) {
    throw new Error(cleanupEventError.message || "Unable to record payment draft cleanup.");
  }

  const { error: deleteError } = await admin
    .from("service_requests")
    .delete()
    .eq("id", requestRow.id)
    .eq("user_id", requestRow.user_id)
    .eq("status", "pending_payment");

  if (deleteError) {
    throw new Error(deleteError.message || "Unable to delete the payment draft.");
  }

  return {
    deleted_attachment_count: attachmentPaths.length,
  };
}