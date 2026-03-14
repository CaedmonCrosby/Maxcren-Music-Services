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
    patternBody.innerHTML = '<tr><td colspan="2" class="muted">No data yet.</td></tr>';
    return;
  }

  patterns.forEach((item) => {
    const row = document.createElement("tr");
    row.innerHTML = `<td>${item.category || "uncategorized"}</td><td>${item.request_count}</td>`;
    patternBody.appendChild(row);
  });
}

function renderNotifications(items) {
  if (!notificationsBody) return;
  notificationsBody.innerHTML = "";

  if (!items.length) {
    notificationsBody.innerHTML = '<tr><td colspan="4" class="muted">No notifications sent yet.</td></tr>';
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${item.service_request_id || "-"}</td>
      <td>${item.channel}</td>
      <td>${item.delivery_status}</td>
      <td>${formatDate(item.sent_at)}</td>
    `;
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
    requestsBody.innerHTML = '<tr><td colspan="7" class="muted">No requests available.</td></tr>';
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td>${item.id}</td>
      <td>${item.user_email || item.user_id}</td>
      <td>${item.title}</td>
      <td>${item.category || "-"}</td>
      <td>
        <select data-request-id="${item.id}" class="status-select">
          <option value="pending_approval" ${item.status === "pending_approval" ? "selected" : ""}>pending_approval</option>
          <option value="active" ${item.status === "active" ? "selected" : ""}>active</option>
          <option value="completed" ${item.status === "completed" ? "selected" : ""}>completed</option>
          <option value="cancelled" ${item.status === "cancelled" ? "selected" : ""}>cancelled</option>
        </select>
      </td>
      <td>${item.notify_by_email ? "yes" : "no"}</td>
      <td>${formatDate(item.created_at)}</td>
    `;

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
  const [{ data: requests, error: requestError }, { data: notifications, error: notificationError }] = await Promise.all([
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

  if (requestError) throw requestError;
  if (notificationError) throw notificationError;

  renderRequests(requests || []);
  renderNotifications(notifications || []);
}

async function init() {
  const session = await requireAuth("auth.html");
  if (!session) return;

  const admin = await isAdmin();
  if (!admin) {
    window.location.href = "dashboard.html";
    return;
  }

  await Promise.all([loadAdminAnalytics(), loadRequestsAndNotifications()]);
}

init().catch((error) => {
  setFeedback(error.message || "Unable to load admin portal.");
});
