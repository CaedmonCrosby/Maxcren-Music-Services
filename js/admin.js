import { getAdminAnalytics, isAdmin, requireAuth, supabase } from "./supabase-client.js";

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
  mixing: [
    { label: "Received" },
    { label: "Mixing" },
    { label: "Mastering" },
    { label: "Quality Check" },
    { label: "Finished" },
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

function setFeedback(message) {
  if (!feedback) return;
  feedback.textContent = message || "";
}

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString();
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
    cell.colSpan = 4;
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

    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(item.sent_at);

    row.append(requestCell, channelCell, statusCell, dateCell);
    notificationsBody.appendChild(row);
  });
}

async function sendProgressUpdate(requestId, message) {
  try {
    const { data, error } = await supabase.functions.invoke("notify-service-update", {
      body: {
        request_id: requestId,
        progress_update: message,
        type: "progress_update",
      },
    });

    if (error) {
      return {
        ok: false,
        error: error.message || "Unable to send progress update.",
      };
    }

    if (data?.ok === false) {
      return {
        ok: false,
        error: data.error || "Progress update was saved, but the email notification was not delivered.",
        channel: data.channel,
        delivery_status: data.delivery_status,
      };
    }

    return data || { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error?.message || "Unable to send progress update.",
    };
  }
}

async function sendStatusUpdate(requestId, status, message = "") {
  try {
    const { data, error } = await supabase.functions.invoke("notify-service-update", {
      body: {
        request_id: requestId,
        status,
        progress_update: message || undefined,
        type: "status_update",
      },
    });

    if (error) {
      return {
        ok: false,
        error: error.message || "Unable to send status update.",
      };
    }

    if (data?.ok === false) {
      return {
        ok: false,
        error: data.error || "Status was updated, but the email notification was not delivered.",
        channel: data.channel,
        delivery_status: data.delivery_status,
      };
    }

    return data || { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error?.message || "Unable to send status update.",
    };
  }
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

function getStagesForCategory(category) {
  return CHECKPOINT_STAGES[category] || CHECKPOINT_STAGES.other;
}

function renderRequests(items) {
  if (!requestsBody) return;
  requestsBody.innerHTML = "";

  if (!items.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 8;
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
    categoryCell.textContent = item.category || "-";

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

    // Checkpoint / Progress column
    const checkpointCell = document.createElement("td");
    const stages = getStagesForCategory(item.category);
    const checkpoint = item.current_checkpoint ?? 0;
    const maxStage = stages.length - 1;

    const controls = document.createElement("div");
    controls.className = "checkpoint-controls";

    const labelEl = document.createElement("div");
    labelEl.className = "checkpoint-label";
    labelEl.innerHTML = `<strong>${stages[Math.min(checkpoint, maxStage)].label}</strong> (${Math.min(checkpoint + 1, stages.length)}/${stages.length})`;
    controls.appendChild(labelEl);

    if (item.status === "active" && checkpoint < maxStage) {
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

    row.append(idCell, userCell, titleCell, categoryCell, statusCell, checkpointCell, notifyCell, createdCell);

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
            ? updateResult.error || "Status updated, but the email notification was not delivered."
            : "Status updated successfully."
        );
        await loadRequestsAndNotifications();
      } catch (error) {
        setFeedback(error.message || "Unable to update status.");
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
              ? notificationResult.error || "Checkpoint advanced, but the completion email was not delivered."
              : "Checkpoint advanced and request automatically marked completed."
          );
        } else {
          setFeedback(
            notificationResult?.ok === false
              ? notificationResult.error || "Checkpoint advanced, but the progress email was not delivered."
              : "Checkpoint advanced successfully."
          );
        }

        await loadRequestsAndNotifications();
      } catch (error) {
        const errorMessage = String(error?.message || "");
        if (errorMessage.toLowerCase().includes("edge function returned a non-2xx status code")) {
          setFeedback("Checkpoint advanced. Notification delivery reported an error, but progress was saved.");
          await loadRequestsAndNotifications();
          return;
        }

        setFeedback(error.message || "Unable to advance checkpoint.");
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
                : "Progress update sent to client."
            );
          } catch (error) {
            setFeedback(error.message || "Unable to send progress update.");
          }
        }
      });
    }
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
    .select("id, user_id, title, category, status, notify_by_email, current_checkpoint, created_at")
    .order("created_at", { ascending: false })
    .limit(150);

  if (fallbackResult.error) {
    return rpcResult;
  }

  return {
    data: (fallbackResult.data || []).map((item) => ({
      ...item,
      user_email: null,
    })),
    error: null,
  };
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
      .select("service_request_id, channel, delivery_status, sent_at")
      .order("sent_at", { ascending: false })
      .limit(100),
  ]);

  if (requestsResult.status === "fulfilled") {
    const { data: requests, error: requestError } = requestsResult.value;
    if (requestError) {
      setFeedback(`Requests failed to load: ${requestError.message || "Unknown error."}`);
      renderRequests([]);
    } else {
      renderRequests(requests || []);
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