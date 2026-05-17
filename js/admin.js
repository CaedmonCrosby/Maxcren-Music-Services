import { getAdminAnalytics, getProfile, isAdmin, requireAuth, signOut, supabase } from "./supabase-client.js";
import { formatLocalDateParts, formatLocalDateTime, getViewerTimeZone } from "./date-formatting.js";
import { renderFeedbackMessage } from "./error-reporting.js";
import {
  parseRequestBenefitSnapshot,
  resolveAudioRequestCategoryLabel,
  resolveRequestWorkflowKey,
  upsertDescriptionField,
} from "./request-benefits.js";

function t(key, fallback, vars) {
  return window.i18n?.t(key, fallback, vars) || fallback;
}

const CHECKPOINT_STAGES = {
  copyright: [
    { label: "Received" },
    { label: "Under Review" },
    { label: "Filing Prepared" },
    { label: "Submitted to USCO" },
    { label: "Certificate Issued" },
  ],
  mastering: [
    { label: "Received" },
    { label: "Mastering" },
    { label: "Quality Check" },
    { label: "Finished" },
  ],
  mixing: [
    { label: "Received" },
    { label: "Mixing" },
    { label: "Mastering" },
    { label: "Quality Check" },
    { label: "Finished" },
  ],
  project_bundle: [
    { label: "Received" },
    { label: "Project Review" },
    { label: "Production" },
    { label: "Mastering" },
    { label: "Delivery" },
  ],
  strategy: [
    { label: "Requested" },
    { label: "Scheduled" },
    { label: "Consultation Delivered" },
  ],
  technical: [
    { label: "Received" },
    { label: "Investigating" },
    { label: "In Progress" },
    { label: "Resolved" },
  ],
  distribution: [
    { label: "Reviewing" },
    { label: "Preparing Release" },
    { label: "Sent to Stores" },
    { label: "Live" },
  ],
  other: [
    { label: "Received" },
    { label: "In Progress" },
    { label: "Completed" },
  ],
};

const kpiActive = document.getElementById("kpi-active-customers");
const kpiRepeat = document.getElementById("kpi-repeat-clients");
const kpiTotal = document.getElementById("kpi-total-requests");
const kpiPending = document.getElementById("kpi-pending");
const patternBody = document.getElementById("pattern-body");
const notificationsBody = document.getElementById("notifications-body");
const requestsBody = document.getElementById("admin-requests-body");
const errorReportsList = document.getElementById("error-reports-list");
const errorReportsBadge = document.getElementById("error-reports-badge");
const adminFeedbackForm = document.getElementById("admin-feedback-popdown");
const adminFeedbackMessage = document.getElementById("admin-feedback-message");
const adminFeedbackShortcut = document.getElementById("admin-feedback-shortcut");
const adminFeedbackStatus = document.getElementById("admin-feedback-status");
const adminFeedbackSubmit = document.getElementById("admin-feedback-submit");
const adminFeedbackToggle = document.getElementById("admin-feedback-toggle");
const feedback = document.getElementById("admin-feedback");
const showFinishedToggle = document.getElementById("show-finished-toggle");
const requestsCountEl = document.getElementById("requests-count");
let currentRequests = [];
let showFinishedRequests = false;

const REQUEST_STATUS_OPTIONS = [
  { value: "pending_payment", label: "Pending payment" },
  { value: "pending_approval", label: "Pending approval" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const ACCOUNT_THEME_STORAGE_KEY = "maxcren-account-theme-v1";
const ACCOUNT_THEME_PRESETS = {
  midnight: { accent: "#58d0ff", glow: "#50f4d2", panel: "#162236" },
  graphite: { accent: "#ffb56b", glow: "#7b82ff", panel: "#241f29" },
  aurora: { accent: "#4decc6", glow: "#726fff", panel: "#102d39" },
  light: { accent: "#1a5cff", glow: "#8ac7ff", panel: "#f6f9ff" },
  custom: { accent: "#58d0ff", glow: "#50f4d2", panel: "#162236" },
};

function setFeedback(message, options = {}) {
  if (!feedback) return;
  renderFeedbackMessage(feedback, message, {
    isError: options.isError === true ? true : undefined,
    reportable: options.isWarning ? true : (options.reportable ?? "auto"),
    source: "Admin dashboard",
    reportContext: options.reportContext || null,
  });
}

async function openAdminFile(path, button) {
  if (!path) return;
  const idleLabel = button?.textContent || "Open";
  if (button) { button.disabled = true; button.textContent = "Opening..."; }
  try {
    const { data, error } = await supabase.storage.from("service-files").createSignedUrl(path, 60, { download: true });
    if (error) throw error;
    const win = window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    if (!win) {
      setFeedback("Pop-up was blocked. Allow pop-ups for this site to open files, or copy the file URL manually.", { isError: true });
    }
  } catch (err) {
    setFeedback(`Unable to open file: ${err.message || "Unknown error."}`, { isError: true });
  } finally {
    if (button) { button.disabled = false; button.textContent = idleLabel; }
  }
}

function normalizeAppearanceTheme(themePreference) {
  if (!themePreference || typeof themePreference !== "object") {
    return null;
  }

  const themeKey = Object.prototype.hasOwnProperty.call(ACCOUNT_THEME_PRESETS, themePreference.theme)
    ? themePreference.theme
    : null;

  if (!themeKey) {
    return null;
  }

  const custom = themePreference.custom && typeof themePreference.custom === "object"
    ? {
        accent: themePreference.custom.accent || ACCOUNT_THEME_PRESETS.custom.accent,
        glow: themePreference.custom.glow || ACCOUNT_THEME_PRESETS.custom.glow,
        panel: themePreference.custom.panel || ACCOUNT_THEME_PRESETS.custom.panel,
      }
    : null;

  return {
    theme: themeKey,
    custom: themeKey === "custom" ? custom || { ...ACCOUNT_THEME_PRESETS.custom } : null,
  };
}

function writeStoredAppearanceTheme(themePreference) {
  const normalizedTheme = normalizeAppearanceTheme(themePreference);
  if (!normalizedTheme) {
    return;
  }

  try {
    localStorage.setItem(ACCOUNT_THEME_STORAGE_KEY, JSON.stringify(normalizedTheme));
  } catch {
    // Ignore storage failures and keep the applied theme for the current session.
  }
}

function clearStoredAppearanceTheme() {
  try {
    localStorage.removeItem(ACCOUNT_THEME_STORAGE_KEY);
  } catch {
    // Ignore storage failures and leave the live theme state alone.
  }
}

function hexToRgb(hex) {
  const sanitized = String(hex || "").replace("#", "").trim();
  if (sanitized.length !== 6) return null;

  const value = Number.parseInt(sanitized, 16);
  if (Number.isNaN(value)) return null;

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function rgbaFromHex(hex, alpha) {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(88, 208, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function shadeHex(hex, multiplier = 1) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;

  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value * multiplier)));
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((value) => clamp(value).toString(16).padStart(2, "0"))
    .join("")}`;
}

function clearCustomThemeProperties() {
  const root = document.documentElement;
  [
    "--accent",
    "--accent-strong",
    "--accent-soft",
    "--border",
    "--panel",
    "--panel-soft",
    "--panel-elevated",
    "--bg-accent-1",
    "--bg-accent-2",
    "--topbar-bg",
    "--stat-bg",
  ].forEach((property) => root.style.removeProperty(property));
}

function applyAccountTheme(themePreference, { persistLocally = true } = {}) {
  const normalizedTheme = normalizeAppearanceTheme(themePreference);
  if (!normalizedTheme) {
    return;
  }

  const root = document.documentElement;
  root.dataset.theme = normalizedTheme.theme;

  if (normalizedTheme.theme !== "custom") {
    clearCustomThemeProperties();
    if (persistLocally) {
      writeStoredAppearanceTheme(normalizedTheme);
    }
    return;
  }

  const colors = normalizedTheme.custom || ACCOUNT_THEME_PRESETS.custom;
  root.style.setProperty("--accent", colors.accent);
  root.style.setProperty("--accent-strong", shadeHex(colors.accent, 0.88));
  root.style.setProperty("--accent-soft", rgbaFromHex(colors.accent, 0.16));
  root.style.setProperty("--border", rgbaFromHex(colors.accent, 0.18));
  root.style.setProperty("--panel", rgbaFromHex(colors.panel, 0.9));
  root.style.setProperty("--panel-soft", rgbaFromHex(colors.panel, 0.94));
  root.style.setProperty("--panel-elevated", rgbaFromHex(colors.panel, 0.98));
  root.style.setProperty("--bg-accent-1", rgbaFromHex(colors.glow, 0.22));
  root.style.setProperty("--bg-accent-2", rgbaFromHex(colors.accent, 0.16));
  root.style.setProperty("--topbar-bg", rgbaFromHex(colors.panel, 0.82));
  root.style.setProperty("--stat-bg", rgbaFromHex(colors.accent, 0.08));
  if (persistLocally) {
    writeStoredAppearanceTheme(normalizedTheme);
  }
}

function resetAccountThemeToDefault() {
  clearStoredAppearanceTheme();
  applyAccountTheme({ theme: "midnight", custom: null }, { persistLocally: false });
}

function setButtonLoading(button, loading, idleLabel, loadingLabel = "Working...") {
  if (!button) return;

  if (!button.dataset.idleLabel) {
    button.dataset.idleLabel = idleLabel || button.textContent || "";
  }

  button.disabled = Boolean(loading);
  button.textContent = loading ? loadingLabel : button.dataset.idleLabel;
}

function setAdminComposerFeedback(message, isError = false) {
  if (!adminFeedbackStatus) return;
  renderFeedbackMessage(adminFeedbackStatus, message, {
    isError,
    reportable: false,
    source: "Admin feedback",
  });
  adminFeedbackStatus.style.display = message ? "block" : "none";
  adminFeedbackStatus.classList.toggle("error", Boolean(message && isError));
}

function formatDate(value) {
  return formatLocalDateTime(value);
}

function formatDateParts(value) {
  return formatLocalDateParts(value, {
    emptyPrimary: "-",
    emptySecondary: "",
  });
}

function formatShortId(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return "";
  if (normalized.length <= 14) return normalized;
  return `${normalized.slice(0, 8)}...${normalized.slice(-4)}`;
}

function formatStatusLabel(status) {
  const normalized = String(status || "").trim();
  if (!normalized) return "-";
  const match = REQUEST_STATUS_OPTIONS.find((option) => option.value === normalized);
  if (match) return match.label;
  return normalized
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getRequestUserDisplay(item) {
  const email = String(item?.user_email || "").trim();
  const fullName = String(item?.profile_full_name || "").trim();
  const username = String(item?.profile_username || "").trim();
  const shortId = formatShortId(item?.user_id);

  if (email) {
    return {
      primary: email,
      secondary: fullName || (username ? `@${username}` : shortId ? `ID ${shortId}` : ""),
    };
  }

  if (fullName) {
    return {
      primary: fullName,
      secondary: username ? `@${username}` : shortId ? `ID ${shortId}` : "",
    };
  }

  if (username) {
    return {
      primary: `@${username}`,
      secondary: shortId ? `ID ${shortId}` : "",
    };
  }

  if (shortId) {
    return {
      primary: `User ${shortId}`,
      secondary: String(item.user_id || ""),
    };
  }

  return { primary: "-", secondary: "" };
}

function requestAllowsEmailUpdates(item) {
  return item?.profile_notify_by_email !== false;
}

function getNotificationSummary(item) {
  const payload = item?.payload;

  if (!payload || typeof payload !== "object") {
    return "-";
  }

  if (typeof payload.progress_update === "string" && payload.progress_update.trim()) {
    return payload.progress_update.trim();
  }

  if (typeof payload.status === "string" && payload.status.trim()) {
    return `Status: ${formatStatusLabel(payload.status.trim())}`;
  }

  return "-";
}

function buildBenefitPill(label, tone = "default") {
  const pill = document.createElement("span");
  pill.className = `benefit-pill ${tone}`;
  pill.textContent = label;
  return pill;
}

async function updateRequestDescription(requestId, nextDescription) {
  const { error } = await supabase
    .from("service_requests")
    .update({ description: nextDescription })
    .eq("id", requestId);

  if (error) {
    throw error;
  }
}

function renderPatterns(patterns) {
  if (!patternBody) return;
  patternBody.innerHTML = "";

  if (!patterns.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 2;
    cell.className = "muted";
    cell.textContent = "No data yet.";
    row.appendChild(cell);
    patternBody.appendChild(row);
    return;
  }

  patterns.forEach((item) => {
    const row = document.createElement("tr");

    const categoryCell = document.createElement("td");
    categoryCell.textContent = item.category || "uncategorized";

    const countCell = document.createElement("td");
    countCell.textContent = String(item.request_count || 0);

    row.append(categoryCell, countCell);
    patternBody.appendChild(row);
  });
}

function renderNotifications(items) {
  if (!notificationsBody) return;
  notificationsBody.innerHTML = "";

  if (!items.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "muted";
    cell.textContent = "No notifications sent yet.";
    row.appendChild(cell);
    notificationsBody.appendChild(row);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("tr");

    const requestCell = document.createElement("td");
    requestCell.textContent = item.service_request_id ? String(item.service_request_id) : "-";

    const channelCell = document.createElement("td");
    channelCell.textContent = item.channel || "-";

    const statusCell = document.createElement("td");
    statusCell.textContent = item.delivery_status || "-";

    const summaryCell = document.createElement("td");
    summaryCell.textContent = getNotificationSummary(item);

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(item.sent_at);

    row.append(requestCell, channelCell, statusCell, summaryCell, dateCell);
    notificationsBody.appendChild(row);
  });
}

async function getEdgeFunctionErrorMessage(error, fallbackMessage) {
  const directMessage = String(error?.message || "").trim();

  if (error?.context) {
    try {
      const cloned = typeof error.context.clone === "function"
        ? error.context.clone()
        : error.context;
      const payload = await cloned.json();
      const detailedMessage = String(payload?.error || payload?.message || "").trim();
      if (detailedMessage) {
        return detailedMessage;
      }
    } catch {
      // Ignore JSON parse failures and fall back to the generic message.
    }
  }

  return directMessage || fallbackMessage;
}

async function getRequestContext(requestId) {
  const cached = currentRequests.find((item) => Number(item.id) === Number(requestId));
  if (cached?.user_id) {
    return cached;
  }

  const { data, error } = await supabase
    .from("service_requests")
    .select("id, user_id, title, category, status, notify_by_email")
    .eq("id", requestId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

function buildNotificationReportContext(payload = {}, details = {}) {
  const typeLabel = typeof payload.type === "string" && payload.type
    ? payload.type.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
    : "Status update";
  return {
    "Request ID": payload.request_id,
    "Notification type": typeLabel,
    "Target status": payload.status ? formatStatusLabel(payload.status) : "",
    "Progress update": payload.progress_update || "",
    Channel: details.channel || "",
    "Delivery status": details.delivery_status || "",
    Fallback: details.fallback ? "yes" : "no",
    Warning: details.warning ? "yes" : "no",
    Error: details.error || "",
  };
}

async function persistNotificationFallback(requestId, payload, failureMessage) {
  try {
    const requestItem = await getRequestContext(requestId);

    if (!requestItem?.user_id) {
      return {
        ok: false,
        error: failureMessage || "Unable to save the notification fallback entry.",
        reportContext: buildNotificationReportContext(payload, { error: failureMessage }),
      };
    }

    const { error } = await supabase.from("notification_events").insert({
      user_id: requestItem.user_id,
      service_request_id: requestId,
      channel: "portal",
      delivery_status: "sent",
      payload: {
        type: payload.type || "status_update",
        status: payload.status || null,
        progress_update: payload.progress_update || null,
        fallback_reason: failureMessage || null,
      },
    });

    if (error) {
      return {
        ok: false,
        error: failureMessage
          ? `${failureMessage} A fallback log entry could not be saved: ${error.message}`
          : error.message,
        reportContext: buildNotificationReportContext(payload, {
          channel: "portal",
          delivery_status: "failed",
          error: error.message || failureMessage,
        }),
      };
    }

    const actionLabel = payload.type === "progress_update" ? "Progress update" : "Status update";
    return {
      ok: true,
      fallback: true,
      warning: true,
      channel: "portal",
      delivery_status: "sent",
      message: payload.type === "progress_update"
        ? `${actionLabel} saved to the client portal after the direct function call failed.`
        : `${actionLabel} saved to the client portal, but the direct delivery path could not be confirmed.`,
      reportContext: buildNotificationReportContext(payload, {
        channel: "portal",
        delivery_status: "sent",
        fallback: true,
        error: failureMessage,
      }),
    };
  } catch (error) {
    return {
      ok: false,
      error: failureMessage || error?.message || "Unable to save the notification fallback entry.",
      reportContext: buildNotificationReportContext(payload, {
        channel: "portal",
        delivery_status: "failed",
        error: failureMessage || error?.message || "Unable to save the notification fallback entry.",
      }),
    };
  }
}

async function invokeServiceUpdate(payload, fallbackMessage) {
  try {
    const { data, error } = await supabase.functions.invoke("notify-service-update", {
      body: payload,
    });

    if (error) {
      const detailedMessage = await getEdgeFunctionErrorMessage(error, fallbackMessage);
      return await persistNotificationFallback(payload.request_id, payload, detailedMessage);
    }

    if (data?.ok === false) {
      const detailedMessage = data.message || data.error || fallbackMessage;

      if (!data.fatal) {
        return {
          ok: true,
          warning: true,
          channel: data.channel,
          delivery_status: data.delivery_status,
          message: detailedMessage,
          reportContext: buildNotificationReportContext(payload, {
            channel: data.channel,
            delivery_status: data.delivery_status,
            warning: true,
            error: data.error || data.notification_event_error || "",
          }),
        };
      }

      return {
        ok: false,
        error: detailedMessage,
        channel: data.channel,
        delivery_status: data.delivery_status,
        reportContext: buildNotificationReportContext(payload, {
          channel: data.channel,
          delivery_status: data.delivery_status,
          error: data.error || data.notification_event_error || detailedMessage,
        }),
      };
    }

    return {
      ok: true,
      ...(data || {}),
      reportContext: buildNotificationReportContext(payload, {
        channel: data?.channel,
        delivery_status: data?.delivery_status,
      }),
    };
  } catch (error) {
    const detailedMessage = await getEdgeFunctionErrorMessage(error, fallbackMessage);
    return await persistNotificationFallback(payload.request_id, payload, detailedMessage);
  }
}

async function sendProgressUpdate(requestId, message) {
  return await invokeServiceUpdate(
    {
      request_id: requestId,
      progress_update: message,
      type: "progress_update",
    },
    "Unable to send progress update."
  );
}

async function sendStatusUpdate(requestId, status, message = "") {
  return await invokeServiceUpdate(
    {
      request_id: requestId,
      status,
      progress_update: message || undefined,
      type: "status_update",
    },
    "Unable to send status update."
  );
}

async function updateStatus(requestId, newStatus) {
  const { error } = await supabase
    .from("service_requests")
    .update({ status: newStatus })
    .eq("id", requestId);

  if (error) throw error;
}

async function advanceCheckpoint(requestId, currentCheckpoint, maxStage, currentStatus = "active") {
  const newCheckpoint = Math.min(currentCheckpoint + 1, maxStage);
  const willComplete = newCheckpoint >= maxStage;
  const nextStatus = willComplete ? "completed" : currentStatus;

  const { error } = await supabase
    .from("service_requests")
    .update({ current_checkpoint: newCheckpoint, status: nextStatus })
    .eq("id", requestId);

  if (error) throw error;
  return { checkpoint: newCheckpoint, status: nextStatus, completed: willComplete };
}

// Make all async functions globally available for event handlers
window.updateStatus = updateStatus;
window.advanceCheckpoint = advanceCheckpoint;
window.sendProgressUpdate = sendProgressUpdate;
window.sendStatusUpdate = sendStatusUpdate;

function getStagesForRequest(request) {
  const workflowKey = resolveRequestWorkflowKey(request);
  return CHECKPOINT_STAGES[workflowKey] || CHECKPOINT_STAGES.other;
}

function renderRequests(items) {
  if (!requestsBody) return;
  currentRequests = Array.isArray(items) ? items.slice() : [];
  requestsBody.innerHTML = "";

  if (requestsCountEl) {
    const count = currentRequests.length;
    requestsCountEl.textContent = count === 0
      ? "No requests"
      : `${count} request${count !== 1 ? "s" : ""}${showFinishedRequests ? "" : " (active only)"}`;
  }

  if (!items.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 9;
    cell.className = "muted";
    cell.textContent = showFinishedRequests ? "No requests available." : "No active requests. Check \"Show completed & cancelled\" to see finished ones.";
    row.appendChild(cell);
    requestsBody.appendChild(row);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("tr");

    const idCell = document.createElement("td");
    idCell.textContent = String(item.id);

    const userCell = document.createElement("td");
    const userStack = document.createElement("div");
    userStack.className = "request-user";

    const userPrimary = document.createElement("div");
    userPrimary.className = "request-user-primary";
    userPrimary.textContent = getRequestUserDisplay(item).primary;

    userStack.appendChild(userPrimary);

    if (getRequestUserDisplay(item).secondary) {
      const userSecondary = document.createElement("div");
      userSecondary.className = "request-user-secondary";
      userSecondary.textContent = getRequestUserDisplay(item).secondary;
      userStack.appendChild(userSecondary);
    }

    userCell.appendChild(userStack);

    const titleCell = document.createElement("td");
    const titleStack = document.createElement("div");
    titleStack.className = "request-title";

    const titlePrimary = document.createElement("div");
    titlePrimary.className = "request-title-primary";
    titlePrimary.textContent = item.title || "-";
    titleStack.appendChild(titlePrimary);

    if (item.description) {
      const titleSecondary = document.createElement("div");
      titleSecondary.className = "request-title-secondary";
      titleSecondary.textContent = String(item.description).trim().split(/\r?\n/)[0];
      titleStack.appendChild(titleSecondary);
    }

    titleCell.appendChild(titleStack);

    const categoryCell = document.createElement("td");
    const categoryPill = document.createElement("span");
    categoryPill.className = "category-pill";
    categoryPill.textContent = resolveAudioRequestCategoryLabel(item) || item.category || "-";
    categoryCell.appendChild(categoryPill);

    const statusCell = document.createElement("td");
    const actionsDiv = document.createElement("div");
    actionsDiv.className = "status-actions";

    const select = document.createElement("select");
    select.className = "status-select";
    select.dataset.requestId = String(item.id);

    REQUEST_STATUS_OPTIONS.forEach(({ value, label }) => {
      // Quick Help Desk (technical support) is free — pending_payment does not apply
      if (value === "pending_payment" && item.category === "technical") return;
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      if (item.status === value) {
        option.selected = true;
      }
      select.appendChild(option);
    });

    const progressBtn = document.createElement("button");
    progressBtn.className = "text-button send-update-btn";
    progressBtn.textContent = "Send Update";
    progressBtn.dataset.requestId = String(item.id);
    progressBtn.title = "Send progress update to client";

    actionsDiv.appendChild(select);
    actionsDiv.appendChild(progressBtn);
    statusCell.appendChild(actionsDiv);

    const benefitsCell = document.createElement("td");
    const benefitSnapshot = parseRequestBenefitSnapshot(item.description || "");

    if (benefitSnapshot.subscriptionBenefitsApplied) {
      const benefitStack = document.createElement("div");
      benefitStack.className = "benefit-stack";

      if (benefitSnapshot.subscriptionPlan) {
        benefitStack.appendChild(buildBenefitPill(benefitSnapshot.subscriptionPlan, "plan"));
      }

      if (benefitSnapshot.discountPercent > 0) {
        benefitStack.appendChild(buildBenefitPill(`${benefitSnapshot.discountPercent}% off`, "discount"));
      }

      if (benefitSnapshot.priorityQueue) {
        benefitStack.appendChild(buildBenefitPill("Priority queue", "priority"));
      }

      if (benefitSnapshot.guaranteedTurnaround) {
        benefitStack.appendChild(buildBenefitPill(benefitSnapshot.guaranteedTurnaround));
      }

      if (benefitSnapshot.dedicatedTrackManager) {
        benefitStack.appendChild(
          buildBenefitPill(
            benefitSnapshot.assignedTrackManager
              ? `Manager: ${benefitSnapshot.assignedTrackManager}`
              : "Manager pending",
            benefitSnapshot.assignedTrackManager ? "manager" : "pending"
          )
        );

        const assignManagerBtn = document.createElement("button");
        assignManagerBtn.type = "button";
        assignManagerBtn.className = "text-button assign-manager-btn";
        assignManagerBtn.dataset.requestId = String(item.id);
        assignManagerBtn.dataset.requestDescription = item.description || "";
        assignManagerBtn.textContent = benefitSnapshot.assignedTrackManager ? "Change manager" : "Assign manager";
        benefitStack.appendChild(assignManagerBtn);
      }

      if (benefitSnapshot.monthlyStrategyConsultation || item.category === "strategy") {
        benefitStack.appendChild(buildBenefitPill("Strategy consult", "strategy"));
      }

      benefitsCell.appendChild(benefitStack);
    } else {
      const emptyState = document.createElement("span");
      emptyState.className = "request-empty";
      emptyState.textContent = "Standard request";
      benefitsCell.appendChild(emptyState);
    }

    // Checkpoint / Progress column
    const checkpointCell = document.createElement("td");
    const stages = getStagesForRequest(item);
    const checkpoint = item.current_checkpoint ?? 0;
    const maxStage = stages.length - 1;

    const controls = document.createElement("div");
    controls.className = "checkpoint-controls";

    const labelEl = document.createElement("div");
    labelEl.className = "checkpoint-label";
    labelEl.innerHTML = `<strong>${stages[Math.min(checkpoint, maxStage)].label}</strong> (${Math.min(checkpoint + 1, stages.length)}/${stages.length})`;
    controls.appendChild(labelEl);

    if (item.status === "pending_approval") {
      const activateBtn = document.createElement("button");
      activateBtn.type = "button";
      activateBtn.className = "checkpoint-btn checkpoint-start-btn";
      activateBtn.textContent = "Start request";
      activateBtn.dataset.requestId = String(item.id);
      controls.appendChild(activateBtn);
    } else if (item.status === "active" && checkpoint < maxStage) {
      const advBtn = document.createElement("button");
      advBtn.type = "button";
      advBtn.className = "checkpoint-btn";
      advBtn.textContent = `→ ${stages[checkpoint + 1].label}`;
      advBtn.dataset.requestId = String(item.id);
      advBtn.dataset.currentCheckpoint = String(checkpoint);
      advBtn.dataset.maxStage = String(maxStage);
      advBtn.dataset.currentStatus = item.status;
      advBtn.dataset.nextStageLabel = stages[checkpoint + 1].label;
      advBtn.dataset.reachesFinal = String(checkpoint + 1 >= maxStage);
      controls.appendChild(advBtn);
    } else if (item.status === "completed") {
      const done = document.createElement("span");
      done.className = "checkpoint-label";
      done.style.color = "var(--accent)";
      done.textContent = "All stages complete";
      controls.appendChild(done);
    }

    checkpointCell.appendChild(controls);

    const createdCell = document.createElement("td");
    const createdStack = document.createElement("div");
    createdStack.className = "request-created";
    const createdParts = formatDateParts(item.created_at);
    createdStack.title = formatDate(item.created_at);

    const createdPrimary = document.createElement("time");
    createdPrimary.className = "request-created-primary";
    createdPrimary.dateTime = item.created_at || "";
    createdPrimary.textContent = createdParts.primary;
    createdStack.appendChild(createdPrimary);

    if (createdParts.secondary) {
      const createdSecondary = document.createElement("span");
      createdSecondary.className = "request-created-secondary";
      createdSecondary.textContent = createdParts.secondary;
      createdStack.appendChild(createdSecondary);
    }

    createdCell.appendChild(createdStack);

    const filesCell = document.createElement("td");
    filesCell.className = "request-files";
    const paths = Array.isArray(item.attachment_paths)
      ? item.attachment_paths.filter(Boolean)
      : [];
    if (paths.length === 0) {
      const empty = document.createElement("span");
      empty.className = "request-empty";
      empty.textContent = "None";
      filesCell.appendChild(empty);
    } else {
      const stack = document.createElement("div");
      stack.className = "file-button-stack";
      paths.forEach((path, index) => {
        const fileName = path.split("/").pop() || `File ${index + 1}`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "text-button open-file-btn";
        btn.textContent = `File ${index + 1}`;
        btn.title = fileName;
        btn.addEventListener("click", () => openAdminFile(path, btn));
        stack.appendChild(btn);
      });
      filesCell.appendChild(stack);
    }

    row.append(idCell, userCell, titleCell, categoryCell, statusCell, benefitsCell, checkpointCell, filesCell, createdCell);

    requestsBody.appendChild(row);
  });

  // Status change handlers
  const inFlightStatusUpdates = new Set();
  requestsBody.querySelectorAll(".status-select").forEach((select) => {
    select.addEventListener("change", async () => {
      const requestId = Number(select.dataset.requestId);
      if (inFlightStatusUpdates.has(requestId)) return;
      inFlightStatusUpdates.add(requestId);
      select.disabled = true;
      try {
        await window.updateStatus(requestId, select.value);
        const statusLabel = formatStatusLabel(select.value).toLowerCase();
        const updateResult = await window.sendStatusUpdate(
          requestId,
          select.value,
          select.value === "completed" ? undefined : `Your request status is now ${statusLabel}.`
        );
        setFeedback(
          updateResult?.ok === false
            ? updateResult.error || "Status updated, but the notification could not be delivered."
            : updateResult?.message || "Status updated successfully.",
          {
            isError: updateResult?.ok === false,
            isWarning: updateResult?.ok !== false && Boolean(updateResult?.warning),
            reportContext: updateResult?.reportContext,
          }
        );
        await loadRequestsAndNotifications();
      } catch (error) {
        setFeedback(error.message || "Unable to update status.", {
          isError: true,
          reportContext: buildNotificationReportContext({ request_id: requestId, status: select.value, type: "status_update" }, {
            error: error.message || "Unable to update status.",
          }),
        });
      } finally {
        inFlightStatusUpdates.delete(requestId);
        select.disabled = false;
      }
    });
  });

  // Checkpoint advance handlers
  requestsBody.querySelectorAll(".checkpoint-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId = Number(btn.dataset.requestId);
      const currentCheckpoint = Number(btn.dataset.currentCheckpoint);
      const maxStage = Number(btn.dataset.maxStage);
      const currentStatus = btn.dataset.currentStatus || "active";
      const nextStageLabel = btn.dataset.nextStageLabel || "next checkpoint";

      try {
        btn.disabled = true;
        btn.textContent = "Advancing...";
        const result = await window.advanceCheckpoint(requestId, currentCheckpoint, maxStage, currentStatus);
        let notificationResult = { ok: true };

        if (result.completed) {
          notificationResult = await window.sendStatusUpdate(
            requestId,
            "completed"
          );
        } else {
          const progressMessage = `Progress update: moved to ${nextStageLabel}.`;
          notificationResult = await window.sendProgressUpdate(requestId, progressMessage);
        }

        if (result.completed) {
          setFeedback(
            notificationResult?.ok === false
              ? notificationResult.error || "Checkpoint advanced, but the completion notification was not delivered."
              : notificationResult?.message || "Checkpoint advanced and request automatically marked completed.",
            {
              isError: notificationResult?.ok === false,
              isWarning: notificationResult?.ok !== false && Boolean(notificationResult?.warning),
              reportContext: notificationResult?.reportContext,
            }
          );
        } else {
          setFeedback(
            notificationResult?.ok === false
              ? notificationResult.error || "Checkpoint advanced, but the progress notification was not delivered."
              : notificationResult?.message || "Checkpoint advanced successfully.",
            {
              isError: notificationResult?.ok === false,
              isWarning: notificationResult?.ok !== false && Boolean(notificationResult?.warning),
              reportContext: notificationResult?.reportContext,
            }
          );
        }

        await loadRequestsAndNotifications();
      } catch (error) {
        setFeedback(error.message || "Unable to advance checkpoint.", {
          isError: true,
          reportContext: { Error: error.message || "Unable to advance checkpoint." },
        });
      }
    });
  });

  requestsBody.querySelectorAll(".checkpoint-start-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId = Number(btn.dataset.requestId);

      try {
        btn.disabled = true;
        btn.textContent = "Starting...";
        await window.updateStatus(requestId, "active");
        const notificationResult = await window.sendStatusUpdate(
          requestId,
          "active",
          "Your request is now active."
        );

        setFeedback(
          notificationResult?.ok === false
            ? notificationResult.error || "Request activated, but the status notification was not delivered."
            : notificationResult?.message || "Request activated successfully.",
          {
            isError: notificationResult?.ok === false,
            isWarning: notificationResult?.ok !== false && Boolean(notificationResult?.warning),
            reportContext: notificationResult?.reportContext,
          }
        );

        await loadRequestsAndNotifications();
      } catch (error) {
        setFeedback(error.message || "Unable to activate this request.", {
          isError: true,
          reportContext: buildNotificationReportContext({ request_id: requestId, status: "active", type: "status_update" }, {
            error: error.message || "Unable to activate this request.",
          }),
        });
      }
    });
  });

  // Send update handlers
  requestsBody.querySelectorAll(".send-update-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId = Number(btn.dataset.requestId);
      const message = prompt(t("admin.prompt.progress_update", "Enter progress update message for the client:"));
      if (message && message.trim()) {
        try {
          const result = await window.sendProgressUpdate(requestId, message.trim());
          setFeedback(
            result?.ok === false
              ? result.error || "Progress update could not be delivered automatically."
              : result?.message || "Progress update sent to client.",
            {
              isError: result?.ok === false,
              isWarning: result?.ok !== false && Boolean(result?.warning),
              reportContext: result?.reportContext,
            }
          );
          await loadRequestsAndNotifications();
        } catch (error) {
          setFeedback(error.message || "Unable to send progress update.", {
            isError: true,
            reportContext: buildNotificationReportContext({ request_id: requestId, progress_update: message.trim(), type: "progress_update" }, {
              error: error.message || "Unable to send progress update.",
            }),
          });
        }
      }
    });
  });

  requestsBody.querySelectorAll(".assign-manager-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId = Number(btn.dataset.requestId || "0");
      const currentDescription = btn.dataset.requestDescription || "";
      const nextManagerName = prompt("Assign a dedicated track manager to this request:");

      if (!requestId || !nextManagerName || !nextManagerName.trim()) {
        return;
      }

      try {
        btn.dataset.idleLabel = btn.textContent || "Assign manager";
        btn.disabled = true;
        btn.textContent = "Saving...";
        const nextDescription = upsertDescriptionField(
          currentDescription,
          "Assigned track manager",
          nextManagerName.trim(),
        );
        await updateRequestDescription(requestId, nextDescription);
        setFeedback("Track manager assigned successfully.");
        await loadRequestsAndNotifications();
      } catch (error) {
        setFeedback(error.message || "Unable to assign the track manager.");
      } finally {
        btn.disabled = false;
        btn.textContent = btn.textContent === "Saving..." ? (btn.dataset.idleLabel || "Assign manager") : btn.textContent;
      }
    });
  });
}

function shouldFallbackAdminRequests(error) {
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("structure of query does not match function result type") ||
    message.includes("return type mismatch") ||
    message.includes("could not find the function public.get_admin_requests") ||
    message.includes("function public.get_admin_requests") ||
    message.includes("authorization") ||
    message.includes("auth") ||
    message.includes("not authorized")
  );
}

async function fetchAdminRequests() {
  // Ensure session is fresh before calling RPC
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new Error("Session expired. Please log in again.");
  }

  // Refresh the session to ensure token is valid
  const { error: refreshError } = await supabase.auth.refreshSession({
    refresh_token: sessionData.session.refresh_token,
  });
  if (refreshError) {
    // If refresh fails, try with current session
    console.warn("Session refresh failed:", refreshError.message);
  }

  const rpcResult = await supabase.rpc("get_admin_requests");

  if (!rpcResult.error) {
    return rpcResult;
  }

  if (!shouldFallbackAdminRequests(rpcResult.error)) {
    return rpcResult;
  }

  const fallbackResult = await supabase
    .from("service_requests")
    .select("id, user_id, title, category, description, status, notify_by_email, current_checkpoint, created_at, attachment_paths")
    .not("status", "in", showFinishedRequests ? "()" : "(completed,cancelled)")
    .order("created_at", { ascending: false })
    .limit(150);

  if (fallbackResult.error) {
    return rpcResult;
  }

  const fallbackRequests = (fallbackResult.data || []).map((item) => ({
    ...item,
    user_email: null,
  }));

  return {
    data: fallbackRequests,
    error: null,
  };
}

async function hydrateRequestDescriptions(requests) {
  const requestIds = (requests || [])
    .map((item) => Number(item?.id || 0))
    .filter(Boolean);

  if (!requestIds.length) {
    return requests || [];
  }

  const { data, error } = await supabase
    .from("service_requests")
    .select("id, description, attachment_paths")
    .in("id", requestIds);

  if (error) {
    return requests || [];
  }

  const descriptionsById = new Map((data || []).map((item) => [Number(item.id), item.description || ""]));
  const attachmentsById = new Map((data || []).map((item) => [Number(item.id), item.attachment_paths || []]));
  return (requests || []).map((item) => ({
    ...item,
    description: descriptionsById.get(Number(item.id)) || item.description || "",
    attachment_paths: attachmentsById.get(Number(item.id)) ?? item.attachment_paths ?? [],
  }));
}

async function hydrateRequestUsers(requests) {
  const userIds = Array.from(new Set(
    (requests || [])
      .map((item) => String(item?.user_id || "").trim())
      .filter(Boolean)
  ));

  if (!userIds.length) {
    return requests || [];
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, username, full_name, preferred_contact, notify_by_email")
    .in("id", userIds);

  if (error) {
    return requests || [];
  }

  const profilesById = new Map((data || []).map((item) => [String(item.id), item]));
  return (requests || []).map((item) => {
    const profile = profilesById.get(String(item?.user_id || ""));
    return {
      ...item,
      profile_username: profile?.username || "",
      profile_full_name: profile?.full_name || "",
      profile_preferred_contact: profile?.preferred_contact || "email",
      profile_notify_by_email: profile?.notify_by_email !== false,
    };
  });
}

async function hydrateAdminRequests(requests) {
  const withDescriptions = await hydrateRequestDescriptions(requests || []);
  return await hydrateRequestUsers(withDescriptions);
}

async function loadAdminAnalytics() {
  try {
    const analytics = await getAdminAnalytics();
    const summary = analytics?.summary || {};

    if (kpiActive) kpiActive.textContent = summary.active_customers || 0;
    if (kpiRepeat) kpiRepeat.textContent = summary.repeat_clients || 0;
    if (kpiTotal) kpiTotal.textContent = summary.total_requests || 0;
    if (kpiPending) kpiPending.textContent = summary.pending_approval || 0;

    renderPatterns(analytics?.service_patterns || []);
  } catch (err) {
    renderPatterns([]);
    throw err;
  }
}

async function loadErrorReports() {
  if (!errorReportsList) return;

  const { data, error } = await supabase
    .from("feedback_submissions")
    .select("id, created_at, page, message, report_context, user_email")
    .eq("kind", "issue")
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    errorReportsList.innerHTML = `<p class="muted" style="margin:0; font-size:0.875rem;">Failed to load: ${error.message}</p>`;
    return;
  }

  const items = data || [];

  if (errorReportsBadge) {
    if (items.length > 0) {
      errorReportsBadge.textContent = `${items.length} report${items.length === 1 ? "" : "s"}`;
      errorReportsBadge.removeAttribute("hidden");
    } else {
      errorReportsBadge.setAttribute("hidden", "");
    }
  }

  if (!items.length) {
    errorReportsList.innerHTML = `<p class="muted" style="margin:0; font-size:0.875rem;">No error reports yet.</p>`;
    return;
  }

  errorReportsList.replaceChildren();
  for (const item of items) {
    const card = document.createElement("div");
    card.style.cssText = "border:1px solid rgba(255,45,85,0.3); border-radius:10px; padding:0.7rem 0.85rem; margin-bottom:0.55rem; background:rgba(255,45,85,0.07);";

    const header = document.createElement("div");
    header.style.cssText = "display:flex; align-items:flex-start; justify-content:space-between; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.35rem;";

    const meta = document.createElement("span");
    meta.style.cssText = "font-size:0.78rem; color:var(--muted); line-height:1.4;";
    const pageLabel = item.page ? ` · ${item.page}` : "";
    const emailLabel = item.user_email ? ` · ${item.user_email}` : "";
    meta.textContent = `${formatDate(item.created_at)}${pageLabel}${emailLabel}`;

    const tag = document.createElement("span");
    tag.style.cssText = "font-size:0.72rem; color:#ff6e7c; font-weight:700; white-space:nowrap; text-transform:uppercase; letter-spacing:0.05em;";
    tag.textContent = "Error report";

    header.append(meta, tag);

    const msg = document.createElement("p");
    msg.style.cssText = "margin:0; font-size:0.875rem; white-space:pre-line; line-height:1.5;";
    msg.textContent = item.message;

    card.append(header, msg);

    const contextLines = item.report_context?.context_lines;
    if (Array.isArray(contextLines) && contextLines.length > 0) {
      const pre = document.createElement("pre");
      pre.style.cssText = "margin:0.45rem 0 0; padding:0.45rem 0.7rem; font-size:0.74rem; background:rgba(0,0,0,0.22); border-radius:6px; overflow-x:auto; color:var(--muted); white-space:pre-wrap; word-break:break-word;";
      pre.textContent = contextLines.join("\n");
      card.appendChild(pre);
    }

    errorReportsList.appendChild(card);
  }
}

async function loadRequestsAndNotifications() {
  const { data: { user: currentUser } } = await supabase.auth.getUser();

  let notifQuery = supabase
    .from("notification_events")
    .select("service_request_id, channel, delivery_status, payload, sent_at, service_requests!left(status)")
    .order("sent_at", { ascending: false })
    .limit(50);

  if (currentUser?.id) {
    notifQuery = notifQuery.neq("user_id", currentUser.id);
  }

  const [requestsResult, notificationsResult] = await Promise.allSettled([
    fetchAdminRequests(),
    notifQuery,
    loadErrorReports(),
  ]);

  if (requestsResult.status === "fulfilled") {
    const { data: requests, error: requestError } = requestsResult.value;
    if (requestError) {
      setFeedback(`Requests failed to load: ${requestError.message || "Unknown error."}`);
      renderRequests([]);
    } else {
      const FINISHED = new Set(["completed", "cancelled"]);
      const filtered = showFinishedRequests
        ? (requests || [])
        : (requests || []).filter((r) => !FINISHED.has(r.status));
      renderRequests(await hydrateAdminRequests(filtered));
    }
  } else {
    setFeedback(`Requests failed to load: ${requestsResult.reason?.message || "Unknown error."}`);
    renderRequests([]);
  }

  if (notificationsResult.status === "fulfilled") {
    const { data: rawNotifications, error: notificationError } = notificationsResult.value;
    if (notificationError) {
      setFeedback(`Notifications failed to load: ${notificationError.message || "Unknown error."}`);
      renderNotifications([]);
    } else {
      const CLOSED = new Set(["completed", "cancelled"]);
      const notifications = (rawNotifications || [])
        .filter((n) => {
          const reqStatus = n.service_requests?.status;
          return !reqStatus || !CLOSED.has(reqStatus);
        })
        .map(({ service_requests: _sr, ...rest }) => rest);
      renderNotifications(notifications);
    }
  } else {
    setFeedback(`Notifications failed to load: ${notificationsResult.reason?.message || "Unknown error."}`);
    renderNotifications([]);
  }
}

async function init() {
  if (adminFeedbackShortcut) {
    adminFeedbackShortcut.textContent = `Press ${window.MaxcrenFeedback?.getShortcutLabel?.() || "Ctrl + Enter"} to send`;
  }

  window.MaxcrenFeedback?.initKindPickers?.(adminFeedbackForm || document);

  document.getElementById("admin-logout-btn")?.addEventListener("click", async () => {
    await signOut();
    window.location.href = "/";
  });

  adminFeedbackToggle?.addEventListener("click", () => {
    if (!adminFeedbackForm) return;

    window.MaxcrenFeedback?.initKindPickers?.(adminFeedbackForm);
    const nextState = !adminFeedbackForm.classList.contains("active");
    adminFeedbackForm.classList.toggle("active", nextState);
    adminFeedbackToggle.setAttribute("aria-expanded", nextState ? "true" : "false");

    if (nextState) {
      adminFeedbackMessage?.focus();
    }
  });

  document.addEventListener("click", (event) => {
    if (!adminFeedbackForm || !adminFeedbackToggle || !adminFeedbackForm.classList.contains("active")) {
      return;
    }

    const clickedInsidePanel = adminFeedbackForm.contains(event.target);
    const clickedToggle = adminFeedbackToggle.contains(event.target);
    if (!clickedInsidePanel && !clickedToggle) {
      adminFeedbackForm.classList.remove("active");
      adminFeedbackToggle.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !adminFeedbackForm?.classList.contains("active")) return;
    adminFeedbackForm.classList.remove("active");
    adminFeedbackToggle?.setAttribute("aria-expanded", "false");
    adminFeedbackToggle?.focus();
  });

  adminFeedbackMessage?.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      adminFeedbackForm?.requestSubmit();
    }
  });

  adminFeedbackForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!adminFeedbackForm || !adminFeedbackMessage) return;

    const message = adminFeedbackMessage.value.trim();
    if (!message) {
      setAdminComposerFeedback("Please write your feedback before sending.", true);
      return;
    }

    setAdminComposerFeedback("Sending...");
    setButtonLoading(adminFeedbackSubmit, true, "Send feedback", "Sending...");

    try {
      const formData = new FormData(adminFeedbackForm);
      await window.MaxcrenFeedback.submitFeedback({
        kind: formData.get("kind"),
        message,
        source: "Admin feedback",
        page: "/admin",
      });

      adminFeedbackForm.reset();
      const kindField = adminFeedbackForm.querySelector('input[name="kind"]');
      if (kindField) {
        kindField.value = "issue";
      }
      window.MaxcrenFeedback?.initKindPickers?.(adminFeedbackForm);
      setAdminComposerFeedback("Thanks for the feedback.");

      setTimeout(() => {
        adminFeedbackForm?.classList.remove("active");
        adminFeedbackToggle?.setAttribute("aria-expanded", "false");
        setAdminComposerFeedback("");
      }, 1000);
    } catch (error) {
      setAdminComposerFeedback(error.message || "Unable to send feedback right now.", true);
    } finally {
      setButtonLoading(adminFeedbackSubmit, false, "Send feedback");
    }
  });

  const session = await requireAuth("/auth");
  if (!session) return;

  const admin = await isAdmin();
  if (!admin) {
    window.location.href = "/dashboard";
    return;
  }

  try {
    const profile = await getProfile(session.user.id);
    if (profile?.appearance_theme) {
      applyAccountTheme(profile.appearance_theme);
    } else {
      resetAccountThemeToDefault();
    }
  } catch (error) {
    console.warn("Unable to load synced appearance theme for admin portal.", error);
  }

  const createdHeader = document.querySelector(".admin-requests-table th:last-child");
  const viewerTimeZone = getViewerTimeZone();
  if (createdHeader && viewerTimeZone) {
    createdHeader.title = `Shown in your local time zone (${viewerTimeZone})`;
  }

  if (showFinishedToggle) {
    showFinishedToggle.addEventListener("change", async () => {
      showFinishedRequests = showFinishedToggle.checked;
      await loadRequestsAndNotifications();
    });
  }

  const [analyticsResult, tablesResult] = await Promise.allSettled([loadAdminAnalytics(), loadRequestsAndNotifications()]);

  if (analyticsResult.status === "rejected") {
    setFeedback(analyticsResult.reason?.message || "Analytics failed to load.");
  }

  if (tablesResult.status === "rejected") {
    setFeedback(tablesResult.reason?.message || "Admin data failed to load.");
  }
}

init().catch((error) => {
  setFeedback(error.message || "Unable to load admin portal.");
});