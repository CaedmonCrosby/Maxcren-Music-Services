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
    const { data: profileRow, error: profileError } = await admin
      .from("profiles")
      .select("earned_credits")
      .eq("id", requestRow.user_id)
      .maybeSingle();

    if (profileError) {
      throw new Error(profileError.message || "Unable to restore reserved referral credits.");
    }

    const nextCredits = Number(Number(profileRow?.earned_credits || 0) + (reservedReferralCreditCents / 100)).toFixed(2);
    const { error: restoreError } = await admin
      .from("profiles")
      .update({ earned_credits: Number(nextCredits) })
      .eq("id", requestRow.user_id);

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