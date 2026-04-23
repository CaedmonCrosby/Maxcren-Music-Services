export const REQUEST_BENEFIT_FIELDS = [
  "Subscription benefits applied",
  "Subscription plan",
  "Subscriber discount percent",
  "Priority queue",
  "Revision policy",
  "Dedicated track manager",
  "Assigned track manager",
  "Guaranteed turnaround",
  "Monthly strategy consultation",
];

export function getDescriptionFieldValue(description, label) {
  const normalizedDescription = String(description || "");
  const normalizedLabel = String(label || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = normalizedDescription.match(new RegExp(`^${normalizedLabel}:\\s*(.+)$`, "im"));
  return match?.[1]?.trim() || "";
}

export function descriptionFieldIsYes(description, label) {
  return getDescriptionFieldValue(description, label).toLowerCase() === "yes";
}

export function upsertDescriptionField(description, label, value) {
  const normalizedLabel = String(label || "").trim();
  const normalizedValue = value == null ? "" : String(value).trim();
  const prefix = `${normalizedLabel}:`;
  const nextLines = [];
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

export function upsertDescriptionFields(description, fields) {
  return Object.entries(fields || {}).reduce(
    (nextDescription, [label, value]) => upsertDescriptionField(nextDescription, label, value),
    String(description || "")
  );
}

export function stripRequestInternalFields(description) {
  return String(description || "")
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = String(line || "").trim();
      if (!trimmed) {
        return false;
      }

      return !REQUEST_BENEFIT_FIELDS.some((label) => trimmed.startsWith(`${label}:`));
    })
    .join("\n");
}

export function parseRequestBenefitSnapshot(description) {
  const subscriptionPlan = getDescriptionFieldValue(description, "Subscription plan");
  const rawAssignedTrackManager = getDescriptionFieldValue(description, "Assigned track manager");
  const assignedTrackManager = rawAssignedTrackManager.toLowerCase() === "pending assignment"
    ? ""
    : rawAssignedTrackManager;

  return {
    subscriptionBenefitsApplied: descriptionFieldIsYes(description, "Subscription benefits applied") || Boolean(subscriptionPlan),
    subscriptionPlan,
    discountPercent: Number(getDescriptionFieldValue(description, "Subscriber discount percent") || 0),
    priorityQueue: descriptionFieldIsYes(description, "Priority queue"),
    revisionPolicy: getDescriptionFieldValue(description, "Revision policy"),
    dedicatedTrackManager: descriptionFieldIsYes(description, "Dedicated track manager"),
    assignedTrackManager,
    trackManagerPending: rawAssignedTrackManager.toLowerCase() === "pending assignment",
    guaranteedTurnaround: getDescriptionFieldValue(description, "Guaranteed turnaround"),
    monthlyStrategyConsultation:
      getDescriptionFieldValue(description, "Monthly strategy consultation").toLowerCase() === "included",
  };
}