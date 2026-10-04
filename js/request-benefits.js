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

/** Internal/ops fields that should never appear as plain user-facing notes. */
export const REQUEST_INTERNAL_FIELDS = [
  ...REQUEST_BENEFIT_FIELDS,
  "Authorization agreement PDF",
  "Checkout session id",
  "Draft payment amount cents",
  "Draft payment currency",
  "Draft payment expires at",
  "Stripe checkout session id",
  "Stripe payment status",
  "Stripe payment intent id",
  "Stripe payment amount",
  "Stripe payment currency",
  "Payment finalized at",
  "Bundle source mixing request id",
  "Agent authorization confirmed",
  "Electronic signature",
  "Contact email",
  "Source form",
  "Revision rounds used",
  "Latest revision requested at",
  "Latest revision notes",
  "Revision over allowance",
  "Referral followup sent",
  "Referral friend discount reserved",
  "Referral friend discount cents",
  "Final version approved",
  "Final version approved at",
  "Referral ask emailed",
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
  // Some historical rows jammed many "Label: value" pairs onto one line.
  // Split on known labels first so each field can be filtered cleanly.
  let text = String(description || "").replace(/\r\n/g, "\n");
  const labels = REQUEST_INTERNAL_FIELDS
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  if (labels.length) {
    const labelPattern = new RegExp(`\\s+(?=(?:${labels.join("|")}):\\s*)`, "g");
    text = text.replace(labelPattern, "\n");
  }

  return text
    .split("\n")
    .map((line) => String(line || "").trim())
    .filter((trimmed) => {
      if (!trimmed) return false;
      return !REQUEST_INTERNAL_FIELDS.some((label) => {
        const prefix = `${label}:`;
        return trimmed.startsWith(prefix) || trimmed.toLowerCase().startsWith(prefix.toLowerCase());
      });
    })
    .join("\n")
    .trim();
}

/**
 * Extract known Label: value pairs from a request description (multi-line or jammed).
 * Returns a map of label -> value for structured UI display.
 */
export function parseDescriptionFields(description) {
  const fields = {};
  let text = String(description || "").replace(/\r\n/g, "\n");
  const allLabels = [
    ...REQUEST_INTERNAL_FIELDS,
    "Notes",
    "Selected plan",
    "Song count",
    "Project stage",
    "Priority need",
    "Artist name",
    "Filing scope",
    "Registration path",
    "Nature of authorship",
    "Work made for hire",
    "Publication status",
    "Year of creation / completion",
    "First publication date",
    "Nation of first publication",
    "Author citizenship / domicile",
    "Claimant setup",
    "Co-writers / producers",
    "Derivative / sampled work",
    "Bundle pricing requested",
  ];
  const sorted = allLabels
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  if (sorted.length) {
    const labelPattern = new RegExp(`\\s+(?=(?:${sorted.join("|")}):\\s*)`, "g");
    text = text.replace(labelPattern, "\n");
  }

  for (const line of text.split("\n")) {
    const trimmed = String(line || "").trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([^:]{2,80}):\s*(.+)$/);
    if (match) {
      fields[match[1].trim()] = match[2].trim();
    }
  }
  return fields;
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

function normalizeValue(value) {
  return String(value || "").trim().toLowerCase();
}

function inferSelectedPlanFromTitle(title) {
  const normalizedTitle = String(title || "").trim();
  const titlePrefix = normalizedTitle.includes(":")
    ? normalizedTitle.slice(0, normalizedTitle.indexOf(":"))
    : normalizedTitle;
  const normalizedPrefix = normalizeValue(titlePrefix);

  if (normalizedPrefix === "master only") {
    return "Master Only";
  }

  if (normalizedPrefix === "mix and master") {
    return "Mix and Master";
  }

  if (normalizedPrefix === "project bundle") {
    return "Project Bundle";
  }

  return "";
}

function normalizeAudioPlan(plan) {
  const normalizedPlan = normalizeValue(plan);

  if (normalizedPlan === "master only") {
    return "master_only";
  }

  if (normalizedPlan === "mix and master" || normalizedPlan === "mix plus master") {
    return "mix_and_master";
  }

  if (normalizedPlan === "project bundle") {
    return "project_bundle";
  }

  return "";
}

function normalizeProjectStage(stage) {
  const normalizedStage = normalizeValue(stage);

  if (normalizedStage === "ready-master") {
    return "master_only";
  }

  if (normalizedStage === "needs-mix-work") {
    return "mix_and_master";
  }

  if (normalizedStage === "project-planning") {
    return "project_bundle";
  }

  return "";
}

function normalizePriorityNeed(priorityNeed) {
  const normalizedPriorityNeed = normalizeValue(priorityNeed);

  if (normalizedPriorityNeed === "final-master") {
    return "master_only";
  }

  if (normalizedPriorityNeed === "mix-balance" || normalizedPriorityNeed === "low-end") {
    return "mix_and_master";
  }

  if (normalizedPriorityNeed === "cohesion") {
    return "project_bundle";
  }

  return "";
}

function parseSongCount(songCount) {
  const normalizedSongCount = normalizeValue(songCount);

  if (!normalizedSongCount) {
    return 0;
  }

  if (normalizedSongCount.startsWith("6+")) {
    return 6;
  }

  const match = normalizedSongCount.match(/^(\d+)/);
  return match ? Number(match[1]) : 0;
}

export function parseAudioRequestSnapshot(requestOrDescription, title = "") {
  const request = requestOrDescription && typeof requestOrDescription === "object"
    ? requestOrDescription
    : null;
  const description = request
    ? request.description || ""
    : String(requestOrDescription || "");
  const resolvedTitle = request ? request.title || "" : title;
  const selectedPlan = getDescriptionFieldValue(description, "Selected plan") || inferSelectedPlanFromTitle(resolvedTitle);
  const songCount = getDescriptionFieldValue(description, "Song count");
  const projectStage = getDescriptionFieldValue(description, "Project stage");
  const priorityNeed = getDescriptionFieldValue(description, "Priority need");

  return {
    selectedPlan,
    normalizedPlan: normalizeAudioPlan(selectedPlan),
    songCount,
    songCountValue: parseSongCount(songCount),
    projectStage,
    normalizedProjectStage: normalizeProjectStage(projectStage),
    priorityNeed,
    normalizedPriorityNeed: normalizePriorityNeed(priorityNeed),
  };
}

export function resolveRequestWorkflowKey(request) {
  const category = normalizeValue(request?.category);
  if (!category) {
    return "other";
  }

  if (category !== "mixing") {
    return category;
  }

  const snapshot = parseAudioRequestSnapshot(request);

  if (snapshot.normalizedPlan === "master_only") {
    return "mastering";
  }

  if (snapshot.normalizedPlan === "mix_and_master") {
    return "mixing";
  }

  if (snapshot.normalizedPlan === "project_bundle") {
    return "project_bundle";
  }

  if (snapshot.normalizedProjectStage === "project_bundle" || snapshot.songCountValue >= 2) {
    return "project_bundle";
  }

  if (snapshot.normalizedProjectStage === "master_only" || snapshot.normalizedPriorityNeed === "master_only") {
    return "mastering";
  }

  if (snapshot.normalizedProjectStage === "mix_and_master" || snapshot.normalizedPriorityNeed === "mix_and_master") {
    return "mixing";
  }

  return "mixing";
}

export function resolveAudioRequestCategoryLabel(request) {
  const workflowKey = resolveRequestWorkflowKey(request);

  if (workflowKey === "mastering") {
    return "Mastering";
  }

  if (workflowKey === "project_bundle") {
    return "Project bundle";
  }

  if (workflowKey === "mixing") {
    return "Mixing / mastering";
  }

  return "";
}
