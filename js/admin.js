import { getAdminAnalytics, isAdmin, requireAuth, supabase } from "./supabase-client.js";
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
const feedback = document.getElementById("admin-feedback");
let currentRequests = [];

function setFeedback(message, options = {}) {
  if (!feedback) return;
  renderFeedbackMessage(feedback, message, {
    isError: Boolean(options.isError),
    reportable: options.reportable ?? "auto",
    source: "Admin dashboard",
    reportContext: options.reportContext || null,
  });
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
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
    return `Status: ${payload.status.trim()}`;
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
  return {
    "Request ID": payload.request_id,
    "Notification type": payload.type || "status_update",
    "Target status": payload.status || "",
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

  if (!items.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 9;
    cell.className = "muted";
    cell.textContent = "No requests available.";
    row.appendChild(cell);
    requestsBody.appendChild(row);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("tr");

    const idCell = document.createElement("td");
    idCell.textContent = String(item.id);

    const userCell = document.createElement("td");
    userCell.textContent = item.user_email || item.user_id || "-";

    const titleCell = document.createElement("td");
    titleCell.textContent = item.title || "-";

    const categoryCell = document.createElement("td");
    categoryCell.textContent = resolveAudioRequestCategoryLabel(item) || item.category || "-";

    const statusCell = document.createElement("td");
    const actionsDiv = document.createElement("div");
    actionsDiv.style.display = "flex";
    actionsDiv.style.gap = "0.5rem";
    actionsDiv.style.alignItems = "center";

    const select = document.createElement("select");
    select.className = "status-select";
    select.dataset.requestId = String(item.id);

    ["pending_payment", "pending_approval", "active", "completed", "cancelled"].forEach((statusValue) => {
      const option = document.createElement("option");
      option.value = statusValue;
      option.textContent = statusValue;
      if (item.status === statusValue) {
        option.selected = true;
      }
      select.appendChild(option);
    });

    const progressBtn = document.createElement("button");
    progressBtn.className = "text-button";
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
      benefitsCell.className = "muted";
      benefitsCell.textContent = "-";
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

    const notifyCell = document.createElement("td");
    notifyCell.textContent = item.notify_by_email ? "yes" : "no";

    const createdCell = document.createElement("td");
    createdCell.textContent = formatDate(item.created_at);

    row.append(idCell, userCell, titleCell, categoryCell, statusCell, benefitsCell, checkpointCell, notifyCell, createdCell);

    requestsBody.appendChild(row);
  });

  // Status change handlers
  requestsBody.querySelectorAll(".status-select").forEach((select) => {
    select.addEventListener("change", async () => {
      const requestId = Number(select.dataset.requestId);
      try {
        await window.updateStatus(requestId, select.value);
        const updateResult = await window.sendStatusUpdate(
          requestId,
          select.value,
          select.value === "completed" ? undefined : `Your request status is now ${select.value}.`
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
  requestsBody.querySelectorAll(".text-button").forEach((btn) => {
    if (btn.textContent === "Send Update") {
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
    }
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
    .select("id, user_id, title, category, description, status, notify_by_email, current_checkpoint, created_at")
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

async function loadRequestsAndNotifications() {
  const [requestsResult, notificationsResult] = await Promise.allSettled([
    fetchAdminRequests(),
    supabase
      .from("notification_events")
      .select("service_request_id, channel, delivery_status, payload, sent_at")
      .order("sent_at", { ascending: false })
      .limit(100),
  ]);

  if (requestsResult.status === "fulfilled") {
    const { data: requests, error: requestError } = requestsResult.value;
    if (requestError) {
      setFeedback(`Requests failed to load: ${requestError.message || "Unknown error."}`);
      renderRequests([]);
    } else {
      renderRequests(await hydrateRequestDescriptions(requests || []));
    }
  } else {
    setFeedback(`Requests failed to load: ${requestsResult.reason?.message || "Unknown error."}`);
    renderRequests([]);
  }

  if (notificationsResult.status === "fulfilled") {
    const { data: notifications, error: notificationError } = notificationsResult.value;
    if (notificationError) {
      setFeedback(`Notifications failed to load: ${notificationError.message || "Unknown error."}`);
      renderNotifications([]);
    } else {
      renderNotifications(notifications || []);
    }
  } else {
    setFeedback(`Notifications failed to load: ${notificationsResult.reason?.message || "Unknown error."}`);
    renderNotifications([]);
  }
}

async function init() {
  const session = await requireAuth("/auth");
  if (!session) return;

  const admin = await isAdmin();
  if (!admin) {
    window.location.href = "/dashboard";
    return;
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