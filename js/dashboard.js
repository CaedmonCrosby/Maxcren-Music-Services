import {
  getAppRole,
  getNewsletterSubscription,
  getProfile,
  requireAuth,
  setNewsletterSubscription,
  signOut,
  supabase,
  upsertProfile,
} from "./supabase-client.js";

const STATUS_ORDER = ["active", "pending_approval", "completed", "cancelled"];

const STATUS_META = {
  pending_approval: { label: "Pending approval" },
  active: { label: "Active" },
  completed: { label: "Completed" },
  cancelled: { label: "Cancelled" },
};

const CATEGORY_LABELS = {
  copyright: "Copyright registration",
  mixing: "Mixing / mastering",
  technical: "Technical support",
  distribution: "Distribution support",
  other: "Other",
};

const MAX_ATTACHMENT_SIZE_BYTES = 50 * 1024 * 1024;

const elements = {
  adminLink: document.getElementById("admin-link"),
  email: document.getElementById("dashboard-email"),
  heroLastUpdate: document.getElementById("hero-last-update"),
  heroTotalRequests: document.getElementById("hero-total-requests"),
  historyFeedback: document.getElementById("history-feedback"),
  logoutButton: document.getElementById("dashboard-logout-btn"),
  newsletterFeedback: document.getElementById("newsletter-feedback"),
  newsletterStatus: document.getElementById("newsletter-status"),
  newsletterSubscribeButton: document.getElementById("newsletter-subscribe-btn"),
  newsletterUnsubscribeButton: document.getElementById("newsletter-unsubscribe-btn"),
  notesFeedback: document.getElementById("notes-feedback"),
  notesInput: document.getElementById("notes-input"),
  notesList: document.getElementById("notes-list"),
  notesSaveButton: document.getElementById("save-notes-btn"),
  notesClearButton: document.getElementById("clear-notes-btn"),
  profileFeedback: document.getElementById("profile-feedback"),
  profileForm: document.getElementById("profile-form"),
  requestList: document.getElementById("request-list"),
  requestsBody: document.getElementById("requests-body"),
  statusCounts: document.getElementById("status-counts"),
  ticketAttachment: document.getElementById("ticket-attachment"),
  ticketFeedback: document.getElementById("ticket-feedback"),
  ticketForm: document.getElementById("ticket-form"),
  username: document.getElementById("dashboard-username"),
};

const state = {
  currentUser: null,
  requests: [],
};

function setFeedback(element, message, isError = false) {
  if (!element) return;

  element.textContent = message || "";
  element.style.display = message ? "block" : "none";
  element.classList.toggle("error", Boolean(message && isError));
}

function setButtonLoading(button, loading, idleLabel, loadingLabel = "Saving...") {
  if (!button) return;

  if (!button.dataset.idleLabel) {
    button.dataset.idleLabel = idleLabel || button.textContent || "";
  }

  button.disabled = loading;
  button.textContent = loading ? loadingLabel : button.dataset.idleLabel;
}

function formatDate(value, options) {
  if (!value) return "-";
  return new Date(value).toLocaleString(undefined, options);
}

function formatCategory(value) {
  if (!value) return "Uncategorized";
  return CATEGORY_LABELS[value] || value.replace(/_/g, " ");
}

function getStatusLabel(status) {
  return STATUS_META[status]?.label || status || "Unknown";
}

function getNotesStorageKey() {
  return state.currentUser ? `dashboard_notes_${state.currentUser.id}` : null;
}

function readNotes() {
  const key = getNotesStorageKey();
  if (!key) return [];

  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeNotes(notes) {
  const key = getNotesStorageKey();
  if (!key) return;
  localStorage.setItem(key, JSON.stringify(notes));
}

function createStatusPill(status) {
  const pill = document.createElement("span");
  pill.className = `status-pill ${status || "pending_approval"}`;
  pill.textContent = getStatusLabel(status);
  return pill;
}

function createAttachmentButton(path) {
  if (!path) {
    const muted = document.createElement("span");
    muted.className = "muted";
    muted.textContent = "No file";
    return muted;
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "text-button request-file-btn";
  button.dataset.attachmentPath = path;
  button.textContent = "Open file";
  return button;
}

function renderStatusSummary(requests) {
  if (!elements.statusCounts) return;

  const counts = {
    active: 0,
    pending_approval: 0,
    completed: 0,
    cancelled: 0,
  };

  requests.forEach((request) => {
    if (counts[request.status] !== undefined) {
      counts[request.status] += 1;
    }
  });

  elements.statusCounts.innerHTML = "";

  STATUS_ORDER.forEach((status) => {
    const card = document.createElement("div");
    card.className = "status-card";
    card.innerHTML = `<h4>${getStatusLabel(status)}</h4><p>${counts[status]}</p>`;
    elements.statusCounts.appendChild(card);
  });

  if (elements.heroTotalRequests) {
    elements.heroTotalRequests.textContent = String(requests.length);
  }

  if (elements.heroLastUpdate) {
    elements.heroLastUpdate.textContent = requests.length
      ? formatDate(requests[0].updated_at || requests[0].created_at, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "No activity yet";
  }
}

function renderRequestList(requests) {
  if (!elements.requestList) return;

  elements.requestList.innerHTML = "";

  if (!requests.length) {
    elements.requestList.innerHTML = `
      <div class="empty-state">
        <strong>No service requests yet</strong>
        <p>Submit your first request below and it will appear here with live status tracking.</p>
      </div>
    `;
    return;
  }

  requests.forEach((request) => {
    const item = document.createElement("article");
    item.className = "request-item";

    const header = document.createElement("div");
    header.className = "request-item-header";

    const titleGroup = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "request-title";
    title.textContent = request.title;

    const meta = document.createElement("div");
    meta.className = "request-meta";
    meta.innerHTML = `
      <span>#${request.id}</span>
      <span>${formatCategory(request.category)}</span>
      <span>Created ${formatDate(request.created_at)}</span>
      <span>Updated ${formatDate(request.updated_at)}</span>
    `;

    titleGroup.append(title, meta);
    header.append(titleGroup, createStatusPill(request.status));

    const description = document.createElement("p");
    description.className = "request-description";
    description.textContent = request.description;

    const actions = document.createElement("div");
    actions.className = "request-actions";

    const historyLink = document.createElement("a");
    historyLink.className = "text-button";
    historyLink.href = `#request-row-${request.id}`;
    historyLink.textContent = "View in history";

    const notification = document.createElement("span");
    notification.className = "muted";
    notification.textContent = request.notify_by_email ? "Email updates on" : "Portal updates only";

    actions.append(historyLink, createAttachmentButton(request.attachment_path), notification);
    item.append(header, description, actions);
    elements.requestList.appendChild(item);
  });
}

function renderRequestHistory(requests) {
  if (!elements.requestsBody) return;

  elements.requestsBody.innerHTML = "";

  if (!requests.length) {
    elements.requestsBody.innerHTML = `
      <tr>
        <td colspan="7" class="muted">No requests submitted yet.</td>
      </tr>
    `;
    return;
  }

  requests.forEach((request) => {
    const row = document.createElement("tr");
    row.id = `request-row-${request.id}`;

    const idCell = document.createElement("td");
    idCell.textContent = String(request.id);

    const requestCell = document.createElement("td");
    const requestTitle = document.createElement("div");
    requestTitle.className = "row-title";

    const title = document.createElement("strong");
    title.textContent = request.title;

    const category = document.createElement("span");
    category.textContent = formatCategory(request.category);

    requestTitle.append(title, category);
    requestCell.appendChild(requestTitle);

    const statusCell = document.createElement("td");
    statusCell.appendChild(createStatusPill(request.status));

    const createdCell = document.createElement("td");
    createdCell.textContent = formatDate(request.created_at);

    const updatedCell = document.createElement("td");
    updatedCell.textContent = formatDate(request.updated_at);

    const notifyCell = document.createElement("td");
    notifyCell.textContent = request.notify_by_email ? "Enabled" : "Portal only";

    const attachmentCell = document.createElement("td");
    attachmentCell.appendChild(createAttachmentButton(request.attachment_path));

    row.append(idCell, requestCell, statusCell, createdCell, updatedCell, notifyCell, attachmentCell);
    elements.requestsBody.appendChild(row);
  });
}

function renderRequests(requests) {
  state.requests = requests;
  renderStatusSummary(requests);
  renderRequestList(requests);
  renderRequestHistory(requests);
}

function renderNotes() {
  if (!elements.notesList) return;

  const notes = readNotes();
  elements.notesList.innerHTML = "";

  if (!notes.length) {
    elements.notesList.innerHTML = `
      <div class="empty-state">
        <strong>No notes yet</strong>
        <p>Saved notes will appear here for quick reference while you track your requests.</p>
      </div>
    `;
    return;
  }

  notes.forEach((note) => {
    const item = document.createElement("article");
    item.className = "note-item";

    const body = document.createElement("p");
    body.textContent = note.text;

    const meta = document.createElement("div");
    meta.className = "note-meta";

    const timestamp = document.createElement("span");
    timestamp.textContent = formatDate(note.created_at);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "text-button note-delete-btn";
    removeButton.dataset.noteId = note.id;
    removeButton.textContent = "Delete";

    meta.append(timestamp, removeButton);
    item.append(body, meta);
    elements.notesList.appendChild(item);
  });
}

async function loadProfile() {
  if (!state.currentUser) return;

  if (elements.email) {
    elements.email.textContent = state.currentUser.email || "Not set";
  }

  const fallbackUsername =
    state.currentUser.user_metadata?.username ||
    state.currentUser.user_metadata?.full_name ||
    "Not set";

  if (elements.username) {
    elements.username.textContent = fallbackUsername;
  }

  const profile = await getProfile(state.currentUser.id);

  if (elements.username) {
    elements.username.textContent = profile?.username || fallbackUsername;
  }

  if (elements.profileForm) {
    elements.profileForm.full_name.value = profile?.full_name || "";
    elements.profileForm.username.value = profile?.username || "";
    elements.profileForm.preferred_contact.value = profile?.preferred_contact || "email";
    elements.profileForm.notify_by_email.checked = profile?.notify_by_email !== false;
  }
}

async function loadRequests() {
  if (!state.currentUser) return;

  const { data, error } = await supabase
    .from("service_requests")
    .select("id, title, category, description, status, notify_by_email, attachment_path, created_at, updated_at")
    .eq("user_id", state.currentUser.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  renderRequests(data || []);
}

async function uploadAttachment(file) {
  if (!file || !state.currentUser) return null;

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error("Attachment must be 50 MB or smaller.");
  }

  const extension = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")) : "";
  const path = `${state.currentUser.id}/${crypto.randomUUID()}${extension}`;

  const { error } = await supabase.storage.from("service-files").upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });

  if (error) throw error;
  return path;
}

async function openAttachment(path, button) {
  if (!path) return;

  setFeedback(elements.historyFeedback, "");
  const idleLabel = button?.textContent || "Open file";

  if (button) {
    button.disabled = true;
    button.textContent = "Opening...";
  }

  try {
    const { data, error } = await supabase.storage.from("service-files").createSignedUrl(path, 60);
    if (error) throw error;
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  } catch (error) {
    setFeedback(elements.historyFeedback, error.message || "Unable to open attachment.", true);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = idleLabel;
    }
  }
}

async function handleTicketSubmit(event) {
  event.preventDefault();

  if (!elements.ticketForm || !state.currentUser) return;

  setFeedback(elements.ticketFeedback, "");

  const submitButton = elements.ticketForm.querySelector('button[type="submit"]');
  const formData = new FormData(elements.ticketForm);
  const title = String(formData.get("title") || "").trim();
  const category = String(formData.get("category") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const notifyByEmail = formData.get("notify_by_email") === "on";
  const file = elements.ticketAttachment?.files?.[0] || null;

  if (!title || !category || !description) {
    setFeedback(elements.ticketFeedback, "Title, category, and description are required.", true);
    return;
  }

  let attachmentPath = null;

  try {
    setButtonLoading(submitButton, true, "Submit request", "Submitting...");

    if (file) {
      attachmentPath = await uploadAttachment(file);
    }

    const { error } = await supabase.from("service_requests").insert({
      user_id: state.currentUser.id,
      title,
      category,
      description,
      status: "pending_approval",
      notify_by_email: notifyByEmail,
      attachment_path: attachmentPath,
    });

    if (error) {
      if (attachmentPath) {
        await supabase.storage.from("service-files").remove([attachmentPath]);
      }
      throw error;
    }

    elements.ticketForm.reset();
    setFeedback(elements.ticketFeedback, "Request submitted. Your history and status summary have been updated.");
    await loadRequests();
  } catch (error) {
    setFeedback(elements.ticketFeedback, error.message || "Unable to submit request.", true);
  } finally {
    setButtonLoading(submitButton, false, "Submit request");
  }
}

async function handleProfileSave(event) {
  event.preventDefault();

  if (!elements.profileForm || !state.currentUser) return;

  setFeedback(elements.profileFeedback, "");

  const submitButton = elements.profileForm.querySelector('button[type="submit"]');
  const formData = new FormData(elements.profileForm);
  const preferredContact = String(formData.get("preferred_contact") || "email").trim();
  const allowedContacts = new Set(["email", "email_portal", "portal"]);

  try {
    setButtonLoading(submitButton, true, "Save profile", "Saving...");

    await upsertProfile(state.currentUser.id, {
      full_name: String(formData.get("full_name") || "").trim() || null,
      username: String(formData.get("username") || "").trim() || null,
      preferred_contact: allowedContacts.has(preferredContact) ? preferredContact : "email",
      notify_by_email: formData.get("notify_by_email") === "on",
    });

    await loadProfile();
    setFeedback(elements.profileFeedback, "Profile updated.");
  } catch (error) {
    setFeedback(elements.profileFeedback, error.message || "Unable to save profile.", true);
  } finally {
    setButtonLoading(submitButton, false, "Save profile");
  }
}

function renderNewsletterState(subscription) {
  if (!elements.newsletterStatus) return;

  if (!subscription) {
    elements.newsletterStatus.textContent = "Status: Not subscribed";
    return;
  }

  elements.newsletterStatus.textContent = subscription.subscribed
    ? `Status: Subscribed (${formatDate(subscription.updated_at)})`
    : `Status: Unsubscribed (${formatDate(subscription.updated_at)})`;
}

async function refreshNewsletterState() {
  if (!state.currentUser) return;
  const subscription = await getNewsletterSubscription(state.currentUser.id);
  renderNewsletterState(subscription);
}

async function toggleNewsletter(subscribed) {
  setFeedback(elements.newsletterFeedback, "");

  if (elements.newsletterSubscribeButton) {
    elements.newsletterSubscribeButton.disabled = true;
  }

  if (elements.newsletterUnsubscribeButton) {
    elements.newsletterUnsubscribeButton.disabled = true;
  }

  try {
    const data = await setNewsletterSubscription(subscribed);
    renderNewsletterState(data);
    setFeedback(
      elements.newsletterFeedback,
      subscribed ? "Newsletter subscription enabled." : "Newsletter subscription disabled."
    );
  } catch (error) {
    setFeedback(elements.newsletterFeedback, error.message || "Unable to update newsletter setting.", true);
  } finally {
    if (elements.newsletterSubscribeButton) {
      elements.newsletterSubscribeButton.disabled = false;
    }

    if (elements.newsletterUnsubscribeButton) {
      elements.newsletterUnsubscribeButton.disabled = false;
    }
  }
}

function handleSaveNote() {
  if (!elements.notesInput) return;

  const value = elements.notesInput.value.trim();
  if (!value) {
    setFeedback(elements.notesFeedback, "Write a note before saving.", true);
    return;
  }

  const notes = readNotes();
  notes.unshift({
    id: crypto.randomUUID(),
    text: value,
    created_at: new Date().toISOString(),
  });

  writeNotes(notes);
  elements.notesInput.value = "";
  renderNotes();
  setFeedback(elements.notesFeedback, "Note saved on this device.");
}

function handleDeleteNote(noteId) {
  const notes = readNotes().filter((note) => note.id !== noteId);
  writeNotes(notes);
  renderNotes();
  setFeedback(elements.notesFeedback, "Note removed.");
}

function handleClearNotes() {
  writeNotes([]);
  renderNotes();
  setFeedback(elements.notesFeedback, "All saved notes cleared.");
}

function bindEvents() {
  elements.ticketForm?.addEventListener("submit", handleTicketSubmit);
  elements.profileForm?.addEventListener("submit", handleProfileSave);

  elements.newsletterSubscribeButton?.addEventListener("click", () => {
    toggleNewsletter(true);
  });

  elements.newsletterUnsubscribeButton?.addEventListener("click", () => {
    toggleNewsletter(false);
  });

  elements.notesSaveButton?.addEventListener("click", handleSaveNote);
  elements.notesClearButton?.addEventListener("click", handleClearNotes);

  elements.notesInput?.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      handleSaveNote();
    }
  });

  elements.notesList?.addEventListener("click", (event) => {
    const button = event.target.closest(".note-delete-btn");
    if (!button) return;
    handleDeleteNote(button.dataset.noteId);
  });

  document.addEventListener("click", (event) => {
    const button = event.target.closest(".request-file-btn");
    if (!button) return;
    openAttachment(button.dataset.attachmentPath, button);
  });

  elements.logoutButton?.addEventListener("click", async () => {
    await signOut();
    window.location.href = "index.html";
  });
}

async function init() {
  bindEvents();

  const session = await requireAuth("auth.html");
  if (!session) return;

  state.currentUser = session.user;
  renderNotes();

  const role = await getAppRole();
  if (elements.adminLink && role === "admin") {
    elements.adminLink.style.display = "inline-flex";
  }

  const results = await Promise.allSettled([loadProfile(), loadRequests(), refreshNewsletterState()]);

  if (results[0].status === "rejected") {
    setFeedback(elements.profileFeedback, results[0].reason?.message || "Unable to load profile.", true);
  }

  if (results[1].status === "rejected") {
    setFeedback(elements.historyFeedback, results[1].reason?.message || "Unable to load requests.", true);
  }

  if (results[2].status === "rejected") {
    setFeedback(
      elements.newsletterFeedback,
      results[2].reason?.message || "Unable to load newsletter status.",
      true
    );
  }
}

init().catch((error) => {
  setFeedback(elements.historyFeedback, error.message || "Unable to load dashboard.", true);
});