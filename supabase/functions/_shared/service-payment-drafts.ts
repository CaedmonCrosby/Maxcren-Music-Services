// @ts-nocheck

export const SERVICE_PAYMENT_HOLD_HOURS = 48;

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

/** Separate Stems Return add-on: $9.00 per uploaded stem file */
export const STEMS_RETURN_CENTS_PER_FILE = 900;

/**
 * True when the mixing request asked for separate stems return.
 * Accepts structured description fields and format tokens.
 */
export function requestWantsStemsReturn(description: unknown): boolean {
  if (descriptionFieldIsYes(description, "Stems return")) return true;
  const formats = getDescriptionFieldValue(description, "Delivery formats").toLowerCase();
  if (formats.includes("stems-return") || formats.includes("stems return")) return true;
  const text = String(description || "").toLowerCase();
  // Fallback for older drafts that only listed the format token
  return /(^|\n)\s*delivery formats:.*\bstems-return\b/i.test(text)
    || /(^|\n)\s*stems return:\s*yes\b/i.test(text);
}

/**
 * Cents for Separate Stems Return based on description + uploaded attachments.
 * Master Only never gets this add-on. Count prefers explicit description field,
 * then attachment_paths length.
 */
export function getMixingStemsReturnAddonCents(requestRow: Record<string, unknown>): number {
  const planCode = String(requestRow?.payment_plan_code || "").trim();
  if (planCode === "Master Only") return 0;
  if (!requestWantsStemsReturn(requestRow?.description)) return 0;

  const explicitCount = Number(
    getDescriptionFieldValue(requestRow?.description, "Stems return file count") || 0,
  );
  const pathCount = getAttachmentPaths(requestRow).length;
  const fileCount = Number.isFinite(explicitCount) && explicitCount > 0
    ? explicitCount
    : pathCount;

  if (!Number.isFinite(fileCount) || fileCount <= 0) return 0;
  return Math.floor(fileCount) * STEMS_RETURN_CENTS_PER_FILE;
}

export function upsertDescriptionField(description: unknown, label: string, value: unknown) {
  const normalizedLabel = String(label || "").trim();
  const normalizedValue = value == null ? "" : String(value).trim();
  const prefix = `${normalizedLabel}:`;
  const nextLines: string[] = [];
  let replaced = false;

  for (const rawLine of String(description || "").split(/\r?\n/)) {
    const line = String(rawLine || "");
    if (line.startsWith(prefix)) {
      if (!replaced && normalizedValue) {
        nextLines.push(`${prefix} ${normalizedValue}`);
      }
      replaced = true;
      continue;
    }

    if (line.trim()) {
      nextLines.push(line);
    }
  }

  if (!replaced && normalizedValue) {
    nextLines.push(`${prefix} ${normalizedValue}`);
  }

  return nextLines.join("\n");
}

export function upsertDescriptionFields(description: unknown, fields: Record<string, unknown>) {
  return Object.entries(fields || {}).reduce(
    (nextDescription, [label, value]) => upsertDescriptionField(nextDescription, label, value),
    String(description || ""),
  );
}

export function isLegacyServiceRequestsSchemaError(error: unknown) {
  const message = String((error as { message?: string })?.message || "").toLowerCase();
  return message.includes("service_requests")
    && (message.includes("schema cache") || message.includes("column"));
}

export function isMissingRelationError(error: unknown, relationName: string) {
  const message = String((error as { message?: string })?.message || "").toLowerCase();
  const normalizedRelation = String(relationName || "").toLowerCase();
  return message.includes(`relation \"${normalizedRelation}\" does not exist`)
    || message.includes(`table \"${normalizedRelation}\" does not exist`)
    || message.includes(`could not find the table '${normalizedRelation}'`)
    || message.includes(`could not find the relation '${normalizedRelation}'`);
}

export function getStoredPaymentIntentId(requestRow: Record<string, unknown>) {
  return String(
    requestRow?.payment_intent_id
      || getDescriptionFieldValue(requestRow?.description, "Draft payment intent id")
      || getDescriptionFieldValue(requestRow?.description, "Stripe payment intent id")
      || "",
  ).trim();
}

export function getStoredReferralCreditAppliedCents(requestRow: Record<string, unknown>) {
  const candidate = Number(
    requestRow?.referral_credit_applied_cents
      || getDescriptionFieldValue(requestRow?.description, "Referral credit applied cents")
      || 0,
  );

  return Number.isFinite(candidate) && candidate > 0 ? Math.round(candidate) : 0;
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
  const reservedReferralCreditCents = getStoredReferralCreditAppliedCents(requestRow);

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

  if (cleanupEventError && !isMissingRelationError(cleanupEventError, "payment_draft_cleanup_events")) {
    throw new Error(cleanupEventError.message || "Unable to record payment draft cleanup.");
  }

  if (reservedReferralCreditCents > 0 && requestRow?.user_id) {
    // Use the atomic RPC so concurrent cancellations can't overwrite each other
    const { error: restoreError } = await admin.rpc("restore_referral_credits", {
      target_user_id: requestRow.user_id,
      amount_cents: Math.round(reservedReferralCreditCents),
    });

    if (restoreError) {
      throw new Error(restoreError.message || "Unable to restore reserved referral credits.");
    }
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
