import { getAdminAnalytics, isAdmin, requireAuth, supabase } from "./supabase-client.js";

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

async function updateStatus(requestId, status) {
  const { error } = await supabase
    .from("service_requests")
    .update({ status })
    .eq("id", requestId);

  if (error) throw error;

  const { error: notifyError } = await supabase.functions.invoke("notify-service-update", {
    body: {
      request_id: requestId,
      status,
    },
  });

  if (notifyError) {
    setFeedback("Status updated, but notification hook failed. Check edge function logs.");
  }
}

function renderRequests(items) {
  if (!requestsBody) return;
  requestsBody.innerHTML = "";

  if (!items.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 7;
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
    const select = document.createElement("select");
    select.className = "status-select";
    select.dataset.requestId = String(item.id);

    ["pending_approval", "active", "completed", "cancelled"].forEach((statusValue) => {
      const option = document.createElement("option");
      option.value = statusValue;
      option.textContent = statusValue;
      if (item.status === statusValue) {
        option.selected = true;
      }
      select.appendChild(option);
    });

    statusCell.appendChild(select);

    const notifyCell = document.createElement("td");
    notifyCell.textContent = item.notify_by_email ? "yes" : "no";

    const createdCell = document.createElement("td");
    createdCell.textContent = formatDate(item.created_at);

    row.append(idCell, userCell, titleCell, categoryCell, statusCell, notifyCell, createdCell);

    requestsBody.appendChild(row);
  });

  requestsBody.querySelectorAll(".status-select").forEach((select) => {
    select.addEventListener("change", async () => {
      const requestId = Number(select.dataset.requestId);
      try {
        await updateStatus(requestId, select.value);
      } catch (error) {
        setFeedback(error.message || "Unable to update status.");
      }
    });
  });
}

async function loadAdminAnalytics() {
  const analytics = await getAdminAnalytics();
  const summary = analytics?.summary || {};

  if (kpiActive) kpiActive.textContent = summary.active_customers || 0;
  if (kpiRepeat) kpiRepeat.textContent = summary.repeat_clients || 0;
  if (kpiTotal) kpiTotal.textContent = summary.total_requests || 0;
  if (kpiPending) kpiPending.textContent = summary.pending_approval || 0;

  renderPatterns(analytics?.service_patterns || []);
}

async function loadRequestsAndNotifications() {
  const [requestsResult, notificationsResult] = await Promise.allSettled([
    supabase
      .from("admin_service_requests")
      .select("id, user_id, user_email, title, category, status, notify_by_email, created_at")
      .order("created_at", { ascending: false })
      .limit(150),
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
  const session = await requireAuth("auth.html");
  if (!session) return;

  const admin = await isAdmin();
  if (!admin) {
    window.location.href = "dashboard.html";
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