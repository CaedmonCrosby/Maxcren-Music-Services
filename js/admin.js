import { getAdminAnalytics, getProfile, isAdmin, requireAuth, supabase } from "./supabase-client.js?v=20260905b";
import { escapeHtml } from "./html-escape.js";
import { formatLocalDateParts, formatLocalDateTime, getViewerTimeZone } from "./date-formatting.js";
import { renderFeedbackMessage } from "./error-reporting.js?v=20260905e";
import {
  parseRequestBenefitSnapshot,
  resolveAudioRequestCategoryLabel,
  resolveRequestWorkflowKey,
  upsertDescriptionField,
} from "./request-benefits.js";
import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";
import {
  applyAccountTheme,
  resetAccountThemeToDefault,
} from "./account-theme.js";
import { initAdminInbox, loadInbox, openInboxForAddresses } from "./admin/inbox.js?v=20260905a";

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
let feedbackTimer = null;
let lastAdminPanel = "requests";

document.addEventListener("click", (event) => {
  const section = event.target?.closest?.("section.card[data-admin-panel]");
  if (section?.dataset.adminPanel) {
    lastAdminPanel = section.dataset.adminPanel;
  }
}, true);

const REQUEST_STATUS_OPTIONS = [
  { value: "pending_payment",       label: "Pending payment" },
  { value: "pending_approval",      label: "Pending approval" },
  { value: "active",                label: "Active" },
  { value: "rejected",              label: "Rejected — pending correction" },
  { value: "correction_in_progress", label: "Correction in progress" },
  { value: "resubmitted",           label: "Resubmitted" },
  { value: "uncorrectable",         label: "Uncorrectable — pending refund" },
  { value: "completed",             label: "Completed" },
  { value: "cancelled",             label: "Cancelled" },
];

function isAdminDetailsModalOpen() {
  return Boolean(
    document.querySelector(".admin-notif-details-box")
    || document.getElementById("rejection-reason-modal")?.open
  );
}

/** Floating host so messages stay readable above Manage Preview / detail modals. */
function ensureAdminFeedbackToast() {
  let host = document.getElementById("admin-feedback-toast");
  if (host) return host;
  host = document.createElement("div");
  host.id = "admin-feedback-toast";
  host.setAttribute("role", "status");
  host.style.cssText = [
    "position:fixed",
    "left:50%",
    "bottom:28px",
    "transform:translateX(-50%)",
    "z-index:10060",
    "max-width:min(540px,calc(100vw - 28px))",
    "width:max-content",
    "padding:12px 16px",
    "border-radius:8px",
    "border:1px solid rgba(255,255,255,0.14)",
    "background:rgba(15,23,42,0.96)",
    "box-shadow:0 16px 48px rgba(0,0,0,0.55)",
    "font-size:0.9rem",
    "line-height:1.45",
    "display:none",
  ].join(";");
  document.body.appendChild(host);
  return host;
}

function inferAdminPanel(message, options = {}) {
  if (options.panel) return options.panel;
  const text = String(message || "").toLowerCase();
  if (/notification|report resolved|inbound email marked handled/.test(text)) return "notifications";
  if (/inbox|conversation archived|conversation deleted/.test(text)) return "inbox";
  if (/preview uploaded|clip start|full song|free preview|listen page|delivered preview/.test(text)) {
    return "requests";
  }
  return lastAdminPanel || "requests";
}

function getAdminPanelFeedbackHost(panel) {
  return document.querySelector(`[data-admin-feedback-for="${panel}"]`)
    || document.getElementById("admin-feedback");
}

function clearAdminPanelFeedback(exceptHost = null) {
  document.querySelectorAll("[data-admin-feedback-for]").forEach((el) => {
    if (el === exceptHost) return;
    renderFeedbackMessage(el, "");
  });
}

function setFeedback(message, options = {}) {
  clearTimeout(feedbackTimer);
  const text = String(message || "");
  // Explicit isError wins. Avoid treating success copy like "Error report resolved." as an error
  // just because it contains the word "error".
  let looksLikeError;
  if (typeof options.isError === "boolean") {
    looksLikeError = options.isError;
  } else {
    const successy = /resolved|saved|uploaded|sent to|no changes|marked as|dismissed|cancelled|ready email/i.test(text);
    looksLikeError = !successy && (
      /failed|unable|could not|cannot|denied|unauthorized|missing/i.test(text)
      || /\berror\b/i.test(text)
    );
  }

  const reportOptions = {
    isError: looksLikeError,
    // Yellow admin banner errors should offer Report error unless explicitly suppressed
    reportable: options.reportable ?? (looksLikeError ? true : "auto"),
    source: "Admin dashboard",
    reportContext: {
      path: window.location.pathname,
      href: window.location.href,
      last_click: document.body?.dataset?.lastUiAction || "",
      click_trail: document.body?.dataset?.clickTrail || "",
      ...(options.reportContext || {}),
    },
  };

  // Prefer a top-layer toast while a details modal is open so copy isn't hidden
  // under the Manage Service Requests section / behind the pop-up.
  const useToast = options.forceToast === true || (Boolean(text) && isAdminDetailsModalOpen());
  const toast = document.getElementById("admin-feedback-toast");
  const panel = inferAdminPanel(text, options);
  const panelHost = getAdminPanelFeedbackHost(panel);

  if (useToast) {
    const host = ensureAdminFeedbackToast();
    host.style.display = text ? "block" : "none";
    host.style.color = looksLikeError ? "#fca5a5" : "#fde68a";
    host.style.borderColor = looksLikeError
      ? "rgba(248,113,113,0.45)"
      : "rgba(251,191,36,0.4)";
    renderFeedbackMessage(host, message, reportOptions);
    clearAdminPanelFeedback();
  } else {
    if (toast) {
      toast.style.display = "none";
      renderFeedbackMessage(toast, "");
    }
    if (!panelHost) return;
    clearAdminPanelFeedback(panelHost);
    renderFeedbackMessage(panelHost, message, reportOptions);
  }

  // Keep errors visible so the report button stays available
  if (message && !looksLikeError) {
    feedbackTimer = setTimeout(() => {
      if (useToast) {
        const host = document.getElementById("admin-feedback-toast");
        if (host) {
          host.style.display = "none";
          renderFeedbackMessage(host, "");
        }
      } else if (panelHost) {
        renderFeedbackMessage(panelHost, "");
      }
    }, 5000);
  }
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
  const preferredContact = String(item?.profile_preferred_contact || "email").trim() || "email";
  return preferredContact !== "portal" && item?.profile_notify_by_email !== false;
}

function getNotificationSummary(item) {
  const payload = item?.payload;

  if (!payload || typeof payload !== "object") {
    return "-";
  }

  if (isInboundEmailNotification(item)) {
    const from = String(payload.from || payload.email || "").trim();
    const subject = String(payload.subject || payload.title || "").trim();
    if (from && subject) return `${from} — ${subject}`;
    if (subject) return subject;
    if (from) return `Inbound from ${from}`;
    if (typeof payload.message === "string" && payload.message.trim()) return payload.message.trim();
    return "Inbound email";
  }

  if (item.channel === "feedback" && typeof payload.message === "string" && payload.message.trim()) {
    return payload.message.trim();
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

async function resolveNotification(id, rowEl, itemSnapshot = null) {
  if (!id) return false;

  // While deleting: keep the row visible but greyed out (not gone yet)
  const prevOpacity = rowEl?.style.opacity || "";
  const prevPointer = rowEl?.style.pointerEvents || "";
  const prevFilter = rowEl?.style.filter || "";
  const actionButtons = rowEl
    ? Array.from(rowEl.querySelectorAll("button"))
    : [];
  const prevButtonState = actionButtons.map((b) => ({
    el: b,
    disabled: b.disabled,
    text: b.textContent,
  }));

  if (rowEl) {
    rowEl.style.opacity = "0.45";
    rowEl.style.filter = "grayscale(0.35)";
    rowEl.style.pointerEvents = "none";
    rowEl.setAttribute("aria-busy", "true");
  }
  actionButtons.forEach((b) => {
    b.disabled = true;
    if (/resolve|done|mark handled/i.test(String(b.textContent || ""))) {
      b.textContent = "Resolving…";
    }
  });

  const { error } = await supabase.from("notification_events").delete().eq("id", id);
  if (error) {
    if (rowEl) {
      rowEl.style.opacity = prevOpacity;
      rowEl.style.filter = prevFilter;
      rowEl.style.pointerEvents = prevPointer;
      rowEl.removeAttribute("aria-busy");
    }
    prevButtonState.forEach(({ el, disabled, text }) => {
      el.disabled = disabled;
      el.textContent = text;
    });
    setFeedback(`Could not resolve notification: ${error.message}`, {
      isError: true,
      panel: "notifications",
    });
    return false;
  }

  // Delete finished — now remove from the list and offer undo
  const rowParent = rowEl?.parentElement || null;
  const rowNext = rowEl?.nextSibling || null;
  if (rowEl) {
    rowEl.remove();
  }

  if (notificationsBody && !notificationsBody.querySelector("tr:not(.notif-empty-row)")) {
    const empty = document.createElement("tr");
    empty.className = "notif-empty-row";
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.className = "muted";
    cell.textContent = "No notifications sent yet.";
    empty.appendChild(cell);
    notificationsBody.appendChild(empty);
  }

  let undone = false;
  const toast = document.createElement("div");
  toast.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1e293b;color:#e2e8f0;padding:10px 18px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);display:flex;align-items:center;gap:12px;font-size:0.88rem;z-index:10001;box-shadow:0 8px 32px rgba(0,0,0,0.4);";
  toast.innerHTML = `<span>Notification resolved.</span><button type="button" style="background:transparent;border:1px solid rgba(255,255,255,0.3);color:#93c5fd;padding:3px 10px;border-radius:999px;cursor:pointer;font-size:0.82rem;font-weight:600;">Undo</button>`;
  document.body.appendChild(toast);

  const undoBtn = toast.querySelector("button");
  undoBtn?.addEventListener("click", async () => {
    if (undone) return;
    undone = true;
    undoBtn.disabled = true;
    undoBtn.textContent = "Restoring…";

    // Re-insert the deleted row when we still have a snapshot
    let restoredId = id;
    if (itemSnapshot && typeof itemSnapshot === "object") {
      try {
        const insertPayload = {
          service_request_id: itemSnapshot.service_request_id ?? null,
          user_id: itemSnapshot.user_id ?? null,
          channel: itemSnapshot.channel || "portal",
          delivery_status: itemSnapshot.delivery_status || "sent",
          payload: itemSnapshot.payload || {},
          sent_at: itemSnapshot.sent_at || new Date().toISOString(),
        };
        const { data: inserted, error: insertErr } = await supabase
          .from("notification_events")
          .insert(insertPayload)
          .select("id")
          .maybeSingle();
        if (insertErr) throw insertErr;
        if (inserted?.id) restoredId = inserted.id;
      } catch (restoreErr) {
        console.warn("Could not re-insert notification for undo:", restoreErr);
        setFeedback("Could not fully restore the notification. Refresh if it is still missing.", {
          isError: true,
          panel: "notifications",
        });
      }
    }

    toast.remove();
    // Prefer a clean re-render so the restored row has correct handlers/ids
    if (typeof loadRequestsAndNotifications === "function") {
      await loadRequestsAndNotifications().catch(() => {
        if (rowEl && rowParent) {
          rowEl.style.opacity = "";
          rowEl.style.filter = "";
          rowEl.style.pointerEvents = "";
          rowEl.removeAttribute("aria-busy");
          prevButtonState.forEach(({ el, disabled, text }) => {
            el.disabled = disabled;
            el.textContent = text;
          });
          if (rowNext) rowParent.insertBefore(rowEl, rowNext);
          else rowParent.appendChild(rowEl);
        }
      });
    } else if (rowEl && rowParent) {
      rowEl.style.opacity = "";
      rowEl.style.filter = "";
      rowEl.style.pointerEvents = "";
      rowEl.removeAttribute("aria-busy");
      prevButtonState.forEach(({ el, disabled, text }) => {
        el.disabled = disabled;
        el.textContent = text;
      });
      if (rowNext) rowParent.insertBefore(rowEl, rowNext);
      else rowParent.appendChild(rowEl);
    }
    void restoredId;
  });

  setTimeout(() => {
    if (!undone) toast.remove();
  }, 6000);

  return true;
}

function isFreePreviewNotification(item) {
  const kind = String(item?.payload?.kind || item?.payload?.type || "").toLowerCase();
  return kind === "free_preview";
}

function isErrorReportNotification(item) {
  return item?.channel === "feedback" && item?.payload?.kind === "issue";
}

function isInboundEmailNotification(item) {
  const p = item?.payload && typeof item.payload === "object" ? item.payload : {};
  const kind = String(p.kind || p.type || "").toLowerCase();
  if (kind === "inbound_email") return true;
  if (String(p.source || "").toLowerCase() === "resend-webhook") return true;
  if (typeof p.message === "string" && /^inbound from\b/i.test(p.message.trim())) return true;
  return false;
}

function normalizeStorageObjectPath(path, bucket) {
  let p = String(path || "").trim().replace(/^\/+/, "");
  if (!p) return "";
  // Strip accidental bucket prefix if it was stored into track_path
  const bucketPrefix = `${bucket}/`;
  if (p.startsWith(bucketPrefix)) p = p.slice(bucketPrefix.length);
  return p;
}

function storagePathCandidates(path, bucket) {
  const base = normalizeStorageObjectPath(path, bucket);
  if (!base) return [];
  const set = new Set([base]);
  // Free-preview form stores tracks/… ; some rows may omit or double the segment.
  if (!base.startsWith("tracks/") && !base.startsWith("previews/") && !base.startsWith("delivered/")) {
    set.add(`tracks/${base}`);
  }
  if (base.startsWith("tracks/tracks/")) {
    set.add(base.replace(/^tracks\//, ""));
  }
  return Array.from(set);
}

function inferFileBucket(path, explicitBucket) {
  const explicit = String(explicitBucket || "").trim();
  if (explicit) return explicit;
  const p = String(path || "").trim().replace(/^\/+/, "");
  if (p.startsWith("tracks/")) return "preview-tracks";
  if (p.startsWith("delivered/") || p.startsWith("previews/")) return "previews";
  return "service-files";
}

function describeAdminButton(button) {
  if (!button) return "";
  const text = String(button.textContent || button.getAttribute("aria-label") || "")
    .replace(/\s+/g, " ")
    .trim();
  const cls = String(button.className || "")
    .split(/\s+/)
    .filter((name) => /open-|upload-|source|deliverable|btn/i.test(name))
    .slice(0, 2)
    .join(" ");
  return [text, cls].filter(Boolean).join(" · ").slice(0, 120);
}

async function openPreviewBucketFile(bucket, path, button) {
  if (!path) {
    setFeedback("No file path is stored for this preview request.", {
      isError: true,
      reportable: false,
      reportContext: { action: "open_preview_file", bucket, path: "" },
    });
    return;
  }
  const idle = button?.textContent || "Open";
  if (button) {
    button.disabled = true;
    button.textContent = "Opening…";
  }
  const candidates = storagePathCandidates(path, bucket);
  let lastError = null;
  try {
    for (const candidate of candidates) {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(candidate, 3600);
      if (error) {
        lastError = error;
        continue;
      }
      if (!data?.signedUrl) {
        lastError = new Error("Unable to create a download link.");
        continue;
      }
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const raw = String(lastError?.message || lastError || "Unable to open that file.");
    const notFound = /object not found|not found|404/i.test(raw);
    const friendly = notFound
      ? "The track file is missing from storage (it may never have uploaded, or was cleaned up). Re-ask the client to submit, or check the preview-tracks bucket path."
      : raw;
    setFeedback(friendly, {
      isError: true,
      reportable: true,
      reportContext: {
        action: "open_preview_file",
        button: describeAdminButton(button) || "Download their track",
        last_click: describeAdminButton(button) || "Download their track",
        bucket,
        stored_path: String(path),
        tried_paths: candidates.join(" | "),
        storage_error: raw,
      },
    });
  } catch (error) {
    setFeedback(error.message || "Unable to open that file.", {
      isError: true,
      reportable: true,
      reportContext: { action: "open_preview_file", bucket, stored_path: String(path) },
    });
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idle;
    }
  }
}

/**
 * Resolve the exact free-preview submission for a notification payload.
 * Prefer access_token, then submission id, then pending-by-email (never steal another request).
 */
async function resolvePreviewSubmission(payload = {}) {
  const token = String(payload.access_token || "").trim();
  const id = String(payload.preview_submission_id || "").trim();
  const email = String(payload.email || payload.user_email || "").trim().toLowerCase();
  const cols = "id, access_token, email, name, track_path, preview_path, status, created_at, preview_start_seconds, source_is_full_track, track_duration_seconds, user_id";

  if (token) {
    const { data, error } = await supabase
      .from("preview_submissions")
      .select(cols)
      .eq("access_token", token)
      .maybeSingle();
    if (error) throw error;
    if (data) return data;
  }

  if (id) {
    const { data, error } = await supabase
      .from("preview_submissions")
      .select(cols)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (data) return data;
  }

  if (email) {
    // Prefer an undelivered row for this email (most common when admin is fulfilling a new request)
    const { data: pending, error: pendingErr } = await supabase
      .from("preview_submissions")
      .select(cols)
      .eq("email", email)
      .in("status", ["pending", "processing"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (pendingErr) throw pendingErr;
    if (pending) return pending;

    const { data: latest, error: latestErr } = await supabase
      .from("preview_submissions")
      .select(cols)
      .eq("email", email)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestErr) throw latestErr;
    return latest || null;
  }

  return null;
}

/** Upload the 30s file only — does NOT email the client. */
async function uploadDeliveredPreview(previewSubmissionId, file, button, { startSeconds = 0, sourceIsFullTrack = null } = {}) {
  if (!previewSubmissionId || !file) throw new Error("Missing preview submission or file.");
  const idle = button?.textContent || "Upload 30s preview";
  if (button) {
    button.disabled = true;
    button.textContent = "Uploading…";
  }
  try {
    const ext = (file.name.split(".").pop() || "mp3").toLowerCase();
    // Store under delivered/… inside the public "previews" bucket
    const path = `delivered/${previewSubmissionId}/preview.${ext}`;
    const { error: upErr } = await supabase.storage.from("previews").upload(path, file, {
      upsert: true,
      contentType: file.type || (ext === "wav" ? "audio/wav" : "audio/mpeg"),
    });
    if (upErr) throw upErr;
    const start = Math.max(0, Number(startSeconds) || 0);
    const patch = {
      preview_path: path,
      status: "processing",
      preview_start_seconds: start,
    };
    if (sourceIsFullTrack === true || sourceIsFullTrack === false) {
      patch.source_is_full_track = sourceIsFullTrack;
    }
    // "processing" = file ready on the client link, but ready-email not sent yet
    const { error: rowErr } = await supabase
      .from("preview_submissions")
      .update(patch)
      .eq("id", previewSubmissionId);
    if (rowErr) throw rowErr;

    setFeedback(
      sourceIsFullTrack === true
        ? "Preview uploaded. Marked as a full song — they can buy the master from the listen page without another checkbox."
        : "Preview uploaded. Choose full song or short clip below, then Mark done. Email is optional.",
    );
    return path;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idle;
    }
  }
}

async function savePreviewClipStart(previewSubmissionId, startSeconds) {
  const start = Math.max(0, Number(startSeconds) || 0);
  const { error } = await supabase
    .from("preview_submissions")
    .update({ preview_start_seconds: start })
    .eq("id", previewSubmissionId);
  if (error) throw error;
  return start;
}

/** Admin marks whether the client's uploaded source was a full song (enables one-click unlock). */
async function savePreviewSourceFullTrack(previewSubmissionId, isFull) {
  if (!previewSubmissionId) throw new Error("Missing preview submission id.");
  const { error } = await supabase
    .from("preview_submissions")
    .update({ source_is_full_track: Boolean(isFull) })
    .eq("id", previewSubmissionId);
  if (error) throw error;
  return Boolean(isFull);
}

/** Map free-preview rows into the Manage Requests table shape */
function mapPreviewSubmissionToRequestRow(row) {
  const statusMap = {
    pending: "pending_approval",
    processing: "active",
    delivered: "completed",
    cancelled: "cancelled",
  };
  return {
    id: `fp-${row.id}`,
    _free_preview: true,
    _preview_row: row,
    user_id: row.user_id || null,
    user_email: row.email || null,
    title: row.name ? `Free 30s preview — ${row.name}` : "Free 30s preview",
    category: "mastering",
    description: [
      row.client_notes || "",
      `email: ${row.email || ""}`,
      `access_token: ${row.access_token || ""}`,
      `preview_submission_id: ${row.id}`,
      `track_path: ${row.track_path || ""}`,
      `preview_path: ${row.preview_path || ""}`,
      `preview_start_seconds: ${row.preview_start_seconds ?? 0}`,
    ].filter(Boolean).join("\n"),
    status: statusMap[row.status] || "pending_approval",
    notify_by_email: true,
    current_checkpoint: row.status === "delivered" ? 3 : row.status === "processing" ? 1 : 0,
    created_at: row.created_at,
    preview_path: row.preview_path || null,
    attachment_paths: row.track_path ? [row.track_path] : [],
    deliverable_paths: [],
  };
}

async function fetchFreePreviewRequests() {
  const { data, error } = await supabase
    .from("preview_submissions")
    .select("id, access_token, email, name, client_notes, track_path, preview_path, status, created_at, updated_at, user_id, preview_start_seconds, source_is_full_track, track_duration_seconds, service_request_id")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []).map(mapPreviewSubmissionToRequestRow);
}

function openFreePreviewFromRequest(item) {
  const row = item?._preview_row || {};
  const synthetic = {
    id: null,
    channel: "feedback",
    delivery_status: row.status || "pending",
    sent_at: row.created_at,
    admin_note: "",
    payload: {
      kind: "free_preview",
      type: "free_preview",
      message: `Free preview request from ${row.name || row.email || "client"}`,
      email: row.email,
      name: row.name,
      notes: row.client_notes,
      track_path: row.track_path,
      preview_path: row.preview_path,
      preview_submission_id: row.id,
      access_token: row.access_token,
      status: row.status,
      preview_start_seconds: row.preview_start_seconds ?? 0,
      source_is_full_track: row.source_is_full_track,
    },
  };
  showNotificationDetails(synthetic);
}

/** Confirm + send the ready email (does not re-upload). */
async function emailPreviewReady(previewSubmissionId, button) {
  if (!previewSubmissionId) throw new Error("Missing preview submission id.");
  const idle = button?.textContent || "Email listen link";
  if (button) {
    button.disabled = true;
    button.textContent = "Sending…";
  }
  try {
    // Ensure status is delivered before/while notifying (function requires delivered)
    const { error: statusErr } = await supabase
      .from("preview_submissions")
      .update({ status: "delivered" })
      .eq("id", previewSubmissionId)
      .not("preview_path", "is", null);
    if (statusErr) throw statusErr;

    const { data: mailData, error: mailError } = await supabase.functions.invoke("notify-preview-ready", {
      body: { preview_submission_id: previewSubmissionId },
    });
    if (mailError) throw new Error(mailError.message || "Ready-email failed.");
    if (mailData?.ok === false) throw new Error(mailData.error || "Ready-email failed.");

    setFeedback(`Ready email sent to ${mailData.email || "client"}.`);
    return mailData;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idle;
    }
  }
}

/**
 * Clear a free preview from the active board without emailing.
 * - cancel: true  → status cancelled
 * - cancel: false → status delivered (handled offline / no ready-email needed)
 * Delivered and cancelled are hidden unless "Show completed & cancelled" is on.
 */
async function dismissFreePreview(previewSubmissionId, { cancel = false, button = null } = {}) {
  if (!previewSubmissionId) throw new Error("Missing preview submission id.");
  const idle = button?.textContent || (cancel ? "Cancel" : "Dismiss");
  if (button) {
    button.disabled = true;
    button.textContent = "…";
  }
  try {
    const nextStatus = cancel ? "cancelled" : "delivered";
    const { error } = await supabase
      .from("preview_submissions")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", previewSubmissionId);
    if (error) throw error;
    setFeedback(
      cancel
        ? "Free preview cancelled and removed from the active list."
        : "Free preview marked done. No email sent.",
      { isError: false },
    );
    await loadRequestsAndNotifications();
    return nextStatus;
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idle;
    }
  }
}

function showNotificationDetails(item) {
  const p = item.payload || {};
  const rc = p.report_context || {};
  const freePreview = isFreePreviewNotification(item);
  const errorReport = isErrorReportNotification(item);
  const inboundEmail = isInboundEmailNotification(item);

  // Build a structured context object for LLM/human readability
  let ctx;
  if (freePreview) {
    ctx = {
      "— Free preview —": null,
      "Message": p.message || "—",
      "Email": p.email || p.user_email || "—",
      "Name": p.name || "—",
      "Notes": p.notes || "—",
      "Status": p.status || "pending",
      "Track path": p.track_path || "—",
      "Preview path": p.preview_path || "—",
      "Submission id": p.preview_submission_id || "—",
      "Access token": p.access_token || "—",
      "Client page": p.page || "—",
      "Sent at": item.sent_at || "—",
    };
  } else if (inboundEmail) {
    const attList = Array.isArray(p.attachments) && p.attachments.length
      ? p.attachments.map((a) => a?.filename || a?.name || a?.id || "file").filter(Boolean).join(", ")
      : "";
    // Prefer real body_text; only fall back to preview when it is not the metadata stub.
    const rawBody = String(p.body_text || "").trim();
    const rawPreview = String(p.preview || "").trim();
    const isMetaStub = !rawBody && (/^\(metadata only/i.test(rawPreview) || /^\(no body text/i.test(rawPreview) || /^\(body not loaded/i.test(rawPreview));
    const body = rawBody || (isMetaStub ? "" : rawPreview);
    ctx = {
      "— Message —": null,
      "From": p.from || p.email || "—",
      "To": p.to || "—",
      "Subject": p.subject || (p.title && p.title !== "Inbound email" ? p.title : "") || "—",
      "Received": p.resend_created_at || item.sent_at || "—",
      "— Meta —": null,
      "Attachments": p.attachment_count != null
        ? `${p.attachment_count}${attList ? ` (${attList})` : ""}`
        : (attList || "—"),
      "Resend id": p.email_id || "—",
      "Message-Id": p.message_id || "—",
    };
    // Body is rendered in a dedicated panel below (not a cramped table cell).
    p.__display_body = body;
    p.__body_missing = !body;
  } else {
    ctx = {
      "— Feedback —": null,
      "Message": p.message || "—",
      "Kind": p.kind === "issue" ? "Error / Issue" : (p.kind || "—"),
      "Button": rc.button || rc.last_click || p.button || "—",
      "Sent at": item.sent_at || "—",
      "— Origin —": null,
      "Page title": p.title || p.source || "—",
      "Page path": p.page || "—",
      "Full URL": p.url || "—",
      "— User context —": null,
      "User email": p.user_email || rc.user_email || "—",
      "Browser language": p.browser_language || "—",
      "User agent": p.user_agent || "—",
      "— What led here —": null,
      "Last UI action": rc.last_click || rc.last_ui_action || "—",
      "Form step": rc.form_step || "—",
      "Viewport": rc.viewport || "—",
      "Referrer": rc.referrer || "—",
      "Client timestamp": rc.timestamp || "—",
      "Online": rc.online == null ? "—" : String(rc.online),
    };
  }

  // Merge extra report_context only for real error/feedback reports (not mail / free preview)
  if (!freePreview && !inboundEmail && rc && typeof rc === "object") {
    const knownKeys = new Set(["user_email", "images", "image_count", "button", "last_click", "last_ui_action"]);
    Object.entries(rc).forEach(([k, v]) => {
      if (!knownKeys.has(k) && v !== undefined && v !== null && String(v).trim() !== "") {
        ctx[`rc.${k}`] = typeof v === "object" ? JSON.stringify(v, null, 2) : String(v);
      }
    });
    if (Array.isArray(rc.images) && rc.images.length) {
      ctx["Screenshot count"] = String(rc.images.length);
    }
  }

  const rows = Object.entries(ctx).filter(([, v]) => v !== "—" && v !== null && String(v).trim() !== "");

  // Build plain-text copy string
  const copyLabel = freePreview ? "FREE PREVIEW" : inboundEmail ? "INBOUND EMAIL" : "ERROR REPORT";
  const inboundBodyForCopy = inboundEmail ? String(p.__display_body || p.body_text || p.preview || "").trim() : "";
  const copyText = `${copyLabel} — ${item.sent_at || ""}\n` +
    rows.map(([k, v]) => v === null ? `\n${k}` : `${k}: ${v}`).join("\n") +
    (inboundBodyForCopy ? `\n\nBody:\n${inboundBodyForCopy}` : "");

  // Load any saved note for this item (shared across all admins via Supabase)
  const savedNote = String(item.admin_note || "");
  const previewLink = p.access_token ? `/free-preview?t=${encodeURIComponent(p.access_token)}` : "";
  const trackPath = String(p.track_path || "").trim();
  const previewSubmissionId = String(p.preview_submission_id || "").trim();

  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;";

  const box = document.createElement("div");
  box.className = "admin-notif-details-box";
  box.setAttribute("data-maxcren-scroll", "");
  box.style.cssText = "background:#1e293b;border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:640px;width:100%;max-height:85vh;overflow-y:auto;padding:24px;color:#e2e8f0;overscroll-behavior:contain;";

  const titleColor = freePreview ? "#a78bfa" : inboundEmail ? "#7dd3fc" : "#f87171";
  const titleText = freePreview
    ? "Free Preview Request"
    : inboundEmail
      ? "✉ Inbound email"
      : "⚠ Error Report Details";

  const resolveInHeader = !freePreview && item.id
    ? `<button type="button" id="notif-details-resolve" style="background:rgba(52,211,153,0.14);border:1px solid rgba(52,211,153,0.4);color:#6ee7b7;padding:4px 12px;border-radius:999px;cursor:pointer;font-size:0.8rem;font-weight:700;">${inboundEmail ? "Done" : "Resolve"}</button>`
    : "";

  const headerHtml = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;gap:8px;flex-wrap:wrap;">
    <h3 style="margin:0;font-size:1rem;color:${titleColor};">${titleText}</h3>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
      ${resolveInHeader}
      <button type="button" id="notif-details-copy" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.18);color:#93c5fd;padding:4px 12px;border-radius:999px;cursor:pointer;font-size:0.8rem;">Copy</button>
      <button type="button" id="notif-details-close" style="background:transparent;border:none;color:#94a3b8;cursor:pointer;font-size:1.2rem;padding:0 4px;" aria-label="Close">✕</button>
    </div>
  </div>`;

  const tableRows = rows.map(([k, v]) => {
    if (v === null) {
      return `<tr><td colspan="2" style="padding:8px 0 4px;color:#60a5fa;font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;border:none;">${escapeHtml(k.replace("— ", "").replace(" —", ""))}</td></tr>`;
    }
    const isBody = k === "Body" || k === "Preview";
    return `<tr>
      <td style="padding:6px 8px 6px 0;color:#94a3b8;font-size:0.8rem;font-weight:600;white-space:nowrap;vertical-align:top;width:140px;">${escapeHtml(k)}</td>
      <td style="padding:6px 0;font-size:0.85rem;word-break:break-word;white-space:pre-wrap;vertical-align:top;${isBody ? "line-height:1.55;color:#e2e8f0;" : ""}">${escapeHtml(v)}</td>
    </tr>`;
  }).join("");

  const inboundBodyPanel = inboundEmail
    ? (() => {
      const bodyText = String(p.__display_body || "").trim();
      const emailId = String(p.email_id || "").trim();
      const missing = Boolean(p.__body_missing);
      const emptyHint = missing
        ? (emailId
          ? "No body text was stored for this message. Automated reports (like Google DMARC) often have no real body — only an attachment. Click Load body to re-fetch from Resend."
          : "No body text available for this message.")
        : "";
      return `<div style="margin:16px 0 0;border-top:1px solid rgba(255,255,255,0.07);padding-top:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          <label style="display:block;font-size:0.78rem;color:#7dd3fc;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin:0;">Body</label>
          <span style="display:flex;gap:6px;flex-wrap:wrap;">
          ${emailId ? `<button type="button" id="notif-load-inbound-body" style="background:rgba(125,211,252,0.12);border:1px solid rgba(125,211,252,0.35);color:#7dd3fc;padding:4px 12px;border-radius:999px;cursor:pointer;font-size:0.78rem;font-weight:600;">Load body</button>` : ""}
          <button type="button" id="notif-open-inbox-reply" style="background:rgba(52,211,153,0.12);border:1px solid rgba(52,211,153,0.35);color:#6ee7b7;padding:4px 12px;border-radius:999px;cursor:pointer;font-size:0.78rem;font-weight:600;">Reply in Inbox</button>
          </span>
        </div>
        <pre id="notif-inbound-body" style="margin:0;padding:12px 14px;background:rgba(0,0,0,0.28);border:1px solid rgba(255,255,255,0.08);border-radius:8px;font-size:0.86rem;line-height:1.55;color:#e2e8f0;white-space:pre-wrap;word-break:break-word;max-height:min(50vh,420px);overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">${escapeHtml(bodyText || emptyHint)}</pre>
        <div id="notif-inbound-body-status" style="display:none;margin-top:8px;font-size:0.85rem;line-height:1.45;" role="status"></div>
      </div>`;
    })()
    : "";

  const feedbackImages = (!freePreview && !inboundEmail && Array.isArray(rc.images))
    ? rc.images.filter((src) => typeof src === "string" && src.startsWith("data:image/")).slice(0, 4)
    : [];
  const feedbackImagesPanel = feedbackImages.length
    ? `<div style="margin:16px 0 0;border-top:1px solid rgba(255,255,255,0.07);padding-top:14px;">
        <label style="display:block;font-size:0.78rem;color:#f87171;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin:0 0 8px;">Screenshots</label>
        <div style="display:grid;gap:10px;">
          ${feedbackImages.map((src, i) => `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Feedback screenshot ${i + 1}" style="max-width:100%;border-radius:8px;border:1px solid rgba(255,255,255,0.12);"></a>`).join("")}
        </div>
      </div>`
    : "";

  const freePreviewActions = freePreview
    ? `<div style="margin:16px 0 0;border-top:1px solid rgba(255,255,255,0.07);padding-top:14px;">
        <ol style="margin:0 0 12px;padding-left:1.2rem;font-size:0.82rem;color:#94a3b8;line-height:1.55;">
          <li>Download their track and make a 30-second preview.</li>
          <li>Upload that 30s file here. Their listen page works as soon as it is uploaded.</li>
          <li>Say if they sent a <strong style="color:#e2e8f0;">full song</strong> or only a short clip.</li>
          <li>Set where the 30s window starts (optional).</li>
          <li>Email is optional. Use it only if you want to nudge them.</li>
        </ol>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" id="notif-download-track" style="background:rgba(167,139,250,0.16);border:1px solid rgba(167,139,250,0.35);color:#c4b5fd;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:0.82rem;font-weight:600;">Download their track</button>
          <button type="button" id="notif-upload-preview" style="background:rgba(52,211,153,0.14);border:1px solid rgba(52,211,153,0.35);color:#6ee7b7;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:0.82rem;font-weight:600;">Upload 30s preview</button>
          <button type="button" id="notif-email-preview" style="background:rgba(251,191,36,0.12);border:1px solid rgba(251,191,36,0.35);color:#fbbf24;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:0.82rem;font-weight:600;" title="Optional. Their listen page already works after you upload.">Email listen link</button>
          <button type="button" id="notif-dismiss-preview" style="background:rgba(52,211,153,0.1);border:1px solid rgba(52,211,153,0.3);color:#6ee7b7;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:0.82rem;font-weight:600;" title="Finish this preview without sending email. It leaves the active list.">Mark done</button>
          ${previewLink ? `<a id="notif-client-link" href="${previewLink}" target="_blank" rel="noopener" style="background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:#93c5fd;padding:6px 12px;border-radius:8px;font-size:0.82rem;font-weight:600;text-decoration:none;">Open client page</a>` : ""}
          <input type="file" id="notif-preview-file" accept="audio/*" hidden>
        </div>
        <fieldset id="notif-full-track-fieldset" style="margin:12px 0 0;padding:10px 12px;border:1px solid rgba(255,255,255,0.1);border-radius:8px;">
          <legend style="font-size:0.78rem;color:#fbbf24;font-weight:700;padding:0 4px;">What did they upload?</legend>
          <p style="margin:0 0 8px;font-size:0.8rem;color:#94a3b8;line-height:1.45;">Listen to their file first. The choice saves as soon as you pick it.</p>
          <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
            <label style="display:flex;gap:6px;align-items:center;font-size:0.84rem;cursor:pointer;">
              <input type="radio" name="notif-source-full" id="notif-source-full-yes" value="yes"${p.source_is_full_track === true ? " checked" : ""}>
              <span><strong style="color:#6ee7b7;">Full song</strong> — they can buy the master without another checkbox</span>
            </label>
            <label style="display:flex;gap:6px;align-items:center;font-size:0.84rem;cursor:pointer;">
              <input type="radio" name="notif-source-full" id="notif-source-full-no" value="no"${p.source_is_full_track === false ? " checked" : ""}>
              <span><strong style="color:#fbbf24;">Short clip / demo</strong> — they must confirm it is full before paying</span>
            </label>
          </div>
        </fieldset>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px;">
          <label style="font-size:0.78rem;color:#94a3b8;display:flex;align-items:center;gap:6px;">
            30s preview starts at
            <input type="number" id="notif-clip-start" min="0" step="0.1" value="${Number(p.preview_start_seconds) || 0}" style="width:5.5rem;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:8px;color:#e2e8f0;padding:5px 8px;font-size:0.82rem;">
            seconds
          </label>
          <button type="button" id="notif-save-clip-start" style="background:rgba(96,165,250,0.14);border:1px solid rgba(96,165,250,0.35);color:#93c5fd;padding:6px 12px;border-radius:8px;cursor:pointer;font-size:0.82rem;font-weight:600;">Save start time</button>
        </div>
        <div id="notif-preview-status" style="display:none;margin-top:12px;padding:10px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.1);background:rgba(0,0,0,0.22);font-size:0.84rem;line-height:1.45;color:#e2e8f0;" role="status"></div>
      </div>`
    : "";

  const shortcutHint = navigator.platform?.toLowerCase().includes("mac") ? "⌘ + Enter" : "Ctrl + Enter";

  const resolveFooterHelp = inboundEmail
    ? "Mark this email handled. It leaves the notifications list."
    : "Mark this report handled. It leaves the notifications list (same as Resolve on the table row).";
  const resolveFooterLabel = inboundEmail ? "Mark handled" : "Resolve report";

  const errorResolveFooter = !freePreview && item.id
    ? `<div style="margin:16px 0 0;border-top:1px solid rgba(255,255,255,0.07);padding-top:14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;">
        <p style="margin:0;font-size:0.8rem;color:#94a3b8;line-height:1.45;max-width:28rem;">${resolveFooterHelp}</p>
        <button type="button" id="notif-details-resolve-footer" style="background:rgba(52,211,153,0.16);border:1px solid rgba(52,211,153,0.45);color:#6ee7b7;padding:8px 16px;border-radius:8px;cursor:pointer;font-size:0.88rem;font-weight:700;">${resolveFooterLabel}</button>
      </div>`
    : "";

  box.innerHTML = headerHtml + `<table style="width:100%;border-collapse:collapse;">${tableRows}</table>
    ${inboundBodyPanel}
    ${feedbackImagesPanel}
    ${freePreviewActions}
    <div style="margin:16px 0 0;border-top:1px solid rgba(255,255,255,0.07);padding-top:14px;">
      <label style="display:block;font-size:0.78rem;color:#60a5fa;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">Admin Note</label>
      <textarea id="notif-details-note" style="width:100%;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:8px;color:#e2e8f0;padding:8px 10px;font-size:0.85rem;font-family:inherit;resize:vertical;min-height:72px;box-sizing:border-box;" placeholder="Add a note (shared with all admins)…">${escapeHtml(savedNote)}</textarea>
      <div style="display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap;">
        <button type="button" id="notif-details-save-note" style="background:rgba(96,165,250,0.18);border:1px solid rgba(96,165,250,0.35);color:#93c5fd;padding:6px 14px;border-radius:8px;cursor:pointer;font-size:0.82rem;font-weight:600;">Save note</button>
        <span style="font-size:0.75rem;color:#64748b;">${shortcutHint} to save</span>
        <span id="notif-details-note-status" style="font-size:0.78rem;color:#64748b;"></span>
      </div>
    </div>
    ${errorResolveFooter}`;

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  lockBodyScroll();
  trapOverlayScroll(overlay);

  const noteEl = box.querySelector("#notif-details-note");
  const noteStatus = box.querySelector("#notif-details-note-status");
  const saveNoteBtn = box.querySelector("#notif-details-save-note");

  async function persistAdminNote({ quiet = false } = {}) {
    if (!noteEl || !item.id) return true;
    const nextNote = noteEl.value;
    if (nextNote === String(item.admin_note || "")) {
      if (!quiet && noteStatus) noteStatus.textContent = "No changes to save.";
      return true;
    }

    if (saveNoteBtn) {
      saveNoteBtn.disabled = true;
      saveNoteBtn.textContent = "Saving…";
    }
    if (noteStatus) noteStatus.textContent = "";

    const { error } = await supabase
      .from("notification_events")
      .update({ admin_note: nextNote })
      .eq("id", item.id);

    if (saveNoteBtn) {
      saveNoteBtn.disabled = false;
      saveNoteBtn.textContent = "Save note";
    }

    if (error) {
      if (noteStatus) {
        noteStatus.style.color = "#f87171";
        noteStatus.textContent = error.message || "Unable to save note.";
      }
      console.warn("Failed to save note:", error.message);
      return false;
    }

    item.admin_note = nextNote;
    if (noteStatus) {
      noteStatus.style.color = "#34d399";
      noteStatus.textContent = quiet ? "" : "Saved for all admins.";
    }
    return true;
  }

  saveNoteBtn?.addEventListener("click", () => {
    persistAdminNote({ quiet: false });
  });

  noteEl?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      persistAdminNote({ quiet: false });
    }
  });

  /** Inline status next to the issue (same pattern as site-wide Report error). */
  function setInlineIssueStatus(hostEl, message, { isError = false, reportContext = null } = {}) {
    if (!hostEl) return;
    hostEl.replaceChildren();
    hostEl.style.display = message ? "block" : "none";
    if (!message) return;

    hostEl.style.color = isError ? "#f87171" : "#34d399";
    const text = document.createElement("span");
    text.textContent = message;
    text.style.whiteSpace = "pre-line";
    hostEl.appendChild(text);

    if (!isError) return;

    hostEl.appendChild(document.createElement("br"));
    const reportBtn = document.createElement("button");
    reportBtn.type = "button";
    reportBtn.textContent = "Report error";
    reportBtn.setAttribute("aria-label", "Report this error");
    reportBtn.style.cssText = "display:inline-flex;align-items:center;margin-top:0.55rem;padding:0.3rem 0.7rem;border:1px solid currentColor;border-radius:999px;font-size:0.82rem;font-weight:600;line-height:1.2;color:inherit;background:transparent;cursor:pointer;";
    hostEl.appendChild(reportBtn);

    const inlineStatus = document.createElement("div");
    inlineStatus.style.cssText = "margin-top:0.35rem;font-size:0.78rem;color:#94a3b8;";
    hostEl.appendChild(inlineStatus);

    reportBtn.addEventListener("click", async () => {
      const submitFeedback = window.MaxcrenFeedback?.submitFeedback;
      if (typeof submitFeedback !== "function") {
        inlineStatus.textContent = "Unable to report right now.";
        inlineStatus.style.color = "#f87171";
        return;
      }
      reportBtn.disabled = true;
      reportBtn.textContent = "Reporting…";
      inlineStatus.textContent = "";
      try {
        await submitFeedback({
          kind: "issue",
          message: String(message),
          source: "Admin notification details",
          page: "/admin",
          reportContext: {
            mode: "inline_notification_error",
            ...(reportContext && typeof reportContext === "object" ? reportContext : {}),
          },
        });
        reportBtn.textContent = "Reported";
        inlineStatus.textContent = "Thanks. The issue was sent.";
        inlineStatus.style.color = "#34d399";
      } catch (error) {
        reportBtn.disabled = false;
        reportBtn.textContent = "Report error";
        inlineStatus.textContent = error?.message || "Unable to report right now.";
        inlineStatus.style.color = "#f87171";
      }
    });
  }

  box.querySelector("#notif-open-inbox-reply")?.addEventListener("click", () => {
    overlay.remove();
    unlockBodyScroll();
    openInboxForAddresses({
      from: p.from || p.email || "",
      subject: p.subject || "",
      emailId: p.email_id || "",
    });
  });

  const loadBodyBtn = box.querySelector("#notif-load-inbound-body");
  const bodyPre = box.querySelector("#notif-inbound-body");
  const bodyStatus = box.querySelector("#notif-inbound-body-status");
  loadBodyBtn?.addEventListener("click", async () => {
    const emailId = String(p.email_id || "").trim();
    if (!emailId) return;
    loadBodyBtn.disabled = true;
    loadBodyBtn.textContent = "Loading…";
    setInlineIssueStatus(bodyStatus, "Fetching full body from Resend…", { isError: false });
    try {
      const { data, error } = await supabase.functions.invoke("fetch-received-email", {
        body: {
          email_id: emailId,
          notification_id: item.id || null,
        },
      });
      // Prefer structured error from function body (we return 200 + ok:false for Resend failures)
      if (data && data.ok === false) {
        throw new Error(String(data.error || "Unable to load body from Resend."));
      }
      if (error) {
        let edgeMsg = error?.message || "Edge Function returned a non-2xx status code";
        try {
          const ctx = error?.context;
          if (ctx && typeof ctx.json === "function") {
            const bodyJson = await ctx.json();
            if (bodyJson?.error) edgeMsg = String(bodyJson.error);
          } else if (ctx && typeof ctx.text === "function") {
            const bodyText = await ctx.text();
            try {
              const parsed = JSON.parse(bodyText);
              if (parsed?.error) edgeMsg = String(parsed.error);
            } catch {
              if (bodyText && bodyText.length < 280) edgeMsg = bodyText;
            }
          }
        } catch {
          /* keep edgeMsg */
        }
        throw new Error(edgeMsg);
      }
      if (!data?.ok) throw new Error(data?.error || "Unable to load body.");
      const next = String(data.body_text || "").trim();
      p.body_text = next || null;
      p.preview = data.preview || p.preview;
      p.__display_body = next;
      p.__body_missing = !next;
      if (bodyPre) {
        bodyPre.textContent = next
          || "Resend returned no body text for this message (common for automated DMARC reports with only an attachment).";
      }
      setInlineIssueStatus(
        bodyStatus,
        next ? "Body loaded and saved on this notification." : "Loaded — this message has no plain-text body.",
        { isError: false },
      );
    } catch (err) {
      const msg = err?.message || "Failed to load body from Resend.";
      setInlineIssueStatus(bodyStatus, msg, {
        isError: true,
        reportContext: {
          action: "load_inbound_body",
          email_id: emailId,
          notification_id: item.id || null,
          from: p.from || p.email || null,
          subject: p.subject || null,
          error: msg,
        },
      });
    } finally {
      loadBodyBtn.disabled = false;
      loadBodyBtn.textContent = "Load body";
    }
  });

  if (freePreview) {
    const downloadBtn = box.querySelector("#notif-download-track");
    const uploadBtn = box.querySelector("#notif-upload-preview");
    const emailBtn = box.querySelector("#notif-email-preview");
    const dismissBtn = box.querySelector("#notif-dismiss-preview");
    const fileInput = box.querySelector("#notif-preview-file");
    const previewStatus = box.querySelector("#notif-preview-status");
    const clientLinkEl = box.querySelector("#notif-client-link");
    const clipStartInput = box.querySelector("#notif-clip-start");
    const saveClipBtn = box.querySelector("#notif-save-clip-start");
    const fullYes = box.querySelector("#notif-source-full-yes");
    const fullNo = box.querySelector("#notif-source-full-no");
    const fullFieldset = box.querySelector("#notif-full-track-fieldset");
    let fullTrackReady = false;

    function setPreviewModalStatus(message, { isError = false, tone = null } = {}) {
      if (!previewStatus) return;
      const text = String(message || "").trim();
      if (!text) {
        previewStatus.style.display = "none";
        previewStatus.textContent = "";
        return;
      }
      const color = tone
        || (isError ? "#fca5a5" : "#fde68a");
      const border = isError
        ? "rgba(248,113,113,0.4)"
        : "rgba(251,191,36,0.35)";
      previewStatus.style.display = "block";
      previewStatus.style.color = color;
      previewStatus.style.borderColor = border;
      previewStatus.textContent = text;
    }

    function readFullTrackChoice() {
      if (fullYes?.checked) return true;
      if (fullNo?.checked) return false;
      return null;
    }

    const applyResolvedRow = (row) => {
      if (!row) return;
      p.preview_submission_id = row.id;
      p.access_token = row.access_token;
      p.track_path = row.track_path || p.track_path;
      p.preview_path = row.preview_path || "";
      p.status = row.status || p.status;
      p.email = row.email || p.email;
      p.source_is_full_track = row.source_is_full_track;
      if (clientLinkEl && row.access_token) {
        clientLinkEl.href = `/free-preview?t=${encodeURIComponent(row.access_token)}`;
      }
      if (clipStartInput && row.preview_start_seconds != null) {
        clipStartInput.value = String(Number(row.preview_start_seconds) || 0);
      }
      if (fullYes && fullNo) {
        if (row.source_is_full_track === true) {
          fullYes.checked = true;
          fullNo.checked = false;
        } else if (row.source_is_full_track === false) {
          fullYes.checked = false;
          fullNo.checked = true;
        } else {
          fullYes.checked = false;
          fullNo.checked = false;
        }
      }
      const hasFile = Boolean(row.preview_path);
      const fullLabel = row.source_is_full_track === true
        ? "You marked their upload as a full song."
        : row.source_is_full_track === false
          ? "You marked their upload as a short clip."
          : "Song length not set yet.";
      if (row.status === "delivered" && hasFile) {
        setPreviewModalStatus(`Done. ${fullLabel} The listen page is live. Email was optional.`, { tone: "#6ee7b7" });
      } else if (hasFile) {
        setPreviewModalStatus(`30s preview is uploaded. ${fullLabel} The client can listen on their page now. Email is optional — then Mark done to clear this from the list.`, { tone: "#6ee7b7" });
      } else {
        setPreviewModalStatus(`No 30s preview uploaded yet. ${fullLabel}`, { tone: "#94a3b8" });
      }
      if (emailBtn) {
        emailBtn.disabled = !row.preview_path;
        emailBtn.style.opacity = row.preview_path ? "1" : "0.45";
      }
      if (dismissBtn) {
        dismissBtn.textContent = hasFile ? "Mark done" : "Remove from list";
        dismissBtn.title = hasFile
          ? "Finish without emailing. The listen page stays live."
          : "Cancel this request and hide it from the active list.";
      }
    };

    // Load live row so status / buttons match the real submission for this token
    if (fullFieldset) fullFieldset.disabled = true;
    resolvePreviewSubmission(p)
      .then((row) => {
        applyResolvedRow(row);
        fullTrackReady = true;
        if (fullFieldset) fullFieldset.disabled = false;
      })
      .catch((err) => {
        fullTrackReady = true;
        if (fullFieldset) fullFieldset.disabled = false;
        setPreviewModalStatus(err.message || "Could not load submission.", { isError: true });
      });

    downloadBtn?.addEventListener("click", async () => {
      try {
        const row = await resolvePreviewSubmission(p);
        applyResolvedRow(row);
        const path = String(row?.track_path || trackPath || "").trim();
        if (!path) throw new Error("No client track path on this submission.");
        await openPreviewBucketFile("preview-tracks", path, downloadBtn);
      } catch (error) {
        setPreviewModalStatus(error.message || "Unable to download client track.", { isError: true });
        setFeedback(error.message || "Unable to download client track.", { isError: true });
      }
    });

    uploadBtn?.addEventListener("click", () => fileInput?.click());
    fileInput?.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const row = await resolvePreviewSubmission(p);
        if (!row?.id) throw new Error("Could not find the free preview submission row for this notification.");
        applyResolvedRow(row);
        const startSeconds = Number(clipStartInput?.value || 0) || 0;
        const sourceIsFullTrack = readFullTrackChoice();
        const path = await uploadDeliveredPreview(row.id, file, uploadBtn, {
          startSeconds,
          sourceIsFullTrack,
        });
        p.preview_path = path;
        p.status = "processing";
        p.preview_start_seconds = startSeconds;
        if (sourceIsFullTrack === true || sourceIsFullTrack === false) {
          p.source_is_full_track = sourceIsFullTrack;
        }
        applyResolvedRow({
          ...row,
          preview_path: path,
          status: "processing",
          preview_start_seconds: startSeconds,
          source_is_full_track: p.source_is_full_track ?? row.source_is_full_track,
        });
      } catch (error) {
        setPreviewModalStatus(error.message || "Upload failed.", { isError: true });
        setFeedback(error.message || "Unable to upload delivered preview.", { isError: true });
      } finally {
        fileInput.value = "";
      }
    });

    saveClipBtn?.addEventListener("click", async () => {
      try {
        const row = await resolvePreviewSubmission(p);
        if (!row?.id) throw new Error("Could not find the free preview submission row.");
        const start = await savePreviewClipStart(row.id, clipStartInput?.value);
        p.preview_start_seconds = start;
        setPreviewModalStatus(`Clip start saved — client will hear from ${start}s for up to 30 seconds.`, {
          tone: "#6ee7b7",
        });
      } catch (error) {
        setPreviewModalStatus(error.message || "Could not save clip start.", { isError: true });
        setFeedback(error.message || "Could not save clip start.", { isError: true });
      }
    });

    async function persistFullTrackChoice() {
      if (!fullTrackReady) return;
      const row = await resolvePreviewSubmission(p);
      if (!row?.id) throw new Error("Could not find the free preview submission row.");
      const choice = readFullTrackChoice();
      if (choice === null) {
        throw new Error("Select Full song or Partial / demo first.");
      }
      await savePreviewSourceFullTrack(row.id, choice);
      p.source_is_full_track = choice;
      applyResolvedRow({ ...row, source_is_full_track: choice });
      setPreviewModalStatus(
        choice
          ? "Saved: full song. They can buy the master from the listen page without another checkbox."
          : "Saved: short clip. They must confirm it is a full song before paying.",
        { tone: "#6ee7b7" },
      );
    }

    fullFieldset?.addEventListener("change", async (event) => {
      if (!event.target?.matches?.("input[name='notif-source-full']")) return;
      try {
        await persistFullTrackChoice();
      } catch (error) {
        setPreviewModalStatus(error.message || "Could not save that choice.", { isError: true });
        setFeedback(error.message || "Could not save that choice.", { isError: true });
      }
    });

    emailBtn?.addEventListener("click", async () => {
      try {
        const row = await resolvePreviewSubmission(p);
        applyResolvedRow(row);
        if (!row?.id) throw new Error("Could not find the free preview submission row.");
        if (!row.preview_path) throw new Error("Upload a 30s preview first.");

        // Persist full/partial choice before emailing if admin selected one
        const choice = readFullTrackChoice();
        if (choice === true || choice === false) {
          await savePreviewSourceFullTrack(row.id, choice);
          row.source_is_full_track = choice;
          p.source_is_full_track = choice;
        }
        if (row.source_is_full_track !== true && row.source_is_full_track !== false) {
          const proceed = window.confirm(
            "You have not said whether they uploaded a full song or a short clip.\n\nOK = send email anyway (they will confirm themselves)\nCancel = go back and choose first",
          );
          if (!proceed) return;
        }

        const to = String(row.email || p.email || "").trim() || "the client";
        const fullNote = row.source_is_full_track === true
          ? "\n\nMarked as full song — easier checkout for them."
          : row.source_is_full_track === false
            ? "\n\nMarked as short clip — they must confirm before paying."
            : "";
        const ok = window.confirm(
          `Optional: send a listen-link email to ${to}?${fullNote}\n\nTheir page already plays the preview after you uploaded it. Send this only if you want a reminder.`,
        );
        if (!ok) return;

        await emailPreviewReady(row.id, emailBtn);
        applyResolvedRow({ ...row, status: "delivered" });
        setPreviewModalStatus(`Ready email sent to ${to}.`, { tone: "#6ee7b7" });
      } catch (error) {
        setPreviewModalStatus(error.message || "Email failed.", { isError: true });
        setFeedback(error.message || "Unable to email client.", { isError: true });
      }
    });

    dismissBtn?.addEventListener("click", async () => {
      try {
        const row = await resolvePreviewSubmission(p);
        if (!row?.id) throw new Error("Could not find the free preview submission row.");
        const cancel = !row.preview_path;
        const ok = window.confirm(
          cancel
            ? "Remove this free preview with no 30s file uploaded? It will be marked cancelled and leave the active list."
            : "Mark this preview done without emailing? The listen page stays live. You can still find this later under “Show completed & cancelled”.",
        );
        if (!ok) return;
        await dismissFreePreview(row.id, { cancel, button: dismissBtn });
        applyResolvedRow({ ...row, status: cancel ? "cancelled" : "delivered" });
        setPreviewModalStatus(
          cancel
            ? "Removed — marked cancelled."
            : "Marked done. No email sent. The listen page is still live.",
          { tone: "#6ee7b7" },
        );
        // Close modal after dismiss so the board refresh is obvious
        try {
          overlay.remove();
          unlockBodyScroll();
          document.removeEventListener("keydown", onEsc);
        } catch {
          /* ignore */
        }
      } catch (error) {
        setPreviewModalStatus(error.message || "Dismiss failed.", { isError: true });
        setFeedback(error.message || "Unable to dismiss free preview.", { isError: true });
      }
    });
  }

  const closeModal = async () => {
    await persistAdminNote({ quiet: true });
    overlay.remove();
    unlockBodyScroll();
    document.removeEventListener("keydown", onEsc);
  };
  const onEsc = (e) => { if (e.key === "Escape") closeModal(); };
  document.addEventListener("keydown", onEsc);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
  box.querySelector("#notif-details-close")?.addEventListener("click", closeModal);

  box.querySelector("#notif-details-copy")?.addEventListener("click", async (e) => {
    try {
      await navigator.clipboard.writeText(copyText);
      e.target.textContent = "Copied!";
      setTimeout(() => { e.target.textContent = "Copy"; }, 2000);
    } catch {
      e.target.textContent = "Error";
    }
  });

  async function handleResolveFromDetails(btn) {
    if (!item.id) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Resolving…";
    }
    // Best-effort: keep the note if they typed one before resolving
    await persistAdminNote({ quiet: true }).catch(() => {});
    const rowEl =
      notificationsBody?.querySelector(`tr[data-notification-id="${CSS.escape(String(item.id))}"]`)
      || null;
    const ok = await resolveNotification(item.id, rowEl, item);
    if (ok) {
      overlay.remove();
      unlockBodyScroll();
      document.removeEventListener("keydown", onEsc);
      setFeedback(inboundEmail ? "Inbound email marked handled." : "Report resolved.", {
        isError: false,
        reportable: false,
        panel: "notifications",
      });
    } else if (btn) {
      btn.disabled = false;
      if (btn.id === "notif-details-resolve-footer") {
        btn.textContent = inboundEmail ? "Mark handled" : "Resolve report";
      } else {
        btn.textContent = inboundEmail ? "Done" : "Resolve";
      }
    }
  }

  box.querySelector("#notif-details-resolve")?.addEventListener("click", (event) => {
    handleResolveFromDetails(event.currentTarget);
  });
  box.querySelector("#notif-details-resolve-footer")?.addEventListener("click", (event) => {
    handleResolveFromDetails(event.currentTarget);
  });
}

function renderNotifications(items) {
  if (!notificationsBody) return;
  notificationsBody.innerHTML = "";

  if (!items.length) {
    const row = document.createElement("tr");
    row.className = "notif-empty-row";
    const cell = document.createElement("td");
    cell.colSpan = 6;
    cell.className = "muted";
    cell.textContent = "No notifications sent yet.";
    row.appendChild(cell);
    notificationsBody.appendChild(row);
    return;
  }

  // Inbound mail lives in Inbox only. Error reports and free previews stay on top here.
  const boardItems = items.filter((item) => !isInboundEmailNotification(item));
  const sorted = [
    ...boardItems.filter(isErrorReportNotification),
    ...boardItems.filter(isFreePreviewNotification),
    ...boardItems.filter(
      (item) =>
        !isErrorReportNotification(item)
        && !isFreePreviewNotification(item),
    ),
  ];

  sorted.forEach((item) => {
    const row = document.createElement("tr");
    if (item.id != null) row.dataset.notificationId = String(item.id);
    const errorReport = isErrorReportNotification(item);
    const freePreview = isFreePreviewNotification(item);
    const inboundEmail = isInboundEmailNotification(item);
    if (errorReport) {
      row.className = "notif-error-report";
    }

    const requestCell = document.createElement("td");
    if (item.channel === "feedback") {
      requestCell.textContent = item.payload?.user_email || item.payload?.email || "—";
    } else {
      requestCell.textContent = item.service_request_id ? `#${item.service_request_id}` : "—";
    }

    const channelCell = document.createElement("td");
    if (errorReport) {
      const badge = document.createElement("span");
      badge.className = "notif-error-badge";
      badge.textContent = "⚠ Error Report";
      channelCell.appendChild(badge);
    } else if (inboundEmail) {
      const badge = document.createElement("span");
      badge.className = "notif-error-badge";
      badge.style.cssText = "background:rgba(56,189,248,0.14);color:#7dd3fc;border:1px solid rgba(56,189,248,0.35);";
      badge.textContent = "Inbound email";
      channelCell.appendChild(badge);
    } else if (freePreview) {
      const badge = document.createElement("span");
      badge.className = "notif-error-badge";
      badge.style.cssText = "background:rgba(167,139,250,0.16);color:#c4b5fd;border:1px solid rgba(167,139,250,0.3);";
      badge.textContent = "Free preview";
      channelCell.appendChild(badge);
    } else {
      const channelLabels = { email: "Email", portal: "Portal", feedback: "Feedback" };
      channelCell.textContent = channelLabels[item.channel] || item.channel || "-";
    }

    const statusCell = document.createElement("td");
    statusCell.textContent = item.delivery_status || "-";

    const summaryCell = document.createElement("td");
    summaryCell.className = "notif-message-cell";
    const msgText = document.createElement("span");
    msgText.className = "notif-message-text";
    msgText.textContent = getNotificationSummary(item);
    const toggleLink = document.createElement("span");
    toggleLink.className = "notif-message-toggle";
    summaryCell.appendChild(msgText);
    summaryCell.appendChild(toggleLink);
    // Wire click handler unconditionally; data-expandable controls visibility
    summaryCell.addEventListener("click", () => {
      if (!summaryCell.dataset.expandable) return;
      const expanded = summaryCell.classList.toggle("is-expanded");
      toggleLink.textContent = expanded ? "Show less" : "Show more";
    });

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(item.sent_at);

    const actionCell = document.createElement("td");
    actionCell.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;align-items:center;";
    if (item.id) {
      if (errorReport || freePreview || inboundEmail || item.channel === "feedback") {
        const detailsBtn = document.createElement("button");
        detailsBtn.type = "button";
        detailsBtn.className = "text-button";
        detailsBtn.textContent = freePreview ? "Open" : "Details";
        detailsBtn.style.cssText = "color:#93c5fd;";
        detailsBtn.addEventListener("click", () => showNotificationDetails(item));
        actionCell.appendChild(detailsBtn);
      }
      // Free previews are managed under Service Requests — no Track shortcut here
      const resolveBtn = document.createElement("button");
      resolveBtn.type = "button";
      resolveBtn.className = "text-button";
      resolveBtn.textContent = "Resolve";
      resolveBtn.style.color = "#6ee7b7";
      resolveBtn.addEventListener("click", () => resolveNotification(item.id, row, item));
      actionCell.appendChild(resolveBtn);
    }

    row.append(requestCell, channelCell, statusCell, summaryCell, dateCell, actionCell);
    notificationsBody.appendChild(row);

    // After render: check ACTUAL overflow using scrollHeight (handles narrow columns)
    requestAnimationFrame(() => {
      if (msgText.scrollHeight > msgText.clientHeight + 2) {
        summaryCell.dataset.expandable = "true";
        toggleLink.textContent = "Show more";
      }
    });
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
  return {
    "Request ID": payload.request_id,
    "Notification type": payload.type || "status_update",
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

async function sendProgressUpdate(requestId, message, { emailClient = false } = {}) {
  return await invokeServiceUpdate(
    {
      request_id: requestId,
      progress_update: message,
      type: "progress_update",
      // Progress stays portal-only unless admin explicitly emails
      force_email: Boolean(emailClient),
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
  const patch = { status: newStatus };
  // Ensure checkpoint is never left null when a request becomes active.
  if (String(newStatus) === "active") {
    patch.current_checkpoint = 0;
  }
  const { error } = await supabase
    .from("service_requests")
    .update(patch)
    .eq("id", requestId);

  if (error) throw error;
}

function normalizePathList(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry || "").trim()).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function buildRequestFilesControls(item) {
  const wrap = document.createElement("div");
  wrap.className = "request-files-stack";
  wrap.style.cssText = "display:flex;flex-direction:column;gap:6px;min-width:140px;";

  const sourcePaths = normalizePathList(item.attachment_paths);
  const deliverablePaths = normalizePathList(item.deliverable_paths);

  if (sourcePaths.length) {
    const sourceLabel = document.createElement("div");
    sourceLabel.style.cssText = "font-size:0.72rem;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:0.04em;";
    sourceLabel.textContent = "Client files";
    wrap.appendChild(sourceLabel);
    sourcePaths.forEach((path, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "text-button open-source-file-btn";
      btn.dataset.path = path;
      btn.dataset.bucket = item._free_preview ? "preview-tracks" : inferFileBucket(path, "service-files");
      btn.dataset.action = "open_source";
      btn.textContent = sourcePaths.length === 1 ? "Open source" : `Source ${index + 1}`;
      wrap.appendChild(btn);
    });
  } else {
    const empty = document.createElement("span");
    empty.className = "request-empty";
    empty.textContent = "No source files";
    wrap.appendChild(empty);
  }

  const deliverableLabel = document.createElement("div");
  deliverableLabel.style.cssText = "font-size:0.72rem;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:0.04em;margin-top:4px;";
  deliverableLabel.textContent = "Finished masters";
  wrap.appendChild(deliverableLabel);

  if (deliverablePaths.length) {
    deliverablePaths.forEach((path, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "text-button open-deliverable-file-btn";
      btn.dataset.path = path;
      btn.dataset.bucket = inferFileBucket(path, "service-files");
      btn.dataset.action = "open_master";
      btn.textContent = deliverablePaths.length === 1 ? "Open master" : `Master ${index + 1}`;
      wrap.appendChild(btn);
    });
  }

  const uploadBtn = document.createElement("button");
  uploadBtn.type = "button";
  uploadBtn.className = "text-button upload-deliverable-btn";
  uploadBtn.dataset.requestId = String(item.id);
  uploadBtn.dataset.userId = String(item.user_id || "");
  uploadBtn.textContent = deliverablePaths.length ? "Add master" : "Upload master";
  uploadBtn.title = "Upload finished mix/master for the client to download";
  wrap.appendChild(uploadBtn);

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "audio/*,.wav,.mp3,.aiff,.aif,.flac,.zip";
  fileInput.hidden = true;
  fileInput.className = "upload-deliverable-input";
  fileInput.dataset.requestId = String(item.id);
  fileInput.dataset.userId = String(item.user_id || "");
  wrap.appendChild(fileInput);

  return wrap;
}

async function openStoragePath(path, button, options = {}) {
  if (!path) return;
  const idle = button?.textContent || "Open";
  const buttonLabel = describeAdminButton(button) || idle;
  const preferredBucket = inferFileBucket(path, options.bucket || button?.dataset?.bucket);
  const bucketsToTry = [...new Set([preferredBucket, "preview-tracks", "service-files", "previews"])];
  if (button) {
    button.disabled = true;
    button.textContent = "Opening…";
  }
  let lastError = null;
  const tried = [];
  try {
    for (const bucket of bucketsToTry) {
      const candidates = storagePathCandidates(path, bucket);
      for (const candidate of candidates) {
        tried.push(`${bucket}:${candidate}`);
        const { data, error } = await supabase.storage.from(bucket).createSignedUrl(candidate, 3600);
        if (error) {
          lastError = error;
          continue;
        }
        if (!data?.signedUrl) {
          lastError = new Error("Unable to create a download link.");
          continue;
        }
        window.open(data.signedUrl, "_blank", "noopener,noreferrer");
        return;
      }
    }
    const raw = String(lastError?.message || lastError || "Unable to open file.");
    const notFound = /object not found|not found|404/i.test(raw);
    const friendly = notFound
      ? "That client file is not in storage at the saved path. It may still be uploading, was stored in a different bucket, or was cleaned up."
      : raw;
    setFeedback(friendly, {
      isError: true,
      reportable: true,
      reportContext: {
        action: options.action || button?.dataset?.action || "open_storage_path",
        button: buttonLabel,
        last_click: buttonLabel,
        bucket: preferredBucket,
        stored_path: String(path),
        tried_paths: tried.join(" | "),
        storage_error: raw,
      },
    });
  } catch (error) {
    setFeedback(error.message || "Unable to open file.", {
      isError: true,
      reportable: true,
      reportContext: {
        action: options.action || button?.dataset?.action || "open_storage_path",
        button: buttonLabel,
        last_click: buttonLabel,
        stored_path: String(path),
      },
    });
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idle;
    }
  }
}

async function uploadDeliverableForRequest(requestId, userId, file) {
  if (!requestId) {
    throw new Error("Could not tell which request to attach this master to. Refresh and try again.");
  }
  if (!file) {
    throw new Error("Choose an audio or zip file before uploading the finished master.");
  }
  const ownerId = String(userId || "").trim();
  if (!ownerId) throw new Error("This request has no user id, so files cannot be stored yet.");

  const safeName = String(file.name || "master")
    .replace(/[^\w.\-()+ ]+/g, "_")
    .replace(/\s+/g, "-")
    .slice(0, 120);
  const path = `${ownerId}/deliverables/${requestId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage.from("service-files").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data: row, error: readError } = await supabase
    .from("service_requests")
    .select("deliverable_paths")
    .eq("id", requestId)
    .single();
  if (readError) throw readError;

  const nextPaths = [...normalizePathList(row?.deliverable_paths), path];
  const { error: updateError } = await supabase
    .from("service_requests")
    .update({ deliverable_paths: nextPaths })
    .eq("id", requestId);
  if (updateError) throw updateError;

  return nextPaths;
}

function bindRequestFileControls(root) {
  root.querySelectorAll(".open-source-file-btn, .open-deliverable-file-btn").forEach((button) => {
    button.addEventListener("click", () => openStoragePath(button.dataset.path, button, {
      bucket: button.dataset.bucket,
      action: button.dataset.action,
    }));
  });

  root.querySelectorAll(".upload-deliverable-btn").forEach((button) => {
    button.addEventListener("click", () => {
      const input = button.parentElement?.querySelector(
        `.upload-deliverable-input[data-request-id="${button.dataset.requestId}"]`
      );
      input?.click();
    });
  });

  root.querySelectorAll(".upload-deliverable-input").forEach((input) => {
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      if (!file) return;
      const requestId = Number(input.dataset.requestId);
      const userId = input.dataset.userId || "";
      const button = input.parentElement?.querySelector(
        `.upload-deliverable-btn[data-request-id="${requestId}"]`
      );
      const idle = button?.textContent || "Upload master";
      try {
        if (button) {
          button.disabled = true;
          button.textContent = "Uploading…";
        }
        await uploadDeliverableForRequest(requestId, userId, file);
        setFeedback("Finished master uploaded. The client can download it from their dashboard.");
        await loadRequestsAndNotifications();
      } catch (error) {
        const raw = String(error?.message || error || "");
        const friendly = /non-2xx|FunctionsHttpError|Edge Function/i.test(raw)
          ? "Upload hit a server error (edge function or storage). Check the request row and try again, or report this issue."
          : (raw || "Unable to upload finished master.");
        setFeedback(friendly, {
          isError: true,
          reportable: true,
          reportContext: {
            action: "upload_finished_master",
            request_id: requestId,
            error: raw.slice(0, 400),
          },
        });
        if (button) {
          button.disabled = false;
          button.textContent = idle;
        }
      } finally {
        input.value = "";
      }
    });
  });
}

async function advanceCheckpoint(requestId, currentCheckpoint, maxStage, currentStatus = "active") {
  const safeCurrent = Number.isFinite(Number(currentCheckpoint)) ? Number(currentCheckpoint) : 0;
  const safeMax = Number.isFinite(Number(maxStage)) ? Number(maxStage) : 0;
  const newCheckpoint = Math.min(safeCurrent + 1, safeMax);
  if (!Number.isFinite(newCheckpoint) || newCheckpoint < 0) {
    throw new Error("Invalid checkpoint value.");
  }
  const willComplete = newCheckpoint >= safeMax;
  const nextStatus = willComplete ? "completed" : currentStatus;

  const { error } = await supabase
    .from("service_requests")
    .update({ current_checkpoint: newCheckpoint, status: nextStatus })
    .eq("id", requestId);

  if (error) throw error;
  return { checkpoint: newCheckpoint, status: nextStatus, completed: willComplete };
}

async function saveRejectionData(requestId, reason) {
  const { error } = await supabase
    .from("service_requests")
    .update({
      rejection_reason: reason,
      rejection_date: new Date().toISOString(),
    })
    .eq("id", requestId);
  if (error) throw error;
}

async function invokeIssueRefund(requestId, amountCents = null) {
  const body = { request_id: requestId };
  if (amountCents && amountCents > 0) body.amount_cents = amountCents;
  const { data, error } = await supabase.functions.invoke("issue-refund", { body });
  if (error) throw error;
  return data;
}

function ensureRejectionModal() {
  let modal = document.getElementById("rejection-reason-modal");
  if (modal) return modal;

  modal = document.createElement("dialog");
  modal.id = "rejection-reason-modal";
  modal.innerHTML = `
    <form method="dialog" class="rejection-modal-form" novalidate>
      <h3 class="rejection-modal-title">Mark as Rejected</h3>
      <p class="rejection-modal-desc">You must provide a rejection reason. This is sent directly to the client in a notification email.</p>
      <div id="rejection-templates" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;"></div>
      <textarea
        id="rejection-reason-textarea"
        class="rejection-modal-textarea"
        placeholder="Describe why this request is being rejected so the client understands what happened and what they need to do next."
        rows="5"
        required
      ></textarea>
      <div class="rejection-modal-actions">
        <button type="button" id="rejection-modal-cancel-btn">Cancel</button>
        <button type="submit"  id="rejection-modal-confirm-btn">Mark Rejected &amp; Notify Client</button>
      </div>
    </form>
  `;
  document.body.appendChild(modal);
  return modal;
}

function showRejectionModal(requestTitle, category = "") {
  // Common selectable reasons (copyright-first) + category extras + custom
  const REASON_GROUPS = {
    copyright: [
      { id: "deposit_mismatch", label: "Deposit copy does not match the work described" },
      { id: "incomplete_app", label: "Application incomplete (author/claimant info missing)" },
      { id: "not_protectable", label: "Work does not meet minimum copyright requirements" },
      { id: "wrong_fee", label: "Incorrect filing fee" },
      { id: "bad_format", label: "Deposit format not acceptable" },
      { id: "ownership_unclear", label: "Ownership / chain-of-title not clear" },
      { id: "eligibility", label: "Eligibility for U.S. registration unclear" },
      { id: "duplicate", label: "Appears to be a duplicate filing" },
    ],
    mixing: [
      { id: "tech_req", label: "Files fail technical requirements (WAV/AIFF, bit depth)" },
      { id: "clipping", label: "Clipping / excessive limiting — re-export with headroom" },
      { id: "incomplete_stems", label: "Incomplete stems submission" },
      { id: "corrupt", label: "Files corrupted or unreadable" },
    ],
    general: [
      { id: "out_of_scope", label: "Outside current service scope" },
      { id: "duplicate_req", label: "Duplicate of another open request" },
      { id: "insufficient_info", label: "Insufficient information to begin" },
      { id: "inactive", label: "Closed for inactivity — resubmit if still needed" },
    ],
  };

  const REASON_TEXT = {
    deposit_mismatch: "Deposit copy does not match the work described in the application.",
    incomplete_app: "Application is incomplete — missing required author or claimant information.",
    not_protectable: "The submitted work does not meet the minimum requirements for copyright protection.",
    wrong_fee: "Incorrect filing fee submitted. Please resubmit with the correct fee.",
    bad_format: "The deposit copy format is not acceptable — please resubmit in the required format.",
    ownership_unclear: "Ownership or chain-of-title is not clear enough to file. Please provide documentation of ownership/authorization.",
    eligibility: "Eligibility for U.S. copyright registration is unclear. Please confirm treaty/eligibility details and resubmit.",
    duplicate: "This appears to duplicate an existing filing or request. Please confirm before we proceed.",
    tech_req: "Uploaded files do not meet the minimum technical requirements (24-bit WAV/AIFF required).",
    clipping: "Files are clipping or have excessive limiting — please re-export with headroom.",
    incomplete_stems: "Incomplete stems submission — all required tracks must be uploaded.",
    corrupt: "The uploaded files appear corrupted or cannot be opened.",
    out_of_scope: "This request falls outside the scope of services currently offered.",
    duplicate_req: "Duplicate request — this work is already being handled under a separate request.",
    insufficient_info: "Insufficient information provided to begin work. Please resubmit with full details.",
    inactive: "This request has been inactive and is being closed. Please resubmit if still needed.",
  };

  return new Promise((resolve) => {
    const modal = ensureRejectionModal();
    const textarea = document.getElementById("rejection-reason-textarea");
    const cancelBtn = document.getElementById("rejection-modal-cancel-btn");
    const form = modal.querySelector("form");
    const tplContainer = document.getElementById("rejection-templates");
    const desc = modal.querySelector(".rejection-modal-desc");
    if (desc) {
      desc.textContent = requestTitle
        ? `Rejecting “${requestTitle}”. Choose a common reason or write a custom one. The client receives this in their notification email.`
        : "Choose a common reason or write a custom one. The client receives this in their notification email.";
    }

    const cat = String(category || "").toLowerCase();
    const options = [
      ...(REASON_GROUPS[cat] || []),
      ...(cat === "copyright" ? [] : (REASON_GROUPS.mixing || [])),
      ...REASON_GROUPS.general,
      { id: "custom", label: "Custom reason (write below)" },
    ];
    // Dedupe by id
    const seen = new Set();
    const unique = options.filter((o) => {
      if (seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    });

    if (tplContainer) {
      tplContainer.innerHTML = `
        <fieldset style="border:0;padding:0;margin:0;display:grid;gap:6px;width:100%;">
          <legend style="font-size:0.78rem;color:var(--muted);margin-bottom:4px;">Common reasons</legend>
          ${unique.map((o, i) => `
            <label style="display:flex;gap:8px;align-items:flex-start;font-size:0.84rem;line-height:1.35;cursor:pointer;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);">
              <input type="radio" name="rejection-reason-choice" value="${o.id}" ${i === 0 ? "checked" : ""} style="margin-top:3px;">
              <span>${escapeHtml(o.label)}</span>
            </label>
          `).join("")}
        </fieldset>
      `;
    }

    function applyChoice() {
      const selected = form.querySelector('input[name="rejection-reason-choice"]:checked');
      const id = selected?.value || "custom";
      if (id === "custom") {
        textarea.placeholder = "Write a clear custom reason the client can act on…";
        if (!textarea.dataset.userEdited) textarea.value = "";
        textarea.focus();
        return;
      }
      textarea.value = REASON_TEXT[id] || "";
      delete textarea.dataset.userEdited;
    }

    textarea.value = "";
    delete textarea.dataset.userEdited;
    textarea.addEventListener("input", () => {
      textarea.dataset.userEdited = "1";
      const customRadio = form.querySelector('input[name="rejection-reason-choice"][value="custom"]');
      if (customRadio) customRadio.checked = true;
    }, { once: false });

    tplContainer?.querySelectorAll('input[name="rejection-reason-choice"]').forEach((radio) => {
      radio.addEventListener("change", applyChoice);
    });
    applyChoice();

    let scrollReleased = false;
    const releaseScroll = () => {
      if (scrollReleased) return;
      scrollReleased = true;
      unlockBodyScroll();
    };
    const onCancel = () => {
      modal.close();
      releaseScroll();
      resolve(null);
    };
    const onSubmit = (e) => {
      e.preventDefault();
      const reason = textarea.value.trim();
      if (!reason) { textarea.focus(); return; }
      modal.close();
      releaseScroll();
      resolve(reason);
    };

    cancelBtn.addEventListener("click", onCancel, { once: true });
    form.addEventListener("submit", onSubmit, { once: true });
    modal.addEventListener("cancel", () => {
      releaseScroll();
      resolve(null);
    }, { once: true });
    modal.addEventListener("close", releaseScroll, { once: true });

    lockBodyScroll();
    modal.showModal();
    textarea.focus();
  });
}

// Make all async functions globally available for event handlers
window.updateStatus       = updateStatus;
window.advanceCheckpoint  = advanceCheckpoint;
window.sendProgressUpdate = sendProgressUpdate;
window.sendStatusUpdate   = sendStatusUpdate;
window.saveRejectionData  = saveRejectionData;
window.invokeIssueRefund  = invokeIssueRefund;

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
    if (item._free_preview) {
      row.style.background = "rgba(167,139,250,0.05)";
    }

    const idCell = document.createElement("td");
    idCell.textContent = item._free_preview ? "FP" : String(item.id);
    if (item._free_preview) {
      idCell.title = String(item._preview_row?.id || item.id);
      idCell.style.color = "#c4b5fd";
      idCell.style.fontWeight = "700";
    }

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
    categoryPill.textContent = item._free_preview
      ? "Free preview"
      : (resolveAudioRequestCategoryLabel(item) || item.category || "-");
    if (item._free_preview) {
      categoryPill.style.background = "rgba(167,139,250,0.16)";
      categoryPill.style.color = "#c4b5fd";
    }
    categoryCell.appendChild(categoryPill);

    const statusCell = document.createElement("td");
    const actionsDiv = document.createElement("div");
    actionsDiv.className = "status-actions";

    if (item._free_preview) {
      const openFp = document.createElement("button");
      openFp.type = "button";
      openFp.className = "text-button";
      openFp.textContent = "Open preview";
      openFp.style.color = "#c4b5fd";
      openFp.addEventListener("click", () => openFreePreviewFromRequest(item));
      actionsDiv.appendChild(openFp);

      const fpStatus = item._preview_row?.status || "pending";
      const previewSubmissionId = item._preview_row?.id || String(item.id || "").replace(/^fp-/, "");

      // Unfinished free previews can leave the list without emailing
      if (fpStatus !== "delivered" && fpStatus !== "cancelled" && previewSubmissionId) {
        const dismissBtn = document.createElement("button");
        dismissBtn.type = "button";
        dismissBtn.className = "text-button";
        dismissBtn.textContent = item._preview_row?.preview_path ? "Mark done" : "Remove";
        dismissBtn.title = item._preview_row?.preview_path
          ? "Finish without emailing. The listen page stays live."
          : "Cancel this request and hide it from the active list.";
        dismissBtn.style.color = "#6ee7b7";
        dismissBtn.addEventListener("click", async () => {
          try {
            await dismissFreePreview(previewSubmissionId, {
              cancel: !item._preview_row?.preview_path,
              button: dismissBtn,
            });
          } catch (error) {
            setFeedback(error.message || "Unable to remove free preview.", { isError: true });
          }
        });
        actionsDiv.appendChild(dismissBtn);
      }

      const statusLabel = document.createElement("span");
      statusLabel.className = "muted";
      statusLabel.style.fontSize = "0.8rem";
      statusLabel.textContent = fpStatus === "delivered"
        ? "Done — hidden unless you show finished"
        : fpStatus === "cancelled"
          ? "Cancelled"
        : fpStatus === "processing"
          ? "Preview live — email optional"
          : "Waiting for your 30s preview";
      actionsDiv.appendChild(statusLabel);
      statusCell.appendChild(actionsDiv);
    } else {
    const select = document.createElement("select");
    select.className = "status-select";
    select.dataset.requestId = String(item.id);

    REQUEST_STATUS_OPTIONS.forEach(({ value, label }) => {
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

    if (item.status === "uncorrectable") {
      const refundBtn = document.createElement("button");
      refundBtn.type = "button";
      refundBtn.className = "text-button refund-btn";
      refundBtn.textContent = item.payment_intent_id ? "Issue Refund" : "Refund (manual)";
      refundBtn.dataset.requestId  = String(item.id);
      refundBtn.dataset.hasPayment = item.payment_intent_id ? "1" : "0";
      actionsDiv.appendChild(refundBtn);
    }

    statusCell.appendChild(actionsDiv);
    } // end non-free-preview status actions

    const benefitsCell = document.createElement("td");
    if (item._free_preview) {
      const emptyState = document.createElement("span");
      emptyState.className = "request-empty";
      emptyState.textContent = item._preview_row?.source_is_full_track === true
        ? "Full song"
        : item._preview_row?.source_is_full_track === false
          ? "Short clip"
          : "Free preview";
      benefitsCell.appendChild(emptyState);
    } else {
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
    } // end non-free-preview benefits

    // Checkpoint / Progress column
    const checkpointCell = document.createElement("td");
    if (item._free_preview) {
      const fpNote = document.createElement("div");
      fpNote.className = "checkpoint-label";
      const st = item._preview_row?.status || "pending";
      fpNote.innerHTML = st === "delivered"
        ? "<strong>Email sent</strong>"
        : st === "processing"
          ? "<strong>Ready to email</strong>"
          : "<strong>Needs 30s upload</strong>";
      checkpointCell.appendChild(fpNote);
    } else {
    const stages = getStagesForRequest(item);
    const safeStages = Array.isArray(stages) && stages.length ? stages : CHECKPOINT_STAGES.other;
    const checkpoint = Math.max(0, Number(item.current_checkpoint) || 0);
    const maxStage = safeStages.length - 1;
    const stageIndex = Math.min(checkpoint, maxStage);
    const stageLabel = safeStages[stageIndex]?.label || "Received";

    const controls = document.createElement("div");
    controls.className = "checkpoint-controls";

    const labelEl = document.createElement("div");
    labelEl.className = "checkpoint-label";
    labelEl.innerHTML = `<strong>${escapeHtml(stageLabel)}</strong> (${Math.min(checkpoint + 1, safeStages.length)}/${safeStages.length})`;
    controls.appendChild(labelEl);

    if (item.status === "pending_approval") {
      const activateBtn = document.createElement("button");
      activateBtn.type = "button";
      activateBtn.className = "checkpoint-btn checkpoint-start-btn";
      activateBtn.textContent = "Start request";
      activateBtn.dataset.requestId = String(item.id);
      controls.appendChild(activateBtn);
    } else if (item.status === "active" && checkpoint < maxStage) {
      const nextLabel = safeStages[checkpoint + 1]?.label || "Next";
      const advBtn = document.createElement("button");
      advBtn.type = "button";
      advBtn.className = "checkpoint-btn";
      advBtn.textContent = `→ ${nextLabel}`;
      advBtn.dataset.requestId = String(item.id);
      advBtn.dataset.currentCheckpoint = String(checkpoint);
      advBtn.dataset.maxStage = String(maxStage);
      advBtn.dataset.currentStatus = item.status;
      advBtn.dataset.nextStageLabel = nextLabel;
      advBtn.dataset.reachesFinal = String(checkpoint + 1 >= maxStage);
      controls.appendChild(advBtn);
    } else if (item.status === "completed") {
      const done = document.createElement("span");
      done.className = "checkpoint-label";
      done.style.color = "var(--accent)";
      done.textContent = "All stages complete";
      controls.appendChild(done);

      const undoCompleteBtn = document.createElement("button");
      undoCompleteBtn.type = "button";
      undoCompleteBtn.className = "checkpoint-btn";
      undoCompleteBtn.textContent = "Undo complete";
      undoCompleteBtn.title = "Reopen this request to the last stage (not completed)";
      undoCompleteBtn.dataset.requestId = String(item.id);
      undoCompleteBtn.dataset.undoComplete = "1";
      undoCompleteBtn.dataset.maxStage = String(maxStage);
      controls.appendChild(undoCompleteBtn);
    }

    // Rejection deadline countdown (90-day Copyright Office correction window)
    if (item.rejection_date) {
      const deadline = new Date(item.rejection_date);
      deadline.setDate(deadline.getDate() + 90);
      const msLeft   = deadline.getTime() - Date.now();
      const daysLeft = Math.ceil(msLeft / (1000 * 86400));
      const deadlineEl = document.createElement("div");
      deadlineEl.className = [
        "rejection-deadline",
        daysLeft <= 0  ? "deadline-expired" :
        daysLeft <= 14 ? "deadline-urgent"  :
        daysLeft <= 30 ? "deadline-soon"    : "",
      ].filter(Boolean).join(" ");
      deadlineEl.textContent = daysLeft > 0
        ? `⏱ ${daysLeft}d to refile`
        : "⚠ Window closed";
      deadlineEl.title = `Copyright Office 90-day correction deadline: ${deadline.toLocaleDateString()}`;
      controls.appendChild(deadlineEl);
    }

    checkpointCell.appendChild(controls);
    } // end non-free-preview checkpoint

    const notifyCell = document.createElement("td");
    const notifyPill = document.createElement("span");
    if (item._free_preview) {
      notifyPill.className = "notify-pill on";
      notifyPill.textContent = "Email when ready";
    } else {
    const emailUpdatesEnabled = requestAllowsEmailUpdates(item);
    notifyPill.className = `notify-pill ${emailUpdatesEnabled ? "on" : "off"}`;
    notifyPill.textContent = emailUpdatesEnabled ? "Email updates on" : "Portal only";
    }
    notifyCell.appendChild(notifyPill);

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

    // ── Showcase status pill ──────────────────────────────────────────────────
    if (item.showcase_opted === true) {
      benefitsCell.appendChild(buildBenefitPill("✓ Showcase", "discount"));
    } else if (item.showcase_opted === false) {
      benefitsCell.appendChild(buildBenefitPill("✗ No showcase", "pending"));
    }

    // Files: client source downloads + finished master upload/download
    const filesCell = document.createElement("td");
    filesCell.appendChild(buildRequestFilesControls(item));

    if (item.showcase_opted === true) {
      const consent = document.createElement("div");
      consent.style.cssText = "display:grid;gap:5px;margin-top:8px;padding:8px;border:1px solid rgba(52,211,153,0.38);border-radius:8px;background:rgba(52,211,153,0.08);min-width:150px;";
      const consentLabel = document.createElement("strong");
      consentLabel.style.cssText = "font-size:0.76rem;color:#6ee7b7;";
      consentLabel.textContent = "Client approved showcase";
      const reviewButton = document.createElement("button");
      reviewButton.type = "button";
      reviewButton.className = "text-button";
      reviewButton.style.cssText = "color:#6ee7b7;text-align:left;padding:0;font-size:0.76rem;";
      reviewButton.textContent = "Review files for testimonial library";
      reviewButton.addEventListener("click", () => {
        filesCell.scrollIntoView({ behavior: "smooth", block: "center" });
        filesCell.style.outline = "2px solid rgba(52,211,153,0.75)";
        filesCell.style.outlineOffset = "3px";
        window.setTimeout(() => {
          filesCell.style.outline = "";
          filesCell.style.outlineOffset = "";
        }, 3000);
      });
      const libraryRow = document.createElement("div");
      libraryRow.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;";
      const status = String(item.showcase_library_status || "pending");
      const markBtn = document.createElement("button");
      markBtn.type = "button";
      markBtn.className = "text-button";
      markBtn.textContent = status === "added" ? "In library" : "Mark added to library";
      markBtn.disabled = status === "added";
      markBtn.addEventListener("click", async () => {
        const { error } = await supabase.from("service_requests")
          .update({ showcase_library_status: "added" })
          .eq("id", item.id);
        if (error) {
          setFeedback(error.message || "Could not update library status.", { isError: true });
          return;
        }
        item.showcase_library_status = "added";
        markBtn.textContent = "In library";
        markBtn.disabled = true;
        setFeedback("Marked for the testimonial library.", { isError: false });
      });
      libraryRow.appendChild(markBtn);
      consent.append(consentLabel, reviewButton, libraryRow);
      filesCell.appendChild(consent);
    }

    row.append(idCell, userCell, titleCell, categoryCell, statusCell, benefitsCell, filesCell, checkpointCell, notifyCell, createdCell);

    requestsBody.appendChild(row);
  });

  bindRequestFileControls(requestsBody);

  // Status change handlers
  requestsBody.querySelectorAll(".status-select").forEach((select) => {
    select.addEventListener("change", async () => {
      const requestId   = Number(select.dataset.requestId);
      const item = currentRequests.find((r) => Number(r.id) === requestId) || {};
      const previousValue = item.status || select.value;

      // ── Rejection flow: gather reason before touching the DB ──────────────
      if (select.value === "rejected") {
        const item       = currentRequests.find((r) => Number(r.id) === requestId) || {};
        const priorStatus = item.status || "";
        select.value = priorStatus; // reset visually until admin confirms

        const reason = await showRejectionModal(item.title || `Request #${requestId}`, item.category || "");
        if (!reason) return; // admin cancelled

        try {
          await Promise.all([
            window.updateStatus(requestId, "rejected"),
            window.saveRejectionData(requestId, reason),
          ]);
          const updateResult = await window.sendStatusUpdate(requestId, "rejected", reason);
          setFeedback(
            updateResult?.ok === false
              ? updateResult.error || "Marked as rejected, but the client notification could not be delivered."
              : updateResult?.message || "Marked as rejected and client notified.",
            {
              isError: updateResult?.ok === false,
              reportContext: updateResult?.reportContext,
            }
          );
          await loadRequestsAndNotifications();
        } catch (error) {
          setFeedback(error.message || "Unable to mark request as rejected.", {
            isError: true,
            reportContext: buildNotificationReportContext(
              { request_id: requestId, status: "rejected", type: "status_update" },
              { error: error.message || "Unable to mark request as rejected." }
            ),
          });
        }
        return;
      }

      // ── Standard status change ────────────────────────────────────────────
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
            reportContext: updateResult?.reportContext,
          }
        );
        await loadRequestsAndNotifications();
      } catch (error) {
        select.value = previousValue;
        setFeedback(error.message || "Unable to update status.", {
          isError: true,
          reportContext: buildNotificationReportContext({ request_id: requestId, status: select.value, type: "status_update" }, {
            error: error.message || "Unable to update status.",
          }),
        });
      }
    });
  });

  // Checkpoint advance handlers
  requestsBody.querySelectorAll(".checkpoint-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId = Number(btn.dataset.requestId);
      const maxStage = Number(btn.dataset.maxStage);

      // Undo completion → reopen at last stage as active
      if (btn.dataset.undoComplete === "1") {
        try {
          btn.disabled = true;
          btn.textContent = "Undoing…";
          const lastStage = Number.isFinite(maxStage) && maxStage > 0 ? maxStage - 1 : 0;
          const { error } = await supabase
            .from("service_requests")
            .update({ status: "active", current_checkpoint: lastStage })
            .eq("id", requestId);
          if (error) throw error;
          setFeedback("Completion undone. Request is active again at the last stage.", { isError: false });
          await loadRequestsAndNotifications();
        } catch (error) {
          setFeedback(error.message || "Unable to undo completion.", { isError: true });
          btn.disabled = false;
          btn.textContent = "Undo complete";
        }
        return;
      }

      const currentCheckpoint = Number(btn.dataset.currentCheckpoint);
      const currentStatus = btn.dataset.currentStatus || "active";
      const nextStageLabel = btn.dataset.nextStageLabel || "next checkpoint";
      const willComplete = btn.dataset.reachesFinal === "true";

      if (willComplete) {
        const ok = window.confirm(
          "Mark this request completed? You can undo from the checkpoint column if you need to reopen it.",
        );
        if (!ok) return;
      }

      try {
        btn.disabled = true;
        btn.textContent = "Advancing...";
        const previousCheckpoint = currentCheckpoint;
        const previousStatus = currentStatus;
        const result = await window.advanceCheckpoint(requestId, currentCheckpoint, maxStage, currentStatus);
        let notificationResult = { ok: true };

        if (result.completed) {
          notificationResult = await window.sendStatusUpdate(
            requestId,
            "completed"
          );
        } else {
          // Portal only — clients are not emailed on every checkpoint
          const progressMessage = `Progress update: moved to ${nextStageLabel}.`;
          notificationResult = await window.sendProgressUpdate(requestId, progressMessage, {
            emailClient: false,
          });
        }

        if (result.completed) {
          // Offer immediate undo toast (reopen without waiting for table rebind)
          setFeedback(
            notificationResult?.ok === false
              ? notificationResult.error || "Marked completed, but the completion email was not delivered. You can still undo below."
              : "Request marked completed. Client was emailed.",
            {
              isError: notificationResult?.ok === false,
              reportContext: notificationResult?.reportContext,
            }
          );
          // Temporary undo affordance in feedback area via confirm on next action is weak —
          // primary undo is the table button after reload.
          window.__lastCompletedUndo = { requestId, previousCheckpoint, previousStatus, at: Date.now() };
        } else {
          setFeedback(
            notificationResult?.ok === false
              ? notificationResult.error || "Checkpoint advanced, but the portal update failed."
              : `Moved to ${nextStageLabel}. Saved on the client dashboard (no email).`,
            {
              isError: notificationResult?.ok === false,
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
        setFeedback("");
        await window.updateStatus(requestId, "active");
        // Start confirmation email (only emails for "active" / completed / action-required)
        const notificationResult = await window.sendStatusUpdate(
          requestId,
          "active",
          "Your request is now active."
        );

        setFeedback(
          notificationResult?.ok === false
            ? notificationResult.error || "Request activated, but the start confirmation email was not delivered."
            : "Request started. Client was emailed a confirmation.",
          {
            isError: notificationResult?.ok === false,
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

  // Send update handlers (portal by default; optional email)
  requestsBody.querySelectorAll(".send-update-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId = Number(btn.dataset.requestId);
      const message = prompt(
        t(
          "admin.prompt.progress_update",
          "Message for the client dashboard (they are not emailed unless you choose to email next):",
        ),
      );
      if (message && message.trim()) {
        try {
          const emailClient = window.confirm(
            "Also email this message to the client?\n\nOK = email + dashboard\nCancel = dashboard only (recommended for routine updates)",
          );
          const result = await window.sendProgressUpdate(requestId, message.trim(), { emailClient });
          setFeedback(
            result?.ok === false
              ? result.error || "Progress update could not be saved."
              : emailClient
                ? (result?.message || "Update emailed to the client.")
                : "Update saved on the client dashboard (no email).",
            {
              isError: result?.ok === false,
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

  // Issue Refund handlers
  requestsBody.querySelectorAll(".refund-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const requestId  = Number(btn.dataset.requestId);
      const hasPayment = btn.dataset.hasPayment === "1";

      if (!hasPayment) {
        setFeedback(
          "No Stripe payment is on record for this request. Issue the refund manually in the Stripe Dashboard, then set the status to Cancelled here.",
          { isError: true }
        );
        return;
      }

      const confirmed = confirm(
        `Issue a full refund for request #${requestId}?\n\nThis will process the Stripe refund immediately and change the request status to Cancelled.`
      );
      if (!confirmed) return;

      try {
        btn.disabled = true;
        btn.textContent = "Processing\u2026";

        const result = await window.invokeIssueRefund(requestId);

        if (!result?.ok) {
          throw new Error(result?.error || "Refund failed.");
        }

        // Auto-notify client with refund confirmation
        const notifyResult = await window.sendStatusUpdate(
          requestId,
          "cancelled",
          `Your refund has been processed. ${result.amount_formatted || ""} will appear on your original payment method within 5\u201310 business days.`.trim()
        );

        setFeedback(
          `${result.message}${
            notifyResult?.ok === false
              ? " Client notification could not be delivered automatically."
              : " Client has been notified."
          }`,
          { isError: false }
        );
        await loadRequestsAndNotifications();
      } catch (error) {
        setFeedback(error.message || "Unable to process refund.", { isError: true });
        btn.disabled = false;
        btn.textContent = "Issue Refund";
      }
    });
  });
}

function withTimeout(promise, ms, label = "Request") {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s. Try Refresh.`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer != null) window.clearTimeout(timer);
  });
}

function shouldFallbackAdminRequests(error) {
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("structure of query does not match function result type") ||
    message.includes("return type mismatch") ||
    message.includes("could not find the function public.get_admin_requests") ||
    message.includes("function public.get_admin_requests") ||
    message.includes("not authorized") ||
    message.includes("not authorised")
  );
}

async function fetchAdminRequests() {
  // Session is already refreshed in requireAuth — avoid a second refreshSession
  // (concurrent refreshes can hang the Supabase client and leave admin stuck on Loading).
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new Error("Session expired. Please log in again.");
  }

  const rpcResult = await withTimeout(
    supabase.rpc("get_admin_requests"),
    20000,
    "Admin requests",
  );

  if (!rpcResult.error) {
    return rpcResult;
  }

  if (!shouldFallbackAdminRequests(rpcResult.error)) {
    return rpcResult;
  }

  const fallbackResult = await withTimeout(
    supabase
      .from("service_requests")
      .select("id, user_id, title, category, description, status, notify_by_email, current_checkpoint, created_at, rejection_reason, rejection_date, payment_intent_id, payment_amount_cents, preview_path, showcase_opted, showcase_library_status, attachment_paths, deliverable_paths")
      .not("status", "in", showFinishedRequests ? "()" : "(completed,cancelled)")
      .order("created_at", { ascending: false })
      .limit(150),
    20000,
    "Admin requests fallback",
  );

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
    .select("id, description")
    .in("id", requestIds);

  if (error) {
    return requests || [];
  }

  const descriptionsById = new Map((data || []).map((item) => [Number(item.id), item.description || ""]));
  return (requests || []).map((item) => ({
    ...item,
    description: descriptionsById.get(Number(item.id)) || item.description || "",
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
    const analytics = await withTimeout(getAdminAnalytics(), 20000, "Analytics");
    const summary = analytics?.summary || {};

    if (kpiActive) kpiActive.textContent = String(summary.active_customers ?? 0);
    if (kpiRepeat) kpiRepeat.textContent = String(summary.repeat_clients ?? 0);
    if (kpiTotal) kpiTotal.textContent = String(summary.total_requests ?? 0);
    if (kpiPending) kpiPending.textContent = String(summary.pending_approval ?? 0);

    const patterns = Array.isArray(analytics?.service_patterns)
      ? analytics.service_patterns
      : [];
    renderPatterns(patterns);
  } catch (err) {
    if (kpiActive) kpiActive.textContent = "—";
    if (kpiRepeat) kpiRepeat.textContent = "—";
    if (kpiTotal) kpiTotal.textContent = "—";
    if (kpiPending) kpiPending.textContent = "—";
    renderPatterns([]);
    throw err;
  }
}

async function loadRequestsAndNotifications() {
  try {
    const [requestsResult, freePreviewResult, notificationsResult] = await Promise.allSettled([
      fetchAdminRequests(),
      withTimeout(fetchFreePreviewRequests(), 20000, "Free previews"),
      withTimeout(
        supabase
          .from("notification_events")
          .select("id, service_request_id, channel, delivery_status, payload, sent_at, admin_note")
          .eq("channel", "feedback")
          .order("sent_at", { ascending: false })
          .limit(100),
        20000,
        "Notifications",
      ),
    ]);

    let freePreviewRows = [];
    if (freePreviewResult.status === "fulfilled") {
      freePreviewRows = freePreviewResult.value || [];
    } else {
      console.warn("Free previews failed to load:", freePreviewResult.reason);
    }

    if (requestsResult.status === "fulfilled") {
      const { data: requests, error: requestError } = requestsResult.value;
      if (requestError) {
        setFeedback(`Requests failed to load: ${requestError.message || "Unknown error."}`, {
          panel: "requests",
        });
        renderRequests([]);
      } else {
        const FINISHED = new Set(["completed", "cancelled"]);
        // Fulfilled work is dismissed from the active board (toggle to show again)
        const serviceFiltered = showFinishedRequests
          ? (requests || [])
          : (requests || []).filter((r) => !FINISHED.has(r.status));
        const fpFiltered = showFinishedRequests
          ? freePreviewRows
          : freePreviewRows.filter((r) => !FINISHED.has(r.status));
        let hydrated = serviceFiltered;
        try {
          hydrated = await withTimeout(
            hydrateAdminRequests(serviceFiltered),
            15000,
            "Request details",
          );
        } catch (hydrateErr) {
          console.warn("Request hydration failed:", hydrateErr);
        }
        // Free previews float to the top of Manage Requests
        renderRequests([...fpFiltered, ...hydrated]);
      }
    } else {
      setFeedback(`Requests failed to load: ${requestsResult.reason?.message || "Unknown error."}`, {
        panel: "requests",
      });
      // Still show free previews if service requests fail
      const fpFiltered = showFinishedRequests
        ? freePreviewRows
        : freePreviewRows.filter((r) => !["completed", "cancelled"].includes(r.status));
      renderRequests(fpFiltered);
    }

    if (notificationsResult.status === "fulfilled") {
      const { data: notifications, error: notificationError } = notificationsResult.value;
      if (notificationError) {
        setFeedback(`Notifications failed to load: ${notificationError.message || "Unknown error."}`, {
          panel: "notifications",
        });
        renderNotifications([]);
      } else {
        // Free previews no longer live in Notifications — only true feedback/error reports + inbound mail
        const activeIds = new Set(
          currentRequests.filter((r) => !r._free_preview).map((r) => Number(r.id))
        );
        const visible = (notifications || []).filter((n) => {
          if (isFreePreviewNotification(n)) return false;
          if (isInboundEmailNotification(n)) return false;
          if (n.channel === "feedback") return true;
          if (!n.service_request_id) return true;
          return activeIds.has(Number(n.service_request_id));
        });
        renderNotifications(visible);
      }
    } else {
      setFeedback(`Notifications failed to load: ${notificationsResult.reason?.message || "Unknown error."}`, {
        panel: "notifications",
      });
      renderNotifications([]);
    }
  } catch (err) {
    // Never leave the tables stuck on "Loading..."
    try { renderRequests([]); } catch { /* ignore */ }
    try { renderNotifications([]); } catch { /* ignore */ }
    throw err;
  }
}

async function init() {
  if (adminFeedbackShortcut) {
    adminFeedbackShortcut.textContent = `Press ${window.MaxcrenFeedback?.getShortcutLabel?.() || "Ctrl + Enter"} to send`;
  }

  window.MaxcrenFeedback?.initKindPickers?.(adminFeedbackForm || document);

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
    if (event.key !== "Escape") return;
    if (!adminFeedbackForm || !adminFeedbackForm.classList.contains("active")) return;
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

  const refreshBtn = document.getElementById("refresh-btn");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => {
      window.location.reload();
    });
  }

  const [analyticsResult, tablesResult, inboxResult] = await Promise.allSettled([
    loadAdminAnalytics(),
    loadRequestsAndNotifications(),
    initAdminInbox(),
  ]);

  const failures = [];
  if (analyticsResult.status === "rejected") {
    failures.push(analyticsResult.reason?.message || "Analytics failed to load.");
  }
  if (tablesResult.status === "rejected") {
    failures.push(tablesResult.reason?.message || "Admin data failed to load.");
  }
  if (inboxResult.status === "rejected") {
    failures.push(inboxResult.reason?.message || "Inbox failed to load.");
  }
  if (failures.length) {
    setFeedback(failures.join(" "), { isError: true });
  }

  // Final safety net: never leave Loading… placeholders if something escaped
  if (patternBody?.textContent?.includes("Loading")) {
    try { renderPatterns([]); } catch { /* ignore */ }
  }
  if (notificationsBody?.textContent?.includes("Loading")) {
    try { renderNotifications([]); } catch { /* ignore */ }
  }
  if (requestsBody?.textContent?.includes("Loading")) {
    try { renderRequests([]); } catch { /* ignore */ }
  }
}

init().catch((error) => {
  try { renderPatterns([]); } catch { /* ignore */ }
  try { renderNotifications([]); } catch { /* ignore */ }
  try { renderRequests([]); } catch { /* ignore */ }
  try { loadInbox(); } catch { /* ignore */ }
  setFeedback(error.message || "Unable to load admin portal.", { isError: true });
});
