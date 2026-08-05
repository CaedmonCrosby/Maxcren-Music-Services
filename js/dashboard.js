import {
  clearDashboardNotes,
  createServiceRequest,
  createDashboardNote,
  deleteDashboardNote as deleteDashboardNoteRecord,
  getAppRole,
  getNewsletterSubscription,
  getProfile,
  getSubscriptionStatusSnapshot,
  listDashboardNotes,
  requireAuth,
  setNewsletterSubscription,
  signOut,
  supabase,
  upsertProfile,
} from "./supabase-client.js";
import { renderFeedbackMessage } from "./error-reporting.js";
import {
  getDescriptionFieldValue,
  parseDescriptionFields,
  parseRequestBenefitSnapshot,
  resolveAudioRequestCategoryLabel,
  resolveRequestWorkflowKey,
  stripRequestInternalFields,
  upsertDescriptionFields,
} from "./request-benefits.js";

const STATUS_ORDER = ["pending_payment", "pending_approval", "active", "rejected", "correction_in_progress", "resubmitted", "uncorrectable", "completed", "cancelled"];

const STATUS_META = {
  pending_payment:       { label: "Awaiting payment" },
  pending_approval:      { label: "Pending approval" },
  active:                { label: "Active" },
  rejected:              { label: "Action needed — filing rejected" },
  correction_in_progress: { label: "Correction in progress" },
  resubmitted:           { label: "Corrections received — under review" },
  uncorrectable:         { label: "Cannot refile — refund review" },
  completed:             { label: "Completed" },
  cancelled:             { label: "Cancelled" },
};

const CATEGORY_LABELS = {
  copyright: "Copyright registration",
  mixing: "Mixing / mastering",
  strategy: "Strategy consultation",
  technical: "Technical support",
  distribution: "Distribution support",
  other: "Other",
};

const STAGE_ICONS = {
  globe: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7.5"/><ellipse cx="10" cy="10" rx="3" ry="7.5"/><line x1="2.5" y1="10" x2="17.5" y2="10"/></svg>',
  search: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5.5"/><line x1="13" y1="13" x2="17" y2="17"/></svg>',
  file: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 2h7l4 4v11H5V2z"/><path d="M12 2v4h4"/></svg>',
  send: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3l16 7-16 7V3z"/><line x1="2" y1="10" x2="10" y2="10"/></svg>',
  check: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7.5"/><path d="M7 10l2 2 4-4"/></svg>',
  sliders: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="5" y1="4" x2="5" y2="16"/><line x1="10" y1="4" x2="10" y2="16"/><line x1="15" y1="4" x2="15" y2="16"/><circle cx="5" cy="7" r="1.5"/><circle cx="10" cy="13" r="1.5"/><circle cx="15" cy="9" r="1.5"/></svg>',
  volume: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8v4h3l4 4V4L6 8H3z"/><path d="M14 7a3 3 0 010 6"/></svg>',
  wrench: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 3.5a4 4 0 00-5.3 5.3L4 14l2 2 5.2-5.2a4 4 0 005.3-5.3l-2.5 2.5-2-2 2.5-2.5z"/></svg>',
  rocket: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 18v-6m0-8c3 0 6 3 6 8h-6m0-8c-3 0-6 3-6 8h6"/><circle cx="10" cy="8" r="1.5"/></svg>',
  gear: '<svg class="stage-node-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="3"/><path d="M10 2v2m0 12v2M2 10h2m12 0h2M4.2 4.2l1.4 1.4m8.8 8.8l1.4 1.4M15.8 4.2l-1.4 1.4M5.6 14.4l-1.4 1.4"/></svg>',
};

const CHECKPOINT_STAGES = {
  copyright: [
    { label: "Received", icon: "globe" },
    { label: "Under Review", icon: "search" },
    { label: "Filing Prepared", icon: "file" },
    { label: "Submitted to USCO", icon: "send" },
    { label: "Certificate Issued", icon: "check" },
  ],
  mastering: [
    { label: "Received", icon: "globe" },
    { label: "Mastering", icon: "volume" },
    { label: "Quality Check", icon: "gear" },
    { label: "Finished", icon: "check" },
  ],
  mixing: [
    { label: "Received", icon: "globe" },
    { label: "Mixing", icon: "sliders" },
    { label: "Mastering", icon: "volume" },
    { label: "Quality Check", icon: "gear" },
    { label: "Finished", icon: "check" },
  ],
  project_bundle: [
    { label: "Received", icon: "globe" },
    { label: "Project Review", icon: "search" },
    { label: "Production", icon: "sliders" },
    { label: "Mastering", icon: "volume" },
    { label: "Delivery", icon: "check" },
  ],
  strategy: [
    { label: "Requested", icon: "globe" },
    { label: "Scheduled", icon: "file" },
    { label: "Consultation Delivered", icon: "check" },
  ],
  technical: [
    { label: "Received", icon: "globe" },
    { label: "Investigating", icon: "search" },
    { label: "In Progress", icon: "wrench" },
    { label: "Resolved", icon: "check" },
  ],
  distribution: [
    { label: "Reviewing", icon: "search" },
    { label: "Preparing Release", icon: "file" },
    { label: "Sent to Stores", icon: "rocket" },
    { label: "Live", icon: "check" },
  ],
  other: [
    { label: "Received", icon: "globe" },
    { label: "In Progress", icon: "gear" },
    { label: "Completed", icon: "check" },
  ],
};

const MAX_ATTACHMENT_SIZE_BYTES = 50 * 1024 * 1024;
const COPYRIGHT_RECORD_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp";
const COPYRIGHT_RECORD_EXTENSIONS = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp"]);
const ACCOUNT_THEME_STORAGE_KEY = "maxcren-account-theme-v1";
const ACCOUNT_THEME_PRESETS = {
  midnight: { accent: "#58d0ff", glow: "#50f4d2", panel: "#162236" },
  graphite: { accent: "#ffb56b", glow: "#7b82ff", panel: "#241f29" },
  aurora: { accent: "#4decc6", glow: "#726fff", panel: "#102d39" },
  light: { accent: "#1a5cff", glow: "#8ac7ff", panel: "#f6f9ff" },
  custom: { accent: "#58d0ff", glow: "#50f4d2", panel: "#162236" },
};

const elements = {
  adminLink: document.getElementById("admin-link"),
  accountSummaryAlerts: document.getElementById("account-summary-alerts"),
  accountSummaryContact: document.getElementById("account-summary-contact"),
  accountSummaryName: document.getElementById("account-summary-name"),
  accountSummaryNewsletter: document.getElementById("account-summary-newsletter"),
  dashboardFeedbackFeedback: document.getElementById("dashboard-feedback-feedback"),
  serviceTrackerList: document.getElementById("service-tracker-list"),
  dashboardFeedbackForm: document.getElementById("dashboard-feedback-popdown"),
  dashboardFeedbackMessage: document.getElementById("dashboard-feedback-message"),
  dashboardFeedbackShortcut: document.getElementById("dashboard-feedback-shortcut"),
  dashboardFeedbackSubmit: document.getElementById("dashboard-feedback-submit"),
  dashboardFeedbackToggle: document.getElementById("dashboard-feedback-toggle"),
  email: document.getElementById("dashboard-email"),
  heroLastUpdate: document.getElementById("hero-last-update"),
  heroTotalRequests: document.getElementById("hero-total-requests"),
  historyFeedback: document.getElementById("history-feedback"),
  historyCardBody: document.querySelector("#request-history .card-body"),
  historyToggleBtn: document.getElementById("history-toggle-btn"),
  flashBanner: document.getElementById("dashboard-flash-banner"),
  flashBannerCopy: document.getElementById("dashboard-flash-banner-copy"),
  flashBannerDismiss: document.getElementById("dashboard-flash-banner-dismiss"),
  copyrightActionNeeded: document.getElementById("copyright-action-needed"),
  copyrightActionNeededList: document.getElementById("copyright-action-needed-list"),
  copyrightActionNeededIntro: document.getElementById("copyright-action-needed-intro"),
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
  notesSyncStatus: document.getElementById("notes-sync-status"),
  profileFeedback: document.getElementById("profile-feedback"),
  profileForm: document.getElementById("profile-form"),
  requestPresetButtons: Array.from(document.querySelectorAll(".request-preset-btn")),
  requestList: document.getElementById("request-list"),
  requestsBody: document.getElementById("requests-body"),
  overallProgressFill: document.getElementById("overall-progress-fill"),
  overallProgressPercent: document.getElementById("overall-progress-percent"),
  overallProgressCopy: document.getElementById("overall-progress-copy"),
  sidebarLinks: Array.from(document.querySelectorAll(".sidebar-link")),
  statusCounts: null,
  strategyCategoryOption: document.getElementById("strategy-category-option"),
  strategyLaunchCard: document.getElementById("strategy-launch-card"),
  ticketAttachment: document.getElementById("ticket-attachment"),
  ticketCategory: document.getElementById("ticket-category"),
  ticketDescription: document.getElementById("ticket-description"),
  ticketFeedback: document.getElementById("ticket-feedback"),
  ticketForm: document.getElementById("ticket-form"),
  ticketNotifyByEmail: document.getElementById("ticket-notify-by-email"),
  ticketTitle: document.getElementById("ticket-title"),
  username: document.getElementById("dashboard-username"),
};

const state = {
  currentUser: null,
  requests: [],
  notes: [],
  notesStorageMode: "cloud",
  newsletterToggleInFlight: false,
  lastNewsletterToggleAt: 0,
  subscriptionSnapshot: null,
  requestNotifyByEmailDefault: true,
  deliveryReviewsByRequestId: {},
};

function isApplePlatform() {
  const platform = navigator.userAgentData?.platform || navigator.platform || "";
  const userAgent = navigator.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(`${platform} ${userAgent}`);
}

function getSubmitShortcutCopy() {
  return isApplePlatform() ? "Press ⌘ + Return to send" : "Press Ctrl + Enter to send";
}

function setFeedback(element, message, isError = false) {
  if (!element) return;

  renderFeedbackMessage(element, message, {
    isError,
    source: "Dashboard",
  });
  element.style.display = message ? "block" : "none";
  element.classList.toggle("error", Boolean(message && isError));
}

function setButtonLoading(button, loading, idleLabel, loadingLabel = "Working...") {
  if (!button) return;

  if (!button.dataset.idleLabel) {
    button.dataset.idleLabel = idleLabel || button.textContent || "";
  }

  button.disabled = Boolean(loading);
  button.textContent = loading ? loadingLabel : button.dataset.idleLabel;
}

function setDashboardFeedback(message, isError = false) {
  const element = elements.dashboardFeedbackFeedback;
  if (!element) return;
  renderFeedbackMessage(element, message, {
    isError,
    source: "Dashboard feedback",
  });
  element.style.display = message ? "block" : "none";
  element.classList.toggle("error", Boolean(message && isError));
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

function applyAccountTheme(themePreference) {
  const normalizedTheme = normalizeAppearanceTheme(themePreference);
  if (!normalizedTheme) {
    return;
  }

  const root = document.documentElement;
  root.dataset.theme = normalizedTheme.theme;

  if (normalizedTheme.theme !== "custom") {
    clearCustomThemeProperties();
    writeStoredAppearanceTheme(normalizedTheme);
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
  writeStoredAppearanceTheme(normalizedTheme);
}

function syncShortcutHints() {
  if (elements.dashboardFeedbackShortcut) {
    elements.dashboardFeedbackShortcut.textContent = getSubmitShortcutCopy();
  }
}

function showLogoutMessage() {
  const message = document.createElement("div");
  message.textContent = "Logged out successfully";
  message.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background: #00ff9d;
    color: #0f0f0f;
    padding: 12px 20px;
    border-radius: 8px;
    font-weight: 600;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    opacity: 0;
    transform: translateY(-10px);
    transition: opacity 0.3s ease, transform 0.3s ease;
  `;
  document.body.appendChild(message);
  // Trigger animation
  setTimeout(() => {
    message.style.opacity = "1";
    message.style.transform = "translateY(0)";
  }, 10);
  setTimeout(() => {
    message.style.opacity = "0";
    message.style.transform = "translateY(-10px)";
    setTimeout(() => message.remove(), 300);
  }, 2000);
}

function formatDate(value, options) {
  if (!value) return "-";
  return new Date(value).toLocaleString(undefined, options);
}

function formatCategory(value) {
  if (!value) return "Uncategorized";
  return CATEGORY_LABELS[value] || value.replace(/_/g, " ");
}

function getDisplayCategory(request) {
  return resolveAudioRequestCategoryLabel(request) || formatCategory(request?.category);
}

function isStrategyConsultationAvailable(snapshot = state.subscriptionSnapshot) {
  const benefits = snapshot?.benefits || {};
  return Boolean(snapshot?.active && (benefits.monthly_strategy_consultation || benefits.monthlyStrategyConsultation));
}

function applySubscriptionAccess(snapshot = state.subscriptionSnapshot) {
  const canRequestStrategy = isStrategyConsultationAvailable(snapshot);

  if (elements.strategyLaunchCard) {
    elements.strategyLaunchCard.hidden = !canRequestStrategy;
  }

  if (elements.strategyCategoryOption) {
    elements.strategyCategoryOption.hidden = !canRequestStrategy;
    elements.strategyCategoryOption.disabled = !canRequestStrategy;
  }

  if (!canRequestStrategy && elements.ticketCategory?.value === "strategy") {
    elements.ticketCategory.value = "";
  }
}

async function loadSubscriptionSnapshot() {
  const snapshot = await getSubscriptionStatusSnapshot().catch(() => null);
  state.subscriptionSnapshot = snapshot;
  applySubscriptionAccess(snapshot);
  return snapshot;
}

function consumeDashboardRequestPreset() {
  const params = new URLSearchParams(window.location.search);
  const requestedPreset = String(params.get("request") || "").trim().toLowerCase();

  if (!requestedPreset) {
    return "";
  }

  params.delete("request");
  const nextUrl = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash || ""}`;
  window.history.replaceState({}, "", nextUrl);
  return requestedPreset;
}

function maybeApplyPresetFromUrl() {
  const requestedPreset = consumeDashboardRequestPreset();
  if (!requestedPreset) {
    return;
  }

  if (requestedPreset === "strategy" && !isStrategyConsultationAvailable()) {
    setFeedback(
      elements.ticketFeedback,
      "Monthly strategy consultations are available once your Pro subscription is active.",
      true,
    );
    return;
  }

  const presetButton = elements.requestPresetButtons.find(
    (button) => String(button.dataset.requestCategory || "").trim().toLowerCase() === requestedPreset,
  );

  if (presetButton) {
    applyRequestPreset(presetButton);
  }
}

function getDisplayRequestDescription(request) {
  const cleanedDescription = stripRequestInternalFields(request.description).trim();
  // Prefer explicit Notes field when present
  const fields = parseDescriptionFields(request.description);
  const notes = String(fields.Notes || "").trim();
  if (notes && notes.toLowerCase() !== "none") {
    return notes;
  }
  // Strip remaining Label: value lines for freeform notes only
  const freeform = cleanedDescription
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^[^:]{2,80}:\s*/.test(l))
    .join(" ")
    .trim();
  return freeform || cleanedDescription || "";
}

function formatCents(cents, currency = "usd") {
  const amount = Number(cents);
  if (!Number.isFinite(amount)) return "";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: String(currency || "usd").toUpperCase(),
    }).format(amount / 100);
  } catch {
    return `$${(amount / 100).toFixed(2)}`;
  }
}

function buildRequestDetailGrid(request) {
  const fields = parseDescriptionFields(request.description);
  const rows = [];

  const plan = fields["Selected plan"] || resolveAudioRequestCategoryLabel(request);
  if (plan) rows.push({ label: "Plan", value: plan });

  const artist = fields["Artist name"];
  if (artist && artist.toLowerCase() !== "not provided") {
    rows.push({ label: "Artist", value: artist });
  }

  const amountCents = fields["Draft payment amount cents"] || fields["Stripe payment amount"];
  const currency = fields["Draft payment currency"] || fields["Stripe payment currency"] || "usd";
  if (amountCents) {
    const pretty = formatCents(amountCents, currency);
    if (pretty) rows.push({ label: "Amount", value: pretty });
  }

  if (fields["Stripe payment status"]) {
    rows.push({ label: "Payment", value: fields["Stripe payment status"] });
  } else if (request.status === "pending_payment") {
    rows.push({ label: "Payment", value: "Awaiting checkout" });
  }

  if (fields["Payment finalized at"]) {
    rows.push({ label: "Paid", value: formatDate(fields["Payment finalized at"]) });
  }

  if (fields["Source form"]) {
    rows.push({ label: "Source", value: fields["Source form"] });
  }

  if (!rows.length) return null;

  const grid = document.createElement("div");
  grid.className = "request-detail-grid";
  rows.forEach((row) => {
    const cell = document.createElement("div");
    cell.className = "request-detail-cell";
    const lab = document.createElement("span");
    lab.className = "request-detail-label";
    lab.textContent = row.label;
    const val = document.createElement("span");
    val.className = "request-detail-value";
    val.textContent = row.value;
    cell.append(lab, val);
    grid.appendChild(cell);
  });
  return grid;
}

function categoryIconLetter(request) {
  const label = getDisplayCategory(request) || "R";
  return String(label).trim().charAt(0).toUpperCase() || "R";
}

function buildRequestBenefitPills(request) {
  const benefitSnapshot = parseRequestBenefitSnapshot(request.description);
  const pills = [];

  if (benefitSnapshot.subscriptionPlan) {
    pills.push(benefitSnapshot.subscriptionPlan);
  }

  if (benefitSnapshot.discountPercent > 0) {
    pills.push(`${benefitSnapshot.discountPercent}% off`);
  }

  if (benefitSnapshot.priorityQueue) {
    pills.push("Priority queue");
  }

  if (benefitSnapshot.dedicatedTrackManager) {
    pills.push(
      benefitSnapshot.assignedTrackManager
        ? `Track manager: ${benefitSnapshot.assignedTrackManager}`
        : "Track manager pending"
    );
  }

  if (benefitSnapshot.monthlyStrategyConsultation && request.category === "strategy") {
    pills.push("Strategy consultation");
  }

  if (benefitSnapshot.guaranteedTurnaround) {
    pills.push(benefitSnapshot.guaranteedTurnaround);
  }

  if (!pills.length) {
    return null;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "request-benefits";

  pills.forEach((label) => {
    const chip = document.createElement("span");
    chip.className = "benefit-chip";
    chip.textContent = label;
    wrapper.appendChild(chip);
  });

  return wrapper;
}

function getStatusLabel(status) {
  return STATUS_META[status]?.label
    || String(status || "").split("_").filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ")
    || "Unknown";
}

function getLocalNotesStorageKey() {
  return state.currentUser ? `dashboard_notes_${state.currentUser.id}` : null;
}

function normalizeNotes(notes) {
  return (Array.isArray(notes) ? notes : [])
    .map((note) => ({
      id: String(note?.id ?? ""),
      text: String(note?.text ?? note?.body ?? "").trim(),
      created_at: note?.created_at || new Date().toISOString(),
    }))
    .filter((note) => note.id && note.text);
}

function getNoteSignature(note) {
  return `${note.text}::${note.created_at}`;
}

function readLocalNotes() {
  const key = getLocalNotesStorageKey();
  if (!key) return [];

  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return normalizeNotes(parsed);
  } catch {
    return [];
  }
}

function writeLocalNotes(notes) {
  const key = getLocalNotesStorageKey();
  if (!key) return;
  localStorage.setItem(key, JSON.stringify(normalizeNotes(notes)));
}

function updateNotesSyncStatus() {
  if (!elements.notesSyncStatus) return;

  elements.notesSyncStatus.textContent =
    state.notesStorageMode === "cloud"
      ? "Synced to your portal account and available on any signed-in device."
      : "Using browser-only fallback notes until the online notes table is available.";
}

function setNotesState(notes, storageMode = state.notesStorageMode) {
  state.notes = normalizeNotes(notes);
  state.notesStorageMode = storageMode;
  updateNotesSyncStatus();
}

function saveNoteLocally(text) {
  const nextNotes = normalizeNotes([
    {
      id: crypto.randomUUID(),
      text,
      created_at: new Date().toISOString(),
    },
    ...state.notes,
  ]);

  writeLocalNotes(nextNotes);
  setNotesState(nextNotes, "local");
}

function deleteNoteLocally(noteId) {
  const nextNotes = state.notes.filter((note) => note.id !== noteId);
  writeLocalNotes(nextNotes);
  setNotesState(nextNotes, "local");
}

function clearNotesLocally() {
  writeLocalNotes([]);
  setNotesState([], "local");
}

function getAttachmentPaths(requestOrValue) {
  const source = requestOrValue && typeof requestOrValue === "object"
    ? requestOrValue.attachment_paths ?? requestOrValue.attachment_path ?? null
    : requestOrValue;

  if (Array.isArray(source)) {
    return source.filter(Boolean);
  }

  if (typeof source === "string" && source.trim()) {
    return [source.trim()];
  }

  return [];
}

function getFileExtension(fileName) {
  const normalizedName = String(fileName || "").trim().toLowerCase();
  const extensionIndex = normalizedName.lastIndexOf(".");
  return extensionIndex >= 0 ? normalizedName.slice(extensionIndex) : "";
}

function sanitizeStorageFileName(fileName) {
  const extension = getFileExtension(fileName);
  const baseName = String(fileName || "record")
    .trim()
    .slice(0, extension ? -extension.length : undefined)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${baseName || "record"}${extension}`;
}

function isCopyrightRequest(request) {
  return String(request?.category || "").trim().toLowerCase() === "copyright";
}

function canUploadCopyrightRecord(request) {
  return Boolean(request?.id) && isCopyrightRequest(request) && request.status !== "cancelled";
}

function getRejectionDeadlineInfo(request) {
  if (!request?.rejection_date) return null;
  const start = new Date(request.rejection_date);
  if (Number.isNaN(start.getTime())) return null;
  const deadline = new Date(start);
  deadline.setDate(deadline.getDate() + 90);
  const msLeft = deadline.getTime() - Date.now();
  const daysLeft = Math.ceil(msLeft / (1000 * 86400));
  return {
    deadline,
    daysLeft,
    expired: daysLeft <= 0,
    label: deadline.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }),
  };
}

/**
 * Plain-language panel: why the Copyright Office rejected the filing and exactly how to fix it.
 */
function buildCopyrightRejectionPanel(request) {
  if (!request || !isCopyrightRequest(request)) return null;
  if (request.status !== "rejected" && request.status !== "uncorrectable") return null;

  const isUncorrectable = request.status === "uncorrectable";
  const reason = String(request.rejection_reason || "").trim();
  const deadline = getRejectionDeadlineInfo(request);

  const panel = document.createElement("div");
  panel.className = "copyright-correction-panel";
  panel.id = `copyright-correction-${request.id}`;
  panel.dataset.requestId = String(request.id);
  panel.style.cssText = [
    "margin-top:0.85rem",
    "padding:1.05rem 1.1rem",
    "border-radius:14px",
    "background:rgba(127,29,29,0.2)",
    "border:1px solid rgba(239,68,68,0.35)",
    "display:flex",
    "flex-direction:column",
    "gap:0.75rem",
  ].join(";");

  const title = document.createElement("strong");
  title.style.cssText = "font-size:0.98rem;color:#fecaca;";
  title.textContent = isUncorrectable
    ? "This filing cannot be corrected as-is"
    : "Action needed: Copyright Office rejected this filing";

  const lead = document.createElement("p");
  lead.style.cssText = "margin:0;font-size:0.88rem;line-height:1.5;color:#fecaca;";
  lead.textContent = isUncorrectable
    ? "After review, we cannot resubmit under the original package. A refund review is in progress. You do not need to refile materials yourself."
    : "The U.S. Copyright Office did not accept this application. That is often fixable. Follow the steps below so we can correct and refile it.";

  panel.append(title, lead);

  if (reason) {
    const reasonBox = document.createElement("div");
    reasonBox.style.cssText = "padding:0.75rem 0.85rem;border-radius:10px;background:rgba(0,0,0,0.28);border:1px solid rgba(248,113,113,0.25);";
    reasonBox.innerHTML = `<div style="font-size:0.75rem;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#fca5a5;margin-bottom:0.35rem;">Why it was rejected</div>`;
    const reasonText = document.createElement("p");
    reasonText.style.cssText = "margin:0;font-size:0.9rem;line-height:1.5;color:#fff;font-style:italic;";
    reasonText.textContent = reason;
    reasonBox.appendChild(reasonText);
    panel.appendChild(reasonBox);
  }

  if (!isUncorrectable && deadline) {
    const windowEl = document.createElement("p");
    windowEl.style.cssText = `margin:0;font-size:0.84rem;line-height:1.45;color:${deadline.expired ? "#fca5a5" : "#fde68a"};`;
    windowEl.textContent = deadline.expired
      ? `The usual ~90-day Copyright Office correction window may have closed (deadline was ${deadline.label}). Contact us anyway — we will check options.`
      : `Aim to send corrections soon. Approximate refile window ends around ${deadline.label} (~${deadline.daysLeft} day${deadline.daysLeft === 1 ? "" : "s"} left).`;
    panel.appendChild(windowEl);
  }

  if (!isUncorrectable) {
    const steps = document.createElement("ol");
    steps.style.cssText = "margin:0;padding-left:1.2rem;font-size:0.86rem;line-height:1.55;color:#e2e8f0;";
    steps.innerHTML = `
      <li><strong>Read the reason above</strong> — that is what the Copyright Office flagged.</li>
      <li><strong>Gather fixes</strong> — corrected deposit copy, ownership names, titles, or whatever the reason asks for.</li>
      <li><strong>Upload files and write a short note</strong> below so we know what changed.</li>
      <li><strong>Submit</strong> — we review, refile when ready, and update this request. No new full purchase for a standard correction.</li>
    `;
    panel.appendChild(steps);

    const fileLabel = document.createElement("label");
    fileLabel.style.cssText = "display:grid;gap:0.35rem;font-size:0.78rem;font-weight:700;color:#fca5a5;text-transform:uppercase;letter-spacing:0.03em;";
    fileLabel.innerHTML = `Upload corrected file (optional if you only need to explain a text fix)
      <input type="file" class="copyright-correction-file" accept=".pdf,.png,.jpg,.jpeg,.webp,.wav,.mp3,.aiff,.aif,.flac,.zip,.doc,.docx,.txt,application/pdf,image/*,audio/*" style="font-size:0.84rem;font-weight:500;text-transform:none;letter-spacing:normal;color:var(--text);" />`;
    const fileInput = fileLabel.querySelector("input");
    fileInput.dataset.requestId = String(request.id);
    panel.appendChild(fileLabel);

    const noteLabel = document.createElement("label");
    noteLabel.style.cssText = "display:grid;gap:0.35rem;font-size:0.78rem;font-weight:700;color:#fca5a5;text-transform:uppercase;letter-spacing:0.03em;";
    noteLabel.innerHTML = `What did you fix? (required)
      <textarea class="copyright-correction-notes" rows="3" maxlength="2500" placeholder="Example: Re-exported deposit as 24-bit WAV, corrected co-writer legal name to match ID, updated title to match the audio…" style="width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:rgba(0,0,0,0.28);color:var(--text);padding:0.65rem 0.75rem;font:inherit;font-size:0.88rem;font-weight:500;resize:vertical;text-transform:none;letter-spacing:normal;"></textarea>`;
    const notesEl = noteLabel.querySelector("textarea");
    panel.appendChild(noteLabel);

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.55rem;align-items:center;";

    const submitBtn = document.createElement("button");
    submitBtn.type = "button";
    submitBtn.className = "copyright-correction-submit";
    submitBtn.textContent = "Submit corrections";
    submitBtn.style.cssText = "min-height:42px;padding:0.55rem 1.15rem;border-radius:999px;border:none;background:linear-gradient(90deg,#f87171,#ef4444);color:#fff;font-weight:750;font-size:0.9rem;cursor:pointer;";
    submitBtn.addEventListener("click", () => handleCopyrightCorrectionSubmit(request, { fileInput, notesEl, submitBtn, panel }));

    const emailLink = document.createElement("a");
    emailLink.className = "button ghost";
    emailLink.href = `mailto:support@maxcren.com?subject=${encodeURIComponent(`Copyright rejection — request #${request.id}`)}&body=${encodeURIComponent(`Request #${request.id}\nTitle: ${request.title || ""}\n\nRejection reason:\n${reason || "(see dashboard)"}\n\nWhat I can provide:\n`)}`;
    emailLink.textContent = "Email support instead";
    emailLink.style.cssText = "display:inline-flex;align-items:center;min-height:40px;padding:0.45rem 0.95rem;border-radius:999px;font-weight:650;font-size:0.86rem;text-decoration:none;";

    actions.append(submitBtn, emailLink);
    panel.appendChild(actions);

    const status = document.createElement("p");
    status.className = "copyright-correction-status";
    status.setAttribute("role", "status");
    status.style.cssText = "margin:0;font-size:0.82rem;line-height:1.45;color:#94a3b8;min-height:1.2em;";
    panel.appendChild(status);
  } else {
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.55rem;";
    const emailLink = document.createElement("a");
    emailLink.className = "button ghost";
    emailLink.href = `mailto:support@maxcren.com?subject=${encodeURIComponent(`Copyright uncorrectable — request #${request.id}`)}`;
    emailLink.textContent = "Email support about refund";
    emailLink.style.cssText = "display:inline-flex;align-items:center;min-height:40px;padding:0.45rem 0.95rem;border-radius:999px;font-weight:650;font-size:0.86rem;text-decoration:none;border:1px solid rgba(248,113,113,0.4);color:#fecaca;";
    actions.appendChild(emailLink);
    panel.appendChild(actions);
  }

  return panel;
}

async function handleCopyrightCorrectionSubmit(request, { fileInput, notesEl, submitBtn, panel }) {
  if (!state.currentUser || !request?.id) return;
  const notes = String(notesEl?.value || "").trim();
  const file = fileInput?.files?.[0] || null;
  const statusEl = panel?.querySelector(".copyright-correction-status");

  if (!notes) {
    if (statusEl) {
      statusEl.style.color = "#fca5a5";
      statusEl.textContent = "Please describe what you fixed (even a short note helps us refile correctly).";
    }
    notesEl?.focus();
    return;
  }

  const idleLabel = submitBtn?.textContent || "Submit corrections";
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending…";
  }
  if (statusEl) {
    statusEl.style.color = "#94a3b8";
    statusEl.textContent = "Saving your corrections…";
  }

  try {
    // Fresh session so older tabs / expired JWT don't fail silently
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      throw new Error("Your sign-in expired. Refresh the page, sign in again, then submit.");
    }

    let nextAttachmentPaths = getAttachmentPaths(request);
    if (file) {
      validateCopyrightCorrectionFile(file);
      const attachmentPath = await uploadAttachment(file, {
        subdirectory: `copyright-corrections/${request.id}`,
        preserveFileName: true,
      });
      nextAttachmentPaths = [...nextAttachmentPaths, attachmentPath];
    }

    const stamp = new Date().toISOString();
    const nextDescription = upsertDescriptionFields(request.description || "", {
      "Latest correction notes": notes,
      "Latest correction submitted at": stamp,
      "Correction submission count": String(
        Number(getDescriptionFieldValue(request.description, "Correction submission count") || 0) + 1,
      ),
    });

    const { data, error } = await supabase
      .from("service_requests")
      .update({
        description: nextDescription,
        attachment_paths: nextAttachmentPaths,
        status: "resubmitted",
      })
      .eq("id", request.id)
      .eq("user_id", state.currentUser.id)
      .select("id, description, attachment_paths, status, updated_at")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error(
        "Save did not go through (no row updated). Refresh, confirm you are signed in as the account that owns this request, and try again.",
      );
    }

    // Keep local state in sync
    const idx = state.requests.findIndex((r) => Number(r.id) === Number(request.id));
    if (idx >= 0) {
      state.requests[idx] = {
        ...state.requests[idx],
        ...data,
        description: data.description || nextDescription,
        attachment_paths: data.attachment_paths || nextAttachmentPaths,
        status: data.status || "resubmitted",
        rejection_reason: state.requests[idx].rejection_reason,
        rejection_date: state.requests[idx].rejection_date,
      };
    }

    renderRequests(state.requests);

    const successMsg = "Corrections submitted. Status is now “Corrections received — under review.” We’ll refile and update you.";
    // Top flash banner (visible) — not buried under Active Work history feedback
    if (typeof showDashboardFlash === "function") {
      showDashboardFlash(successMsg, { isWarning: false });
    } else if (elements.flashBanner && elements.flashBannerCopy) {
      elements.flashBannerCopy.textContent = successMsg;
      elements.flashBanner.hidden = false;
      elements.flashBanner.classList.add("is-visible");
      elements.flashBanner.style.background = "linear-gradient(90deg, rgba(16,185,129,0.2), rgba(0,255,157,0.08))";
      elements.flashBanner.style.borderBottomColor = "rgba(52,211,153,0.45)";
      elements.flashBanner.style.color = "#a7f3d0";
    }
    setFeedback(elements.historyFeedback, successMsg, false);

    // Keep a short success strip where the form was
    const host = elements.copyrightActionNeededList;
    if (host) {
      const done = document.createElement("div");
      done.style.cssText = "padding:1rem;border-radius:12px;background:rgba(16,185,129,0.12);border:1px solid rgba(52,211,153,0.35);color:#a7f3d0;font-size:0.9rem;line-height:1.5;";
      done.innerHTML = `<strong style="color:#6ee7b7;">Submitted for request #${request.id}.</strong> We have your note${file ? " and file" : ""}. Status is under review — check back here or watch for email.`;
      host.prepend(done);
    }
  } catch (error) {
    const msg = error?.message || "Unable to submit corrections. Try again or email support@maxcren.com.";
    if (statusEl) {
      statusEl.style.color = "#fca5a5";
      statusEl.textContent = msg;
    }
    if (elements.flashBanner && elements.flashBannerCopy) {
      elements.flashBannerCopy.textContent = msg;
      elements.flashBanner.hidden = false;
      elements.flashBanner.classList.add("is-visible");
      elements.flashBanner.style.background = "linear-gradient(90deg, rgba(249,191,75,0.16), rgba(255,45,85,0.08))";
      elements.flashBanner.style.borderBottomColor = "rgba(249,191,75,0.4)";
      elements.flashBanner.style.color = "#ffe29e";
    }
    setFeedback(elements.historyFeedback, msg, true);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = idleLabel;
    }
  }
}

const COPYRIGHT_CORRECTION_EXTENSIONS = new Set([
  ...COPYRIGHT_RECORD_EXTENSIONS,
  ".wav", ".mp3", ".aiff", ".aif", ".flac", ".zip", ".doc", ".docx", ".txt",
]);

function validateCopyrightRecordFile(file) {
  if (!file) {
    throw new Error("Choose a filing receipt or confirmation file before uploading.");
  }

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error("Filing record must be 50 MB or smaller.");
  }

  const extension = getFileExtension(file.name);
  if (!COPYRIGHT_RECORD_EXTENSIONS.has(extension)) {
    throw new Error("Upload a PDF, PNG, JPG, JPEG, or WEBP file for the filing record.");
  }
}

function validateCopyrightCorrectionFile(file) {
  if (!file) {
    throw new Error("Choose a file to upload, or leave the file field empty and only send a note.");
  }
  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error("Each file must be 50 MB or smaller.");
  }
  const extension = getFileExtension(file.name);
  if (!COPYRIGHT_CORRECTION_EXTENSIONS.has(extension)) {
    throw new Error("Use PDF, image, audio (WAV/MP3/AIFF/FLAC), ZIP, or Word/text for corrections.");
  }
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

function createAttachmentControls(requestOrValue) {
  const paths = getAttachmentPaths(requestOrValue);

  if (!paths.length) {
    return createAttachmentButton("");
  }

  if (paths.length === 1) {
    return createAttachmentButton(paths[0]);
  }

  const wrapper = document.createElement("div");
  wrapper.className = "attachment-button-group";

  paths.forEach((path, index) => {
    const button = createAttachmentButton(path);
    button.textContent = `File ${index + 1}`;
    wrapper.appendChild(button);
  });

  return wrapper;
}

function isPendingPaymentRequest(request) {
  return request && request.status === "pending_payment" && request.id;
}

/** True when a pending_payment draft is still within its hold window (or has no expiry set). */
function isPaymentHoldActive(request) {
  if (!isPendingPaymentRequest(request)) return false;
  if (!request.payment_expires_at) return true;
  const expiresMs = new Date(request.payment_expires_at).getTime();
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs > Date.now();
}

function createResumePaymentLink(request) {
  if (!isPaymentHoldActive(request)) {
    return null;
  }

  const link = document.createElement("a");
  link.className = "text-button request-payment-link";
  link.href = `/payment?request_id=${encodeURIComponent(request.id)}`;
  link.textContent = "Resume payment";
  try {
    sessionStorage.setItem("maxcren_pending_payment_request_id", String(request.id));
  } catch {
    /* ignore */
  }
  return link;
}

function createCopyrightRecordUploadControls(request) {
  if (!canUploadCopyrightRecord(request)) {
    return null;
  }

  const wrapper = document.createElement("span");
  wrapper.className = "request-attachment-stack";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "text-button request-record-upload-btn";
  button.dataset.requestId = String(request.id);
  button.textContent = "Add receipt / confirmation";

  const input = document.createElement("input");
  input.type = "file";
  input.className = "request-record-input";
  input.dataset.requestId = String(request.id);
  input.accept = COPYRIGHT_RECORD_ACCEPT;
  input.hidden = true;

  wrapper.append(button, input);
  return wrapper;
}

function getDeliverablePaths(request) {
  return Array.isArray(request?.deliverable_paths)
    ? request.deliverable_paths.filter(Boolean)
    : [];
}

/**
 * Large, hard-to-miss download panel for finished masters.
 * Shown when files exist, or when status is completed (with a clear “not ready yet” note).
 */
function buildFinishedMasterPanel(request, { compact = false } = {}) {
  const paths = getDeliverablePaths(request);
  const isCompleted = request?.status === "completed";
  if (!paths.length && !isCompleted) return null;

  const panel = document.createElement("div");
  panel.className = "finished-master-panel";
  panel.id = `finished-master-${request.id}`;
  panel.dataset.requestId = String(request.id);
  panel.style.cssText = compact
    ? "margin-top:0.75rem;padding:0.85rem 0.95rem;border-radius:12px;background:rgba(0,255,157,0.08);border:1px solid rgba(0,255,157,0.28);"
    : "margin-top:0.85rem;padding:1rem 1.05rem;border-radius:14px;background:linear-gradient(145deg,rgba(0,255,157,0.12),rgba(0,180,120,0.06));border:1px solid rgba(0,255,157,0.35);box-shadow:0 8px 28px rgba(0,0,0,0.2);";

  const heading = document.createElement("strong");
  heading.style.cssText = "display:block;font-size:0.95rem;color:#6ee7b7;margin:0 0 0.35rem;";
  heading.textContent = paths.length
    ? (paths.length === 1 ? "Your finished master is ready" : "Your finished masters are ready")
    : "Marked complete — files not listed yet";

  const hint = document.createElement("p");
  hint.style.cssText = "margin:0 0 0.75rem;font-size:0.84rem;line-height:1.45;color:var(--text-soft,#9aa);";
  hint.textContent = paths.length
    ? "Tap the button below to download. Files open in a new tab (signed link)."
    : "This request is completed, but no downloadable master is attached yet. Email support@maxcren.com or reply to your completion email and we’ll sort it out.";

  panel.append(heading, hint);

  if (paths.length) {
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;";
    paths.forEach((path, index) => {
      const button = createAttachmentButton(path);
      button.textContent = paths.length === 1 ? "Download master" : `Download master ${index + 1}`;
      button.classList.add("deliverable-download-btn", "button", "primary");
      button.style.cssText = [
        "display:inline-flex",
        "align-items:center",
        "justify-content:center",
        "min-height:42px",
        "padding:0.55rem 1.1rem",
        "border-radius:999px",
        "font-weight:750",
        "font-size:0.9rem",
        "cursor:pointer",
        "border:none",
        "background:linear-gradient(90deg,#00ff9d,#00cc7a)",
        "color:#0a0a0a",
      ].join(";");
      button.addEventListener("click", () => {
        const reviewEl = document.getElementById(`delivery-review-${request?.id}`);
        if (reviewEl && !state.deliveryReviewsByRequestId?.[String(request.id)]) {
          window.setTimeout(() => {
            reviewEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
            reviewEl.style.boxShadow = "0 0 0 1px rgba(0,255,157,0.35), 0 12px 36px rgba(0,0,0,0.35)";
            window.setTimeout(() => {
              reviewEl.style.boxShadow = "";
            }, 2600);
          }, 600);
        }
      });
      actions.appendChild(button);
    });
    panel.appendChild(actions);
  } else {
    const support = document.createElement("a");
    support.className = "button ghost";
    support.href = "mailto:support@maxcren.com?subject=" + encodeURIComponent(`Missing master download — request #${request.id}`);
    support.textContent = "Email support about missing files";
    support.style.cssText = "display:inline-flex;align-items:center;min-height:40px;padding:0.45rem 0.9rem;border-radius:999px;font-weight:650;font-size:0.86rem;";
    panel.appendChild(support);
  }

  return panel;
}

function createDeliverableControls(request) {
  // Prefer the full panel on cards; keep compact group for tight table cells
  return buildFinishedMasterPanel(request, { compact: true });
}

function openRequestFeedSections({ openActive = true, openMilestones = false } = {}) {
  const feed = document.getElementById("request-feed");
  if (!feed) return;
  const detailsList = feed.querySelectorAll("details.dash-collapsible");
  detailsList.forEach((details, index) => {
    const summary = details.querySelector("summary");
    const label = String(summary?.textContent || "").toLowerCase();
    const isActive = label.includes("active") || index === 0;
    const isMilestones = label.includes("milestone") || index === 1;
    if ((openActive && isActive) || (openMilestones && isMilestones)) {
      details.open = true;
    }
  });
}

function focusFinishedMasterDownload() {
  openRequestFeedSections({ openActive: true, openMilestones: true });
  const withFiles = (state.requests || []).find(
    (r) => r.status === "completed" && getDeliverablePaths(r).length > 0,
  );
  const completedAny = (state.requests || []).find((r) => r.status === "completed");
  const targetId = withFiles
    ? `finished-master-${withFiles.id}`
    : completedAny
      ? `finished-master-${completedAny.id}`
      : "request-feed";
  window.setTimeout(() => {
    const el = document.getElementById(targetId) || document.getElementById("request-feed");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (el && el.classList.contains("finished-master-panel")) {
      el.style.outline = "2px solid rgba(0,255,157,0.75)";
      el.style.outlineOffset = "3px";
      window.setTimeout(() => {
        el.style.outline = "";
        el.style.outlineOffset = "";
      }, 3200);
    }
  }, 280);
}

function createRequestAttachmentControls(request) {
  const wrapper = document.createElement("div");
  wrapper.className = "request-attachment-stack";
  wrapper.appendChild(createAttachmentControls(request));

  const deliverables = createDeliverableControls(request);
  if (deliverables) {
    wrapper.appendChild(deliverables);
  }

  const resumePaymentLink = createResumePaymentLink(request);
  if (resumePaymentLink) {
    wrapper.appendChild(resumePaymentLink);
  }

  const uploadControls = createCopyrightRecordUploadControls(request);
  if (uploadControls) {
    wrapper.appendChild(uploadControls);
  }

  return wrapper;
}

function renderEmptyState(container, titleText, descriptionText) {
  if (!container) return;
  container.textContent = "";

  const wrapper = document.createElement("div");
  wrapper.className = "empty-state";

  const title = document.createElement("strong");
  title.textContent = titleText;

  const description = document.createElement("p");
  description.textContent = descriptionText;

  wrapper.append(title, description);
  container.appendChild(wrapper);
}

function buildStageTracker(request) {
  const workflowKey = resolveRequestWorkflowKey(request);
  const stages = CHECKPOINT_STAGES[workflowKey] || CHECKPOINT_STAGES.other;
  const rawCheckpoint = Number.isFinite(request.current_checkpoint)
    ? request.current_checkpoint
    : Number.parseInt(request.current_checkpoint ?? "0", 10) || 0;
  const checkpoint = Math.min(Math.max(rawCheckpoint, 0), Math.max(stages.length - 1, 0));
  const isCompleted = request.status === "completed";
  const ACTIVE_LIKE_STATUSES = new Set(["active", "rejected", "correction_in_progress", "resubmitted", "uncorrectable"]);
  const isActive = ACTIVE_LIKE_STATUSES.has(request.status);

  const tracker = document.createElement("div");
  tracker.className = "stage-tracker";

  // Resend-style horizontal milestone rail: line + dots + labels underneath.
  const rail = document.createElement("div");
  rail.className = "milestone-rail";
  rail.setAttribute("role", "list");

  stages.forEach((stage, index) => {
    const completed = isCompleted || (isActive && index < checkpoint);
    // On completed requests every stage is done; current only applies when still open.
    const current = !isCompleted && ((isActive && index === checkpoint) || (!isActive && index === 0));
    const pending = !completed && !current;

    const step = document.createElement("div");
    step.className = "milestone-step";
    step.setAttribute("role", "listitem");
    if (completed) step.classList.add("is-completed");
    if (current) step.classList.add("is-current");
    if (pending) step.classList.add("is-pending");

    const dotWrap = document.createElement("div");
    dotWrap.className = "milestone-dot-wrap";

    if (index > 0) {
      const lineBefore = document.createElement("span");
      lineBefore.className = "milestone-line milestone-line-before";
      // Path up to the current stage is filled.
      if (isCompleted || index <= checkpoint) lineBefore.classList.add("is-filled");
      dotWrap.appendChild(lineBefore);
    }

    const dot = document.createElement("span");
    dot.className = "milestone-dot";
    if (completed) {
      dot.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M6.2 11.4L2.8 8l1.1-1.1 2.3 2.3 5-5L12.3 5.3z"/></svg>';
    }
    dotWrap.appendChild(dot);

    if (index < stages.length - 1) {
      const lineAfter = document.createElement("span");
      lineAfter.className = "milestone-line milestone-line-after";
      if (isCompleted || index < checkpoint) lineAfter.classList.add("is-filled");
      dotWrap.appendChild(lineAfter);
    }

    const label = document.createElement("div");
    label.className = "milestone-label";
    label.textContent = stage.label;

    const date = document.createElement("div");
    date.className = "milestone-date";
    if (index === 0) {
      date.textContent = formatDate(request.created_at, {
        month: "short",
        day: "numeric",
      });
    } else if (completed || current) {
      date.textContent = formatDate(request.updated_at, {
        month: "short",
        day: "numeric",
      });
    } else {
      date.textContent = "\u00a0";
    }

    step.append(dotWrap, label, date);
    rail.appendChild(step);
  });

  tracker.appendChild(rail);
  return tracker;
}

function renderStatusSummary(requests) {
  // Status chips removed — keep hero strip counts only
  if (elements.heroTotalRequests) {
    const openCount = requests.filter(
      (r) => r.status !== "completed" && r.status !== "cancelled",
    ).length;
    elements.heroTotalRequests.textContent = String(openCount);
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
    renderEmptyState(
      elements.requestList,
      "No service requests yet",
      "Submit your first request below and it will appear here with live status tracking."
    );
    return;
  }

  // Action-needed (rejections / ready downloads) first so clients see them immediately
  const ordered = [...requests].sort((a, b) => {
    const score = (r) => {
      if (r.status === "rejected") return 5;
      if (r.status === "uncorrectable") return 4;
      if (r.status === "completed" && getDeliverablePaths(r).length) return 3;
      if (r.status === "completed") return 2;
      if (["active", "resubmitted", "correction_in_progress"].includes(r.status)) return 1;
      return 0;
    };
    const diff = score(b) - score(a);
    if (diff !== 0) return diff;
    return new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0);
  });

  ordered.forEach((request) => {
    const item = document.createElement("article");
    item.className = "request-item request-card";
    item.dataset.requestId = String(request.id);
    item.setAttribute("aria-label", `Request: ${request.title}, status: ${getStatusLabel(request.status)}`);

    // Left art / category monogram (TuneCore-style row identity)
    const art = document.createElement("div");
    art.className = "request-card-art";
    art.setAttribute("aria-hidden", "true");
    art.textContent = categoryIconLetter(request);

    const body = document.createElement("div");
    body.className = "request-card-body";

    const topRow = document.createElement("div");
    topRow.className = "request-card-top";

    const titleGroup = document.createElement("div");
    titleGroup.className = "request-card-title-group";

    const title = document.createElement("h3");
    title.className = "request-title";
    title.textContent = request.title;

    const subtitle = document.createElement("div");
    subtitle.className = "request-card-subtitle";
    subtitle.textContent = `${getDisplayCategory(request)} · #${request.id}`;

    titleGroup.append(title, subtitle);

    const statusWrap = document.createElement("div");
    statusWrap.className = "request-card-status";
    statusWrap.appendChild(createStatusPill(request.status));

    topRow.append(titleGroup, statusWrap);

    const meta = document.createElement("div");
    meta.className = "request-meta request-card-meta";

    const createdMeta = document.createElement("span");
    createdMeta.innerHTML = `<span class="request-meta-label">Created</span> ${formatDate(request.created_at)}`;

    const updatedMeta = document.createElement("span");
    updatedMeta.innerHTML = `<span class="request-meta-label">Updated</span> ${formatDate(request.updated_at)}`;

    meta.append(createdMeta, updatedMeta);

    const detailGrid = buildRequestDetailGrid(request);
    const notesText = getDisplayRequestDescription(request);
    let notesEl = null;
    if (notesText) {
      notesEl = document.createElement("p");
      notesEl.className = "request-description";
      notesEl.textContent = notesText;
    }

    const benefitPills = buildRequestBenefitPills(request);

    const actions = document.createElement("div");
    actions.className = "request-actions request-card-actions";

    const historyLink = document.createElement("a");
    historyLink.className = "request-action-btn";
    historyLink.href = `#request-row-${request.id}`;
    historyLink.textContent = "View in history";

    // Source files / payment resume (not the big finished-master panel)
    const fileControls = document.createElement("div");
    fileControls.className = "request-attachment-stack";
    fileControls.appendChild(createAttachmentControls(request));
    const resumePaymentLink = createResumePaymentLink(request);
    if (resumePaymentLink) fileControls.appendChild(resumePaymentLink);
    // Receipt upload only when not in rejection flow (correction panel has its own upload)
    if (request.status !== "rejected" && request.status !== "uncorrectable") {
      const uploadControls = createCopyrightRecordUploadControls(request);
      if (uploadControls) fileControls.appendChild(uploadControls);
    }

    actions.append(historyLink, fileControls);

    body.append(topRow, meta);
    if (detailGrid) body.appendChild(detailGrid);
    if (benefitPills) body.appendChild(benefitPills);
    if (notesEl) body.appendChild(notesEl);

    // Opens a dedicated fix dialog (does not rely on scrolling the page)
    if (request.status === "rejected" || request.status === "uncorrectable") {
      const fixBtn = document.createElement("button");
      fixBtn.type = "button";
      fixBtn.className = "request-action-btn";
      fixBtn.style.cssText = "color:#0a0a0a;font-weight:750;background:linear-gradient(90deg,#fca5a5,#f87171);border:none;border-radius:999px;padding:0.45rem 0.95rem;cursor:pointer;";
      fixBtn.textContent = request.status === "rejected"
        ? "Fix this filing"
        : "View refund details";
      fixBtn.addEventListener("click", () => openCopyrightCorrectionModal(request));
      actions.prepend(fixBtn);
    }

    // Finished masters: full-width panel so download is obvious
    const finishedPanel = buildFinishedMasterPanel(request);
    if (finishedPanel) body.appendChild(finishedPanel);

    body.appendChild(actions);

    item.append(art, body);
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
    category.textContent = getDisplayCategory(request);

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
    attachmentCell.appendChild(createRequestAttachmentControls(request));

    row.append(idCell, requestCell, statusCell, createdCell, updatedCell, notifyCell, attachmentCell);
    elements.requestsBody.appendChild(row);
  });
}

function renderServiceTrackerSection(requests) {
  const container = elements.serviceTrackerList;
  if (!container) return;

  container.innerHTML = "";

  const visible = requests.filter((r) => r.status !== "cancelled");

  if (!visible.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = "<strong>No requests yet</strong><p>Submit a request and its stage progress will appear here.</p>";
    container.appendChild(empty);
    return;
  }

  visible.forEach((request) => {
    const wrapper = document.createElement("div");
    wrapper.className = "tracker-item";

    // Header row: title + status pill
    const header = document.createElement("div");
    header.className = "tracker-item-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "tracker-item-title-group";

    const title = document.createElement("strong");
    title.className = "tracker-item-title";
    title.textContent = request.title;

    const category = document.createElement("span");
    category.className = "tracker-item-category";
    category.textContent = getDisplayCategory(request);

    titleGroup.append(title, category);
    header.append(titleGroup, createStatusPill(request.status));
    wrapper.append(header, buildStageTracker(request));

    if (request.status === "rejected" || request.status === "uncorrectable") {
      const fixBtn = document.createElement("button");
      fixBtn.type = "button";
      fixBtn.style.cssText = "display:inline-flex;margin-top:0.65rem;min-height:38px;align-items:center;padding:0.4rem 0.95rem;border-radius:999px;border:none;cursor:pointer;font-weight:750;font-size:0.86rem;color:#0a0a0a;background:linear-gradient(90deg,#fca5a5,#f87171);";
      fixBtn.textContent = request.status === "rejected"
        ? "Fix this filing"
        : "View refund details";
      fixBtn.addEventListener("click", () => openCopyrightCorrectionModal(request));
      wrapper.appendChild(fixBtn);
    }

    // Finished masters on the milestones card too (same download buttons)
    const finishedPanel = buildFinishedMasterPanel(request, { compact: true });
    if (finishedPanel) {
      // Avoid duplicate ids when also rendered on the request card
      finishedPanel.id = `finished-master-tracker-${request.id}`;
      wrapper.appendChild(finishedPanel);
    }

    // Post-delivery: revision request + review/NPS for mixing/mastering
    if (request.category === "mixing" && canShowRevisionPanel(request)) {
      wrapper.appendChild(buildRevisionRequestPanel(request));
    }
    if (request.status === "completed" && request.category === "mixing") {
      wrapper.appendChild(buildDeliveryReviewPanel(request));
    }

    container.appendChild(wrapper);
  });
}

function getRevisionRoundsUsed(description) {
  const n = Number(getDescriptionFieldValue(description, "Revision rounds used") || 0);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function getIncludedRevisionRounds(request) {
  const benefits = parseRequestBenefitSnapshot(request?.description);
  const policy = String(benefits.revisionPolicy || "").toLowerCase();
  if (/\bunlimited\b/.test(policy)) return 99;
  const fromPolicy = policy.match(/(\d+)\s*(round|revision)/i);
  if (fromPolicy) return Math.max(1, Number(fromPolicy[1]) || 1);

  const planCode = String(
    state.subscriptionSnapshot?.plan_code
    || state.subscriptionSnapshot?.subscription?.plan_code
    || benefits.subscriptionPlan
    || "",
  ).toLowerCase();
  if (planCode === "pro" || planCode === "business") return 3;
  if (planCode === "studio") return 2;
  return 1;
}

function canShowRevisionPanel(request) {
  if (!request || request.category !== "mixing") return false;
  if (["cancelled", "pending_payment", "pending_approval"].includes(request.status)) return false;
  // Show after work has deliverables or is completed / in active revision
  const hasDeliverables = Array.isArray(request.deliverable_paths)
    && request.deliverable_paths.filter(Boolean).length > 0;
  return request.status === "completed"
    || request.status === "active"
    || request.status === "resubmitted"
    || hasDeliverables;
}

function buildRevisionRequestPanel(request) {
  const panel = document.createElement("div");
  panel.className = "revision-request-panel";
  panel.id = `revision-request-${request.id}`;
  panel.style.cssText = "margin-top:0.9rem;padding:1rem 1.05rem;border-radius:14px;background:rgba(88,208,255,0.06);border:1px solid rgba(88,208,255,0.2);display:flex;flex-direction:column;gap:0.75rem;";

  const used = getRevisionRoundsUsed(request.description);
  const included = getIncludedRevisionRounds(request);
  const remaining = Math.max(0, included - used);
  const overAllowance = used >= included;
  const pending = ["active", "resubmitted", "correction_in_progress"].includes(request.status)
    && used > 0
    && getDescriptionFieldValue(request.description, "Latest revision notes");

  const title = document.createElement("div");
  title.innerHTML = pending
    ? `<strong style="font-size:0.92rem;color:var(--text);">Revision in progress</strong>
       <p style="margin:0.3rem 0 0;font-size:0.82rem;color:var(--muted);line-height:1.45;">We have your notes. Status is open again so the studio can revise. Rounds used: <strong style="color:#e2e8f0;">${used}</strong> of ${included === 99 ? "unlimited" : included} included.</p>`
    : `<strong style="font-size:0.92rem;color:var(--text);">Need a change?</strong>
       <p style="margin:0.3rem 0 0;font-size:0.82rem;color:var(--muted);line-height:1.45;">Request a revision in one step. Included rounds left: <strong style="color:#e2e8f0;">${remaining === 99 || included === 99 ? "unlimited" : remaining}</strong> (${used} used of ${included === 99 ? "∞" : included}).</p>`;
  panel.appendChild(title);

  if (pending) {
    const lastNotes = getDescriptionFieldValue(request.description, "Latest revision notes");
    if (lastNotes) {
      const noteBox = document.createElement("p");
      noteBox.style.cssText = "margin:0;font-size:0.84rem;color:#c8efff;line-height:1.5;padding:0.65rem 0.75rem;border-radius:10px;background:rgba(0,0,0,0.22);";
      noteBox.textContent = `Your notes: ${lastNotes}`;
      panel.appendChild(noteBox);
    }
    return panel;
  }

  if (overAllowance) {
    const warn = document.createElement("p");
    warn.style.cssText = "margin:0;font-size:0.82rem;color:#fde68a;line-height:1.45;";
    warn.textContent = "You have used your included revision rounds. You can still send notes — we will reply with a short paid quote before more work, unless we waive it.";
    panel.appendChild(warn);
  }

  const label = document.createElement("label");
  label.style.cssText = "display:grid;gap:0.35rem;font-size:0.78rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.03em;";
  label.innerHTML = `What should we change?
    <textarea rows="3" maxlength="2000" placeholder="Example: vocal a bit quieter in the chorus, more low-end on kick, match the reference more from 0:45…" style="width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:rgba(0,0,0,0.22);color:var(--text);padding:0.65rem 0.75rem;font:inherit;font-size:0.88rem;font-weight:500;resize:vertical;text-transform:none;letter-spacing:normal;"></textarea>`;
  const textarea = label.querySelector("textarea");
  panel.appendChild(label);

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = overAllowance ? "Request paid revision quote" : "Request revision";
  btn.style.cssText = "min-height:36px;padding:0.45rem 1.05rem;border-radius:999px;border:1px solid rgba(88,208,255,0.4);background:rgba(88,208,255,0.14);color:#c8efff;font-weight:700;font-size:0.84rem;cursor:pointer;";
  const status = document.createElement("span");
  status.style.cssText = "font-size:0.78rem;color:var(--muted);";
  actions.append(btn, status);
  panel.appendChild(actions);

  btn.addEventListener("click", async () => {
    const notes = String(textarea?.value || "").trim();
    if (notes.length < 8) {
      status.style.color = "#f87171";
      status.textContent = "Add a short note (at least a few words) so we know what to change.";
      textarea?.focus();
      return;
    }
    btn.disabled = true;
    const idle = btn.textContent;
    btn.textContent = "Sending…";
    status.style.color = "var(--muted)";
    status.textContent = "Opening your request for revision…";

    try {
      await submitMixingRevisionRequest(request, notes, { used, included, overAllowance });
      status.style.color = "#6ee7b7";
      status.textContent = "Revision requested. Your request is open again — we’ll work from your notes.";
      await loadRequests();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = idle;
      status.style.color = "#f87171";
      status.textContent = err?.message || "Could not send revision request. Try again or email hello@maxcren.com.";
    }
  });

  return panel;
}

async function submitMixingRevisionRequest(request, notes, meta = {}) {
  if (!state.currentUser?.id || !request?.id) {
    throw new Error("Sign in again to request a revision.");
  }

  const used = Number(meta.used || 0);
  const nextUsed = used + 1;
  const included = Number(meta.included || 1);
  const overAllowance = Boolean(meta.overAllowance) || nextUsed > included;
  const stamp = new Date().toISOString();

  const nextDescription = upsertDescriptionFields(request.description || "", {
    "Revision rounds used": String(nextUsed),
    "Latest revision requested at": stamp,
    "Latest revision notes": notes.slice(0, 2000),
    "Revision over allowance": overAllowance ? "Yes" : "No",
  });

  // Reopen for studio work (keeps deliverables; admin sees active + notes)
  const { data, error } = await supabase
    .from("service_requests")
    .update({
      status: "active",
      description: nextDescription,
      updated_at: stamp,
    })
    .eq("id", request.id)
    .eq("user_id", state.currentUser.id)
    .select("id, status, description, updated_at")
    .maybeSingle();

  if (error) throw new Error(error.message || "Unable to update request.");
  if (!data?.id) throw new Error("Request not found or you do not own it.");

  // Surface in admin notification center (feedback channel)
  try {
    if (window.MaxcrenFeedback?.submitFeedback) {
      await window.MaxcrenFeedback.submitFeedback({
        kind: "idea",
        source: "Dashboard revision request",
        page: "/dashboard",
        message: [
          `REVISION REQUEST for service request #${request.id}`,
          `Title: ${request.title || ""}`,
          `Round: ${nextUsed} of ${included === 99 ? "unlimited" : included}${overAllowance ? " (over included allowance — quote if needed)" : ""}`,
          `Notes: ${notes}`,
        ].join("\n"),
        reportContext: {
          revision_request: true,
          request_id: request.id,
          revision_round: nextUsed,
          over_allowance: overAllowance,
        },
      });
    }
  } catch (notifyErr) {
    console.warn("Revision admin notify failed (request still updated):", notifyErr?.message || notifyErr);
  }

  return data;
}

function escapeTrackerText(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function npsBucketLabel(score) {
  if (score >= 9) return "Promoter";
  if (score >= 7) return "Passive";
  return "Detractor";
}

function buildDeliveryReviewPanel(request) {
  const panel = document.createElement("div");
  panel.className = "delivery-review-panel";
  panel.id = `delivery-review-${request.id}`;
  panel.style.cssText = "margin-top:0.9rem;padding:1rem 1.05rem;border-radius:14px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;gap:0.85rem;";

  const existing = state.deliveryReviewsByRequestId?.[String(request.id)] || null;

  const title = document.createElement("div");
  title.innerHTML = existing
    ? `<strong style="font-size:0.92rem;color:var(--text);">Thanks — your review is saved</strong>
       <p style="margin:0.25rem 0 0;font-size:0.8rem;color:var(--muted);">You can update it anytime. NPS ${existing.nps_score}/10 (${npsBucketLabel(Number(existing.nps_score))})</p>`
    : `<strong style="font-size:0.92rem;color:var(--text);">How did the finished mix / master turn out?</strong>
       <p style="margin:0.25rem 0 0;font-size:0.8rem;color:var(--muted);">Takes about a minute. Honest notes help us improve — and NPS tells us if you’d recommend Maxcren.</p>`;
  panel.appendChild(title);

  // NPS 0–10
  const npsWrap = document.createElement("div");
  npsWrap.innerHTML = `
    <label style="display:block;font-size:0.78rem;font-weight:700;color:var(--muted);margin-bottom:0.45rem;letter-spacing:0.03em;text-transform:uppercase;">
      How likely are you to recommend Maxcren to another artist? (0 = not at all, 10 = extremely)
    </label>
    <div class="nps-scale" role="radiogroup" aria-label="Net Promoter Score" style="display:flex;flex-wrap:wrap;gap:0.35rem;"></div>
  `;
  const scale = npsWrap.querySelector(".nps-scale");
  let selectedNps = existing?.nps_score != null ? Number(existing.nps_score) : null;
  for (let i = 0; i <= 10; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = String(i);
    btn.dataset.nps = String(i);
    btn.setAttribute("aria-pressed", selectedNps === i ? "true" : "false");
    btn.style.cssText = `min-width:2.1rem;min-height:2.1rem;border-radius:8px;border:1px solid ${selectedNps === i ? "rgba(0,255,157,0.55)" : "rgba(255,255,255,0.12)"};background:${selectedNps === i ? "rgba(0,255,157,0.16)" : "rgba(255,255,255,0.04)"};color:${selectedNps === i ? "#b8ffe4" : "var(--text)"};font-weight:700;font-size:0.82rem;cursor:pointer;`;
    btn.addEventListener("click", () => {
      selectedNps = i;
      scale.querySelectorAll("button").forEach((b) => {
        const on = Number(b.dataset.nps) === selectedNps;
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.style.borderColor = on ? "rgba(0,255,157,0.55)" : "rgba(255,255,255,0.12)";
        b.style.background = on ? "rgba(0,255,157,0.16)" : "rgba(255,255,255,0.04)";
        b.style.color = on ? "#b8ffe4" : "var(--text)";
      });
    });
    scale.appendChild(btn);
  }
  panel.appendChild(npsWrap);

  const goodLabel = document.createElement("label");
  goodLabel.style.cssText = "display:grid;gap:0.35rem;font-size:0.78rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.03em;";
  goodLabel.innerHTML = `What worked well?
    <textarea class="delivery-review-good" rows="3" placeholder="Tone, balance, loudness, communication, turnaround…" style="width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:rgba(0,0,0,0.22);color:var(--text);padding:0.65rem 0.75rem;font:inherit;font-size:0.88rem;font-weight:500;resize:vertical;text-transform:none;letter-spacing:normal;"></textarea>`;
  goodLabel.querySelector("textarea").value = existing?.what_worked || "";
  panel.appendChild(goodLabel);

  const improveLabel = document.createElement("label");
  improveLabel.style.cssText = "display:grid;gap:0.35rem;font-size:0.78rem;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:0.03em;";
  improveLabel.innerHTML = `What still needs improvement?
    <textarea class="delivery-review-improve" rows="3" placeholder="Anything you’d change next time — mix, master, process, communication…" style="width:100%;box-sizing:border-box;border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:rgba(0,0,0,0.22);color:var(--text);padding:0.65rem 0.75rem;font:inherit;font-size:0.88rem;font-weight:500;resize:vertical;text-transform:none;letter-spacing:normal;"></textarea>`;
  improveLabel.querySelector("textarea").value = existing?.what_to_improve || "";
  panel.appendChild(improveLabel);

  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;";
  const submitBtn = document.createElement("button");
  submitBtn.type = "button";
  submitBtn.textContent = existing ? "Update review" : "Submit review";
  submitBtn.style.cssText = "min-height:36px;padding:0.45rem 1rem;border-radius:999px;border:1px solid rgba(0,255,157,0.35);background:rgba(0,255,157,0.12);color:#b8ffe4;font-weight:700;font-size:0.84rem;cursor:pointer;";
  const status = document.createElement("span");
  status.style.cssText = "font-size:0.78rem;color:var(--muted);";
  actions.append(submitBtn, status);
  panel.appendChild(actions);

  submitBtn.addEventListener("click", async () => {
    if (selectedNps == null || Number.isNaN(selectedNps)) {
      status.style.color = "#f87171";
      status.textContent = "Pick an NPS score from 0–10 first.";
      return;
    }
    const whatWorked = goodLabel.querySelector("textarea").value.trim();
    const whatToImprove = improveLabel.querySelector("textarea").value.trim();
    if (!whatWorked && !whatToImprove) {
      status.style.color = "#f87171";
      status.textContent = "Add at least a short note on what worked or what to improve.";
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Saving…";
    status.style.color = "var(--muted)";
    status.textContent = "";

    try {
      const payload = {
        request_id: request.id,
        user_id: state.currentUser.id,
        nps_score: selectedNps,
        what_worked: whatWorked,
        what_to_improve: whatToImprove,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from("delivery_reviews")
        .upsert(payload, { onConflict: "request_id" })
        .select("request_id, nps_score, what_worked, what_to_improve, created_at, updated_at")
        .single();
      if (error) throw error;

      state.deliveryReviewsByRequestId = state.deliveryReviewsByRequestId || {};
      state.deliveryReviewsByRequestId[String(request.id)] = data;

      // Soft-notify admin stream (non-blocking)
      try {
        await supabase.from("notification_events").insert({
          channel: "feedback",
          delivery_status: "sent",
          payload: {
            kind: "delivery_review",
            type: "delivery_review",
            title: `Delivery review: ${request.title}`,
            message: `NPS ${selectedNps}/10 — ${request.title}`,
            request_id: request.id,
            nps_score: selectedNps,
            what_worked: whatWorked,
            what_to_improve: whatToImprove,
            user_email: state.currentUser?.email || "",
            page: "/dashboard",
          },
          sent_at: new Date().toISOString(),
        });
      } catch {
        /* ignore */
      }

      status.style.color = "#34d399";
      status.textContent = "Saved. Thank you.";
      submitBtn.textContent = "Update review";
      title.innerHTML = `<strong style="font-size:0.92rem;color:var(--text);">Thanks — your review is saved</strong>
        <p style="margin:0.25rem 0 0;font-size:0.8rem;color:var(--muted);">You can update it anytime. NPS ${selectedNps}/10 (${npsBucketLabel(selectedNps)})</p>`;
    } catch (err) {
      status.style.color = "#f87171";
      status.textContent = err?.message || "Could not save review.";
      submitBtn.textContent = existing ? "Update review" : "Submit review";
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Showcase opt-in
  const showcaseRow = document.createElement("div");
  showcaseRow.style.cssText = "display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;padding-top:0.35rem;border-top:1px solid rgba(255,255,255,0.06);";
  const renderShowcaseState = (opted) => {
    if (opted === true) {
      showcaseRow.innerHTML = `<span style="font-size:0.8rem;color:#00ff9d;">✓ You opted in to showcase this track.</span>`;
    } else if (opted === false) {
      showcaseRow.innerHTML = `<span style="font-size:0.8rem;color:var(--text-soft);">✗ Showcase declined for this release.</span>`;
    } else {
      showcaseRow.innerHTML = `
        <span style="font-size:0.82rem;color:var(--text-soft);">Can we feature this as a before/after sample?</span>
        <button type="button" class="showcase-yes-btn" style="font-size:0.8rem;color:#00ff9d;border:1px solid rgba(0,255,157,0.3);padding:3px 10px;border-radius:999px;background:transparent;cursor:pointer;">Yes, showcase it</button>
        <button type="button" class="showcase-no-btn" style="font-size:0.8rem;color:var(--text-soft);padding:3px 10px;border-radius:999px;background:transparent;border:1px solid rgba(255,255,255,0.1);cursor:pointer;">No thanks</button>
      `;
      showcaseRow.querySelector(".showcase-yes-btn")?.addEventListener("click", async () => {
        await supabase.from("service_requests").update({ showcase_opted: true }).eq("id", request.id);
        request.showcase_opted = true;
        renderShowcaseState(true);
      });
      showcaseRow.querySelector(".showcase-no-btn")?.addEventListener("click", async () => {
        await supabase.from("service_requests").update({ showcase_opted: false }).eq("id", request.id);
        request.showcase_opted = false;
        renderShowcaseState(false);
      });
    }
  };
  renderShowcaseState(request.showcase_opted ?? null);
  panel.appendChild(showcaseRow);

  return panel;
}

/** Ensure the top Action needed host exists even if HTML deploy is stale. */
function ensureCopyrightActionNeededHost() {
  let section = document.getElementById("copyright-action-needed");
  if (!section) {
    section = document.createElement("section");
    section.id = "copyright-action-needed";
    section.className = "dash-section section-anchor";
    section.hidden = true;
    section.innerHTML = `
      <div class="section-row"><h2>Action needed — copyright filing</h2></div>
      <div class="card" style="border-color:rgba(239,68,68,0.35);background:linear-gradient(165deg,rgba(127,29,29,0.18),rgba(15,23,42,0.4));">
        <div class="card-body" style="display:grid;gap:1rem;">
          <p id="copyright-action-needed-intro" class="section-copy" style="margin:0;font-size:0.9rem;line-height:1.5;color:#fecaca;"></p>
          <div id="copyright-action-needed-list"></div>
        </div>
      </div>`;
    const tip = document.getElementById("dashboard-desk-tip");
    const feed = document.getElementById("request-feed");
    const shell = document.querySelector(".page-shell");
    if (tip?.parentNode) {
      tip.parentNode.insertBefore(section, tip.nextSibling);
    } else if (feed?.parentNode) {
      feed.parentNode.insertBefore(section, feed);
    } else if (shell) {
      shell.prepend(section);
    } else {
      document.body.prepend(section);
    }
  }

  elements.copyrightActionNeeded = section;
  elements.copyrightActionNeededList = document.getElementById("copyright-action-needed-list");
  elements.copyrightActionNeededIntro = document.getElementById("copyright-action-needed-intro");
  return section;
}

function renderCopyrightActionNeeded(requests) {
  const section = ensureCopyrightActionNeededHost();
  const list = elements.copyrightActionNeededList;
  if (!section || !list) return;

  // Any rejected/uncorrectable copyright-like request (category copyright OR has rejection fields)
  const needingAction = (requests || []).filter((r) => {
    const rejected = r.status === "rejected" || r.status === "uncorrectable";
    if (!rejected) return false;
    return isCopyrightRequest(r)
      || Boolean(String(r.rejection_reason || "").trim())
      || Boolean(r.rejection_date);
  });

  list.innerHTML = "";
  if (!needingAction.length) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  if (elements.copyrightActionNeededIntro) {
    elements.copyrightActionNeededIntro.textContent = needingAction.length === 1
      ? "The Copyright Office rejected a filing. Upload fixes and submit here — right at the top of your dashboard."
      : `${needingAction.length} copyright filings need your attention. Handle each below.`;
  }

  needingAction.forEach((request, index) => {
    const block = document.createElement("div");
    block.style.cssText = index === 0
      ? ""
      : "padding-top:1rem;margin-top:0.35rem;border-top:1px solid rgba(248,113,113,0.25);";

    const head = document.createElement("div");
    head.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem 0.75rem;align-items:center;margin-bottom:0.55rem;";
    const title = document.createElement("strong");
    title.style.cssText = "font-size:0.95rem;color:#fff;";
    title.textContent = request.title || `Copyright request #${request.id}`;
    const meta = document.createElement("span");
    meta.style.cssText = "font-size:0.8rem;color:#fca5a5;";
    meta.textContent = `#${request.id} · ${getStatusLabel(request.status)}`;
    head.append(title, meta);
    block.appendChild(head);

    const panel = buildCopyrightRejectionPanel(request);
    if (panel) {
      panel.style.marginTop = "0";
      block.appendChild(panel);
    }
    list.appendChild(block);
  });
}

/**
 * Open the fix form for one request in a modal (reliable — no scroll-to-top required).
 */
function openCopyrightCorrectionModal(request) {
  if (!request) return;

  // Close any existing correction modal
  document.getElementById("copyright-correction-modal")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "copyright-correction-modal";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "copyright-correction-modal-title");
  overlay.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:10050",
    "display:flex",
    "align-items:flex-start",
    "justify-content:center",
    "padding:max(16px,4vh) 16px 24px",
    "background:rgba(4,6,12,0.78)",
    "backdrop-filter:blur(8px)",
    "overflow-y:auto",
  ].join(";");

  const card = document.createElement("div");
  card.style.cssText = [
    "width:min(560px,100%)",
    "margin:0 auto",
    "border-radius:16px",
    "border:1px solid rgba(248,113,113,0.35)",
    "background:linear-gradient(165deg,#1a1218 0%,#0f172a 70%)",
    "box-shadow:0 28px 80px rgba(0,0,0,0.55)",
    "padding:1.15rem 1.2rem 1.25rem",
    "color:#e2e8f0",
  ].join(";");

  const header = document.createElement("div");
  header.style.cssText = "display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:0.85rem;";
  const titleWrap = document.createElement("div");
  const title = document.createElement("h2");
  title.id = "copyright-correction-modal-title";
  title.style.cssText = "margin:0;font-size:1.1rem;color:#fecaca;font-weight:750;";
  title.textContent = request.status === "uncorrectable"
    ? "Refund details"
    : "Fix this copyright filing";
  const sub = document.createElement("p");
  sub.style.cssText = "margin:0.3rem 0 0;font-size:0.84rem;color:#94a3b8;";
  sub.textContent = `${request.title || "Copyright request"} · #${request.id}`;
  titleWrap.append(title, sub);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "✕";
  closeBtn.style.cssText = "background:transparent;border:none;color:#94a3b8;font-size:1.15rem;cursor:pointer;padding:0 4px;line-height:1;";

  header.append(titleWrap, closeBtn);
  card.appendChild(header);

  const panel = buildCopyrightRejectionPanel(request);
  if (panel) {
    panel.id = `copyright-correction-modal-panel-${request.id}`;
    panel.style.marginTop = "0";
    panel.style.background = "rgba(127,29,29,0.28)";
    card.appendChild(panel);
  } else {
    const empty = document.createElement("p");
    empty.style.cssText = "margin:0;color:#fca5a5;";
    empty.textContent = "This request cannot be corrected here. Email support@maxcren.com with your request number.";
    card.appendChild(empty);
  }

  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const close = () => {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);

  window.setTimeout(() => {
    card.querySelector(".copyright-correction-notes")?.focus();
  }, 50);
}

function focusCopyrightActionNeeded(requestOrId) {
  // Prefer modal for a specific request (what the Fix button should do)
  let request = null;
  if (requestOrId && typeof requestOrId === "object") {
    request = requestOrId;
  } else if (requestOrId != null) {
    request = (state.requests || []).find((r) => Number(r.id) === Number(requestOrId));
  } else {
    request = (state.requests || []).find(
      (r) => r.status === "rejected" || r.status === "uncorrectable",
    );
  }

  if (request) {
    openCopyrightCorrectionModal(request);
    return;
  }

  // Fallback: ensure top section exists and scroll
  renderCopyrightActionNeeded(state.requests || []);
  const section = ensureCopyrightActionNeededHost();
  if (!section || section.hidden) {
    if (elements.flashBanner && elements.flashBannerCopy) {
      elements.flashBannerCopy.textContent = "No rejected copyright filings need action right now.";
      elements.flashBanner.hidden = false;
      elements.flashBanner.classList.add("is-visible");
    }
    return;
  }
  section.scrollIntoView({ behavior: "smooth", block: "start" });
  section.style.outline = "2px solid rgba(248,113,113,0.65)";
  section.style.outlineOffset = "4px";
  window.setTimeout(() => {
    section.style.outline = "";
    section.style.outlineOffset = "";
  }, 3200);
  window.setTimeout(() => {
    section.querySelector(".copyright-correction-notes")?.focus();
  }, 350);
}

function renderRequests(requests) {
  state.requests = requests;
  renderStatusSummary(requests);
  renderCopyrightActionNeeded(requests);
  renderRequestList(requests);
  renderRequestHistory(requests);
  renderServiceTrackerSection(requests);
}

function renderNotes() {
  if (!elements.notesList) return;

  elements.notesList.innerHTML = "";

  if (!state.notes.length) {
    elements.notesList.innerHTML = `
      <div class="empty-state">
        <strong>No notes yet</strong>
        <p>Saved notes will appear here for quick reference across your signed-in devices.</p>
      </div>
    `;
    return;
  }

  state.notes.forEach((note) => {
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

async function loadNotes() {
  if (!state.currentUser) return;

  const localNotes = readLocalNotes();

  try {
    let remoteNotes = normalizeNotes(await listDashboardNotes(state.currentUser.id));

    if (localNotes.length) {
      const remoteSignatures = new Set(remoteNotes.map(getNoteSignature));
      const notesToImport = localNotes.filter((note) => !remoteSignatures.has(getNoteSignature(note)));

      if (notesToImport.length) {
        for (const note of notesToImport.slice().reverse()) {
          const createdNote = await createDashboardNote(state.currentUser.id, note.text, note.created_at);
          remoteNotes.unshift({
            id: createdNote.id,
            text: createdNote.body,
            created_at: createdNote.created_at,
          });
        }

        writeLocalNotes([]);
        setFeedback(elements.notesFeedback, "Local notes were moved into your portal account.");
      }
    }

    setNotesState(remoteNotes, "cloud");
    renderNotes();
  } catch (error) {
    console.warn("Dashboard notes falling back to local storage.", error);
    setNotesState(localNotes, "local");
    renderNotes();
    setFeedback(
      elements.notesFeedback,
      "Online notes are not available yet. Using this browser as a fallback until the dashboard notes migration is applied.",
      true
    );
  }
}

/**
 * Time-of-day greeting. Morning avoids "Good morning" and omits the name;
 * afternoon/evening use Good afternoon/evening with first name.
 */
function formatDashboardGreeting(displayName) {
  const raw = String(displayName || "").trim();
  const first = raw.split(/\s+/).filter(Boolean)[0] || "there";
  const hour = new Date().getHours();
  if (hour < 5) return "Hey, night owl.";
  if (hour < 12) return "Hey, early bird.";
  if (hour < 17) return `Good afternoon, ${first}.`;
  return `Good evening, ${first}.`;
}

async function loadProfile() {
  if (!state.currentUser) return;

  if (elements.email) {
    elements.email.textContent = state.currentUser.email || "Not set";
  }

  // Prefer username / first name only for the initial paint (avoids full-name flash)
  const emailFallback = state.currentUser.email || "";
  const metaUsername = state.currentUser.user_metadata?.username;
  const metaFull = state.currentUser.user_metadata?.full_name;
  const initialName = metaUsername || metaFull || emailFallback || "there";

  if (elements.username) {
    elements.username.textContent = formatDashboardGreeting(initialName);
  }

  const profile = await getProfile(state.currentUser.id);

  if (profile?.appearance_theme) {
    applyAccountTheme(profile.appearance_theme);
  }

  if (elements.username) {
    const displayName =
      profile?.username
      || profile?.full_name
      || initialName;
    elements.username.textContent = formatDashboardGreeting(displayName);
  }

  if (elements.profileForm) {
    elements.profileForm.full_name.value = profile?.full_name || "";
    elements.profileForm.username.value = profile?.username || "";
    elements.profileForm.notify_by_email.checked = profile?.notify_by_email !== false;
  }

  state.requestNotifyByEmailDefault = profile?.notify_by_email !== false;
  if (elements.ticketNotifyByEmail) {
    elements.ticketNotifyByEmail.checked = state.requestNotifyByEmailDefault;
  }

  if (elements.accountSummaryName) {
    elements.accountSummaryName.textContent = profile?.username || fallbackUsername;
  }
  if (elements.accountSummaryContact) {
    elements.accountSummaryContact.textContent = "Email";
  }
  if (elements.accountSummaryAlerts) {
    elements.accountSummaryAlerts.textContent = profile?.notify_by_email !== false ? "Enabled" : "Disabled";
  }
}

async function loadDeliveryReviews() {
  state.deliveryReviewsByRequestId = {};
  if (!state.currentUser) return;
  try {
    const { data, error } = await supabase
      .from("delivery_reviews")
      .select("request_id, nps_score, what_worked, what_to_improve, created_at, updated_at")
      .eq("user_id", state.currentUser.id);
    if (error) throw error;
    (data || []).forEach((row) => {
      state.deliveryReviewsByRequestId[String(row.request_id)] = row;
    });
  } catch (err) {
    console.warn("Unable to load delivery reviews.", err?.message || err);
  }
}

async function loadRequests() {
  if (!state.currentUser) return;

  // Try with attachment_paths first; if column doesn't exist yet (migration pending), fall back to attachment_path
  let baseSelect = "id, title, category, description, status, notify_by_email, attachment_paths, deliverable_paths, rejection_reason, rejection_date, created_at, updated_at, preview_path, showcase_opted, payment_expires_at";

  let { data, error } = await supabase
    .from("service_requests")
    .select(`${baseSelect}, current_checkpoint`)
    .eq("user_id", state.currentUser.id)
    .order("created_at", { ascending: false });

  // If attachment_paths column doesn't exist, try with attachment_path
  if (error && error.message?.includes("attachment_paths")) {
    baseSelect = "id, title, category, description, status, notify_by_email, attachment_path, created_at, updated_at";
    ({ data, error } = await supabase
      .from("service_requests")
      .select(`${baseSelect}, current_checkpoint`)
      .eq("user_id", state.currentUser.id)
      .order("created_at", { ascending: false }));
  }

  // If current_checkpoint column doesn't exist, try without it
  if (error && error.message?.includes("current_checkpoint")) {
    ({ data, error } = await supabase
      .from("service_requests")
      .select(baseSelect)
      .eq("user_id", state.currentUser.id)
      .order("created_at", { ascending: false }));
  }

  if (error) throw error;

  await loadDeliveryReviews();
  renderRequests(data || []);
  updatePendingPaymentBanner();

  // Deep-links from completion emails.
  // Support correct form: /dashboard?download=1#request-feed
  // and broken legacy form: /dashboard#request-feed?review=1%23delivery-review
  const search = new URLSearchParams(window.location.search);
  const rawHash = String(window.location.hash || "").replace(/^#/, "");
  const hashQueryMatch = rawHash.match(/[?&](download|review)=([^&#]+)/i);
  const wantsDownload = search.get("download") === "1"
    || (hashQueryMatch && hashQueryMatch[1].toLowerCase() === "download" && hashQueryMatch[2] === "1")
    || /download/i.test(rawHash);
  const wantsReview = search.get("review") === "1"
    || rawHash.includes("delivery-review")
    || (hashQueryMatch && hashQueryMatch[1].toLowerCase() === "review" && hashQueryMatch[2] === "1");
  const wantsCorrection = search.get("correction") === "1"
    || (hashQueryMatch && hashQueryMatch[1].toLowerCase() === "correction")
    || /correction|reject/i.test(rawHash);

  if (wantsCorrection || (data || []).some((r) => (r.status === "rejected" || r.status === "uncorrectable") && (isCopyrightRequest(r) || r.rejection_reason || r.rejection_date))) {
    const rejected = (data || []).find(
      (r) => r.status === "rejected" || r.status === "uncorrectable",
    );
    window.setTimeout(() => focusCopyrightActionNeeded(rejected), 200);
  } else if (wantsDownload) {
    focusFinishedMasterDownload();
  } else if (wantsReview) {
    openRequestFeedSections({ openActive: true, openMilestones: true });
    const firstUnreviewed = (data || []).find(
      (r) => r.status === "completed"
        && r.category === "mixing"
        && !state.deliveryReviewsByRequestId?.[String(r.id)],
    );
    const targetId = firstUnreviewed
      ? `delivery-review-${firstUnreviewed.id}`
      : "request-feed";
    window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 280);
  } else if ((data || []).some((r) => r.status === "completed" && getDeliverablePaths(r).length > 0)) {
    // Always expand Active Requests when a finished master is waiting
    openRequestFeedSections({ openActive: true, openMilestones: false });
  }
}

async function uploadAttachment(file, options = {}) {
  if (!file || !state.currentUser) return null;

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new Error("Attachment must be 50 MB or smaller.");
  }

  const extension = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")) : "";
  const subdirectory = String(options.subdirectory || "").trim().replace(/^\/+|\/+$/g, "");
  const preserveFileName = options.preserveFileName === true;
  const fileName = preserveFileName
    ? `${Date.now()}-${sanitizeStorageFileName(file.name)}`
    : `${crypto.randomUUID()}${extension}`;
  const path = [state.currentUser.id, subdirectory, fileName].filter(Boolean).join("/");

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
    // Optional showcase opt-in when downloading completed master files (deliverables or uploads)
    const related = (state.requests || []).find((r) => {
      if (r.status !== "completed") return false;
      const uploads = Array.isArray(r.attachment_paths) ? r.attachment_paths.filter(Boolean) : [];
      const delivers = Array.isArray(r.deliverable_paths) ? r.deliverable_paths.filter(Boolean) : [];
      return uploads.includes(path) || delivers.includes(path);
    });
    if (related && related.category === "mixing" && related.showcase_opted == null) {
      const allow = window.confirm(
        "Optional: allow Maxcren to use an anonymized before/after clip of this release in public demos? Click OK to allow, Cancel to decline. You can change this later on the request card."
      );
      try {
        await supabase
          .from("service_requests")
          .update({ showcase_opted: allow, showcase_opted_at: new Date().toISOString() })
          .eq("id", related.id);
        related.showcase_opted = allow;
        related.showcase_opted_at = new Date().toISOString();
      } catch (optErr) {
        console.warn("showcase opt-in save failed:", optErr?.message || optErr);
      }
    }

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

function setRequestRecordUploadButtonsLoading(requestId, loading) {
  const buttons = document.querySelectorAll(`.request-record-upload-btn[data-request-id="${requestId}"]`);
  buttons.forEach((button) => {
    if (!(button instanceof HTMLButtonElement)) return;
    if (!button.dataset.idleLabel) {
      button.dataset.idleLabel = button.textContent || "Add receipt / confirmation";
    }
    button.disabled = loading;
    button.textContent = loading ? "Uploading..." : button.dataset.idleLabel;
  });
}

function syncRequestAttachments(requestId, attachmentPaths, updatedAt) {
  state.requests = state.requests.map((request) => {
    if (Number(request.id) !== Number(requestId)) {
      return request;
    }

    return {
      ...request,
      attachment_paths: attachmentPaths,
      updated_at: updatedAt || new Date().toISOString(),
    };
  });

  renderRequests(state.requests);
}

async function handleCopyrightRecordUpload(input) {
  if (!(input instanceof HTMLInputElement) || !state.currentUser) {
    return;
  }

  const requestId = Number(input.dataset.requestId || "0");
  const file = input.files?.[0] || null;
  const request = state.requests.find((item) => Number(item.id) === requestId);

  if (!requestId || !request || !file) {
    input.value = "";
    return;
  }

  setFeedback(elements.historyFeedback, "");

  try {
    if (!canUploadCopyrightRecord(request)) {
      throw new Error("Only non-cancelled copyright requests can accept filing records.");
    }

    validateCopyrightRecordFile(file);
    setRequestRecordUploadButtonsLoading(requestId, true);

    const attachmentPath = await uploadAttachment(file, {
      subdirectory: `copyright-records/${requestId}`,
      preserveFileName: true,
    });

    const nextAttachmentPaths = [...getAttachmentPaths(request), attachmentPath];
    const { data, error } = await supabase
      .from("service_requests")
      .update({ attachment_paths: nextAttachmentPaths })
      .eq("id", requestId)
      .eq("user_id", state.currentUser.id)
      .select("id, attachment_paths, updated_at")
      .maybeSingle();

    if (error) {
      await supabase.storage.from("service-files").remove([attachmentPath]);
      throw error;
    }

    syncRequestAttachments(requestId, data?.attachment_paths || nextAttachmentPaths, data?.updated_at);
    setFeedback(elements.historyFeedback, `Added filing record \"${file.name}\" to request #${requestId}.`);
  } catch (error) {
    setFeedback(elements.historyFeedback, error?.message || "Unable to upload the filing record.", true);
  } finally {
    setRequestRecordUploadButtonsLoading(requestId, false);
    input.value = "";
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
  const notifyByEmail = elements.ticketNotifyByEmail ? elements.ticketNotifyByEmail.checked : state.requestNotifyByEmailDefault;
  const file = elements.ticketAttachment?.files?.[0] || null;

  if (!title || !category || !description) {
    setFeedback(elements.ticketFeedback, "Title, category, and description are required.", true);
    return;
  }

  if (title.length > 200) {
    setFeedback(elements.ticketFeedback, "Title must be 200 characters or fewer.", true);
    return;
  }

  if (description.length > 5000) {
    setFeedback(elements.ticketFeedback, "Description must be 5000 characters or fewer.", true);
    return;
  }

  if (category === "strategy" && !isStrategyConsultationAvailable()) {
    setFeedback(
      elements.ticketFeedback,
      "Monthly strategy consultations require an active Pro subscription.",
      true,
    );
    return;
  }

  if (file && file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    const sizeInMb = (MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024)).toFixed(0);
    setFeedback(
      elements.ticketFeedback,
      `Attachment \"${file.name}\" is too large. Maximum allowed size is ${sizeInMb} MB.`,
      true
    );
    return;
  }

  let attachmentPath = null;

  try {
    setButtonLoading(submitButton, true, "Submit request", "Submitting...");

    if (file) {
      try {
        attachmentPath = await uploadAttachment(file);
      } catch (error) {
        const details = error?.message ? ` (${error.message})` : "";
        throw new Error(`Unable to upload attachment \"${file.name}\"${details}`);
      }
    }

    let createdRequest = null;
    try {
      createdRequest = await createServiceRequest({
        title,
        category,
        description,
        status: "pending_approval",
        notify_by_email: notifyByEmail,
        attachment_paths: attachmentPath ? [attachmentPath] : [],
      });
    } catch (error) {
      if (attachmentPath) {
        try {
          await supabase.storage.from("service-files").remove([attachmentPath]);
        } catch (cleanupError) {
          console.warn("Attachment cleanup failed after request insert error.", cleanupError);
        }
      }
      throw new Error(error.message || "Unable to create request record.");
    }

    // Only notify when the client opted in (and the function respects request + profile flags).
    const newRequestId = createdRequest?.id || createdRequest?.request?.id;
    if (newRequestId && notifyByEmail) {
      try {
        const { error: notifyError } = await supabase.functions.invoke("notify-new-submission", {
          body: { request_id: newRequestId },
        });
        if (notifyError) console.warn("notify-new-submission failed:", notifyError);
      } catch (notifyErr) {
        console.warn("notify-new-submission failed:", notifyErr);
      }
    }

    elements.ticketForm.reset();
    if (elements.ticketNotifyByEmail) {
      elements.ticketNotifyByEmail.checked = state.requestNotifyByEmailDefault;
    }
    setFeedback(
      elements.ticketFeedback,
      notifyByEmail
        ? "Request submitted. Email confirmation will be sent if your account allows email alerts. Find it under Active Requests below."
        : "Request submitted (portal only — no email). Scroll to Active Requests below to track it — look for the newest ticket at the top.",
    );
    await loadRequests();
    // Scroll to the new ticket so portal-only users always find it
    window.setTimeout(() => {
      const feed = document.getElementById("request-feed") || document.getElementById("service-tracker-list");
      feed?.scrollIntoView({ behavior: "smooth", block: "start" });
      const firstCard = document.querySelector(".request-item, .request-card, [data-request-id]");
      if (firstCard?.classList) {
        firstCard.classList.add("is-just-submitted");
        window.setTimeout(() => firstCard.classList.remove("is-just-submitted"), 5000);
      }
    }, 250);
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

  try {
    setButtonLoading(submitButton, true, "Save profile", "Saving...");

    await upsertProfile(state.currentUser.id, {
      full_name: String(formData.get("full_name") || "").trim() || null,
      username: String(formData.get("username") || "").trim() || null,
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
  if (elements.accountSummaryNewsletter) {
    elements.accountSummaryNewsletter.textContent = subscription?.subscribed ? "Subscribed" : "Not subscribed";
  }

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
  const subscription = await getNewsletterSubscription(
    state.currentUser.id,
    state.currentUser.email || null
  );
  renderNewsletterState(subscription);
}

async function toggleNewsletter(subscribed) {
  const now = Date.now();
  if (state.newsletterToggleInFlight || now - state.lastNewsletterToggleAt < 700) {
    return;
  }

  state.newsletterToggleInFlight = true;
  state.lastNewsletterToggleAt = now;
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
    state.newsletterToggleInFlight = false;
    if (elements.newsletterSubscribeButton) {
      elements.newsletterSubscribeButton.disabled = false;
    }

    if (elements.newsletterUnsubscribeButton) {
      elements.newsletterUnsubscribeButton.disabled = false;
    }
  }
}

async function handleSaveNote() {
  if (!elements.notesInput) return;

  const value = elements.notesInput.value.trim();
  if (!value) {
    setFeedback(elements.notesFeedback, "Write a note before saving.", true);
    return;
  }

  try {
    setButtonLoading(elements.notesSaveButton, true, "Save note", "Saving...");

    if (state.notesStorageMode === "cloud" && state.currentUser) {
      const createdNote = await createDashboardNote(state.currentUser.id, value);
      setNotesState(
        [
          {
            id: createdNote.id,
            text: createdNote.body,
            created_at: createdNote.created_at,
          },
          ...state.notes,
        ],
        "cloud"
      );
      renderNotes();
      setFeedback(elements.notesFeedback, "Note saved to your portal account.");
    } else {
      saveNoteLocally(value);
      renderNotes();
      setFeedback(elements.notesFeedback, "Note saved in this browser.");
    }

    elements.notesInput.value = "";
  } catch (error) {
    console.warn("Cloud note save failed, switching to local notes.", error);
    saveNoteLocally(value);
    renderNotes();
    elements.notesInput.value = "";
    setFeedback(
      elements.notesFeedback,
      "Online notes are unavailable right now. Your note was saved in this browser instead.",
      true
    );
  } finally {
    setButtonLoading(elements.notesSaveButton, false, "Save note");
  }
}

async function handleDeleteNote(noteId) {
  if (!noteId) return;

  try {
    if (state.notesStorageMode === "cloud") {
      await deleteDashboardNoteRecord(noteId);
      setNotesState(
        state.notes.filter((note) => note.id !== noteId),
        "cloud"
      );
    } else {
      deleteNoteLocally(noteId);
    }

    renderNotes();
    setFeedback(elements.notesFeedback, "Note removed.");
  } catch (error) {
    console.warn("Cloud note delete failed, switching to local notes.", error);
    deleteNoteLocally(noteId);
    renderNotes();
    setFeedback(
      elements.notesFeedback,
      "Online notes are unavailable right now. The note was removed from this browser only.",
      true
    );
  }
}

async function handleClearNotes() {
  if (!state.notes.length) {
    setFeedback(elements.notesFeedback, "There are no notes to clear.", true);
    return;
  }

  try {
    setButtonLoading(elements.notesClearButton, true, "Clear all", "Clearing...");

    if (state.notesStorageMode === "cloud" && state.currentUser) {
      await clearDashboardNotes(state.currentUser.id);
      setNotesState([], "cloud");
    } else {
      clearNotesLocally();
    }

    renderNotes();
    setFeedback(elements.notesFeedback, "All saved notes cleared.");
  } catch (error) {
    console.warn("Cloud note clear failed, switching to local notes.", error);
    clearNotesLocally();
    renderNotes();
    setFeedback(
      elements.notesFeedback,
      "Online notes are unavailable right now. Local notes were cleared in this browser only.",
      true
    );
  } finally {
    setButtonLoading(elements.notesClearButton, false, "Clear all");
  }
}

function setActiveSidebarLink(sectionId) {
  if (!sectionId || !elements.sidebarLinks.length) return;

  elements.sidebarLinks.forEach((link) => {
    link.classList.toggle("is-active", link.getAttribute("href") === `#${sectionId}`);
  });
}

function applyRequestPreset(button) {
  if (!button) return;

  const category = button.dataset.requestCategory || "";
  const title = button.dataset.requestTitle || "";
  const description = button.dataset.requestDescription || "";

  if (category && elements.ticketCategory) {
    elements.ticketCategory.value = category;
  }

  if (title && elements.ticketTitle && !elements.ticketTitle.value.trim()) {
    elements.ticketTitle.value = title;
  }

  if (description && elements.ticketDescription && !elements.ticketDescription.value.trim()) {
    elements.ticketDescription.value = description;
  }

  const requestSection = document.getElementById("new-request");
  requestSection?.scrollIntoView({ behavior: "smooth", block: "start" });
  setActiveSidebarLink("new-request");

  window.setTimeout(() => {
    if (!elements.ticketTitle) return;
    elements.ticketTitle.focus({ preventScroll: true });
    elements.ticketTitle.select();
  }, 220);
}

function bindSectionNavigation() {
  if (!elements.sidebarLinks.length) return;

  elements.sidebarLinks.forEach((link) => {
    link.addEventListener("click", () => {
      const targetId = link.getAttribute("href")?.slice(1);
      if (targetId) {
        setActiveSidebarLink(targetId);
      }
    });
  });

  if (!("IntersectionObserver" in window)) {
    return;
  }

  const sections = elements.sidebarLinks
    .map((link) => document.querySelector(link.getAttribute("href")))
    .filter(Boolean);

  if (!sections.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      const visibleEntry = entries
        .filter((entry) => entry.isIntersecting)
        .sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0];

      if (visibleEntry?.target?.id) {
        setActiveSidebarLink(visibleEntry.target.id);
      }
    },
    {
      threshold: [0.25, 0.5, 0.7],
      rootMargin: "-24% 0px -58% 0px",
    }
  );

  sections.forEach((section) => observer.observe(section));
}

function bindEvents() {
  elements.ticketForm?.addEventListener("submit", handleTicketSubmit);
  elements.profileForm?.addEventListener("submit", handleProfileSave);
  bindSectionNavigation();

  elements.requestPresetButtons.forEach((button) => {
    button.addEventListener("click", () => {
      applyRequestPreset(button);
    });
  });

  elements.newsletterSubscribeButton?.addEventListener("click", () => {
    toggleNewsletter(true);
  });

  elements.newsletterUnsubscribeButton?.addEventListener("click", () => {
    toggleNewsletter(false);
  });

  elements.historyToggleBtn?.addEventListener("click", () => {
    const isCollapsed = elements.historyCardBody?.classList.toggle("collapsed");
    if (elements.historyToggleBtn) {
      elements.historyToggleBtn.textContent = isCollapsed ? "Show history" : "Hide history";
      elements.historyToggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
    }
  });

  document.querySelectorAll('a[href="#request-history"]').forEach((link) => {
    link.addEventListener("click", () => {
      elements.historyCardBody?.classList.remove("collapsed");
      if (elements.historyToggleBtn) {
        elements.historyToggleBtn.textContent = "Hide history";
        elements.historyToggleBtn.setAttribute("aria-expanded", "true");
      }
    });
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

  document.addEventListener("click", (event) => {
    const button = event.target.closest(".request-record-upload-btn");
    if (!(button instanceof HTMLButtonElement)) return;
    const input = button.parentElement?.querySelector(".request-record-input");
    if (input instanceof HTMLInputElement) {
      input.click();
    }
  });

  document.addEventListener("change", (event) => {
    const input = event.target instanceof Element ? event.target.closest(".request-record-input") : null;
    if (!(input instanceof HTMLInputElement)) return;
    handleCopyrightRecordUpload(input);
  });

  elements.logoutButton?.addEventListener("click", async () => {
    await signOut();
    showLogoutMessage();
    setTimeout(() => {
      window.location.href = "/";
    }, 500);
  });

  elements.dashboardFeedbackToggle?.addEventListener("click", () => {
    const panel = elements.dashboardFeedbackForm;
    if (!panel) return;

    const nextState = !panel.classList.contains("active");
    panel.classList.toggle("active", nextState);
    elements.dashboardFeedbackToggle.setAttribute("aria-expanded", nextState ? "true" : "false");

    if (nextState) {
      elements.dashboardFeedbackMessage?.focus();
    }
  });

  document.addEventListener("click", (event) => {
    const panel = elements.dashboardFeedbackForm;
    const toggle = elements.dashboardFeedbackToggle;
    if (!panel || !toggle || !panel.classList.contains("active")) return;

    const clickedInsidePanel = panel.contains(event.target);
    const clickedToggle = toggle.contains(event.target);
    if (!clickedInsidePanel && !clickedToggle) {
      panel.classList.remove("active");
      toggle.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const panel = elements.dashboardFeedbackForm;
    const toggle = elements.dashboardFeedbackToggle;
    if (!panel || !panel.classList.contains("active")) return;
    panel.classList.remove("active");
    toggle?.setAttribute("aria-expanded", "false");
    toggle?.focus();
  });

  elements.dashboardFeedbackMessage?.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      elements.dashboardFeedbackForm?.requestSubmit();
    }
  });

  elements.dashboardFeedbackForm?.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!elements.dashboardFeedbackForm || !elements.dashboardFeedbackMessage) return;

    const message = elements.dashboardFeedbackMessage.value.trim();
    if (!message) {
      setDashboardFeedback("Please write your feedback before sending.", true);
      return;
    }

    setDashboardFeedback("Sending...");
    setButtonLoading(elements.dashboardFeedbackSubmit, true, "Send feedback", "Sending...");

    try {
      const formData = new FormData(elements.dashboardFeedbackForm);
      await window.MaxcrenFeedback.submitFeedback({
        kind: formData.get("kind"),
        message,
        source: "Dashboard feedback",
        page: "/dashboard",
      });

      elements.dashboardFeedbackForm.reset();
      const kindField = elements.dashboardFeedbackForm.querySelector('input[name="kind"]');
      if (kindField) kindField.value = "issue";
      window.MaxcrenFeedback?.initKindPickers?.(elements.dashboardFeedbackForm);
      setDashboardFeedback("Thanks for the feedback.");

      setTimeout(() => {
        elements.dashboardFeedbackForm?.classList.remove("active");
        elements.dashboardFeedbackToggle?.setAttribute("aria-expanded", "false");
        setDashboardFeedback("");
      }, 1000);
    } catch (error) {
      setDashboardFeedback(error.message || "Unable to send feedback right now.", true);
    } finally {
      setButtonLoading(elements.dashboardFeedbackSubmit, false, "Send feedback");
    }
  });

  // Banner close functionality
  const devBanner = document.getElementById("dev-banner");
  const devBannerClose = document.querySelector(".dev-banner-close");
  if (devBanner && devBannerClose) {
    devBannerClose.addEventListener("click", () => {
      devBanner.style.display = "none";
    });
  }
}

async function init() {
  syncShortcutHints();
  bindEvents();

  // Never leave the dashboard stuck on an invisible/pending shell
  const revealShell = () => {
    document.body.classList.remove("dashboard-auth-pending");
    document.body.classList.add("dashboard-auth-ready");
    document.querySelector(".page-shell")?.classList.add("auth-visible");
  };
  const safetyReveal = window.setTimeout(() => {
    if (document.body.classList.contains("dashboard-auth-pending")) {
      revealShell();
      setFeedback(
        elements.historyFeedback,
        "Dashboard is taking longer than expected. Try a hard refresh if requests do not appear.",
        true,
      );
    }
  }, 12000);

  let session = null;
  try {
    session = await Promise.race([
      requireAuth("/auth"),
      new Promise((_, reject) => {
        window.setTimeout(() => reject(new Error("Auth check timed out")), 10000);
      }),
    ]);
  } catch (authErr) {
    window.clearTimeout(safetyReveal);
    revealShell();
    setFeedback(
      elements.historyFeedback,
      authErr?.message || "Unable to verify your session. Sign in again if the page looks empty.",
      true,
    );
    return;
  }

  window.clearTimeout(safetyReveal);
  if (!session) return;

  // Reveal main content only after auth is confirmed
  revealShell();
  state.currentUser = session.user;

  // Link any guest submissions that used this verified email
  try {
    await supabase.rpc("claim_guest_service_requests");
  } catch (claimErr) {
    console.warn("claim_guest_service_requests:", claimErr?.message || claimErr);
  }

  try {
    if (sessionStorage.getItem('signup:referral-failed')) {
      sessionStorage.removeItem('signup:referral-failed');
      setFeedback(elements.profileFeedback, "Your referral code could not be applied automatically. Contact support to have it credited.", false);
    }
  } catch { /* ignore */ }

  setNotesState([], "cloud");
  renderNotes();

  const role = await getAppRole();
  if (elements.adminLink && role === "admin") {
    elements.adminLink.style.display = "inline-flex";
  }

  const results = await Promise.allSettled([
    loadProfile(),
    loadSubscriptionSnapshot(),
    loadRequests(),
    refreshNewsletterState(),
    loadNotes(),
  ]);

  if (results[0].status === "rejected") {
    setFeedback(elements.profileFeedback, results[0].reason?.message || "Unable to load profile.", true);
  }

  if (results[1].status === "rejected") {
    setFeedback(
      elements.ticketFeedback,
      results[1].reason?.message || "Unable to verify subscription benefits right now.",
      true,
    );
  }

  if (results[2].status === "rejected") {
    setFeedback(elements.historyFeedback, results[2].reason?.message || "Unable to load requests.", true);
  }

  if (results[3].status === "rejected") {
    setFeedback(
      elements.newsletterFeedback,
      results[3].reason?.message || "Unable to load newsletter status.",
      true
    );
  }

  if (results[4].status === "rejected") {
    setFeedback(elements.notesFeedback, results[4].reason?.message || "Unable to load notes.", true);
  }

  maybeApplyPresetFromUrl();
  updatePendingPaymentBanner();
  consumeDashboardSuccessFlash();
  maybeShowReferralPrompt();
}

/**
 * Show a clear confirmation when redirected from a successful public form submit
 * (e.g. Project Bundle → /dashboard?success=submitted). Without this, users often
 * think login "reloaded" the page and nothing was saved.
 */
function showDashboardFlash(message, options = {}) {
  const { tone = "success", scrollToNewest = false } = options;
  const banner = document.getElementById("dashboard-flash-banner");
  const copyEl = document.getElementById("dashboard-flash-banner-copy");
  const dismissBtn = document.getElementById("dashboard-flash-banner-dismiss");
  if (banner && copyEl) {
    copyEl.textContent = message;
    banner.hidden = false;
    banner.classList.add("is-visible");
    if (tone === "warn") {
      banner.style.background = "linear-gradient(90deg, rgba(249,191,75,0.16), rgba(255,45,85,0.08))";
      banner.style.borderBottomColor = "rgba(249,191,75,0.4)";
      banner.style.color = "#ffe29e";
    } else {
      banner.style.background = "";
      banner.style.borderBottomColor = "";
      banner.style.color = "";
    }
    dismissBtn?.addEventListener(
      "click",
      () => {
        banner.hidden = true;
        banner.classList.remove("is-visible");
      },
      { once: true },
    );
  } else {
    setFeedback(elements.historyFeedback, message, tone === "warn");
  }

  if (scrollToNewest) {
    const newest = (state.requests || [])[0];
    if (newest?.id) {
      window.setTimeout(() => {
        const card =
          document.querySelector(`[data-request-id="${newest.id}"]`)
          || document.getElementById("request-feed")
          || document.getElementById("service-tracker-list");
        card?.scrollIntoView({ behavior: "smooth", block: "start" });
        if (card?.classList) {
          card.classList.add("is-just-submitted");
          window.setTimeout(() => card.classList.remove("is-just-submitted"), 4000);
        }
      }, 300);
    }
  }
}

function consumeDashboardSuccessFlash() {
  const params = new URLSearchParams(window.location.search);
  const successKey = String(params.get("success") || "").trim().toLowerCase();

  if (successKey) {
    params.delete("success");
    const nextUrl = `${window.location.pathname}${params.toString() ? `?${params}` : ""}${window.location.hash || ""}`;
    window.history.replaceState({}, "", nextUrl);

    const messages = {
      submitted:
        "Your project brief was received. It is listed below under Pending approval — we will review the scope and follow up.",
      "mixing-submitted":
        "Payment received and your mixing/mastering request is in. Track progress in Active Requests below.",
      "copyright-submitted":
        "Copyright registration payment received. Your filing request is listed below.",
    };

    showDashboardFlash(
      messages[successKey]
        || "Your request was submitted successfully. You can track it in Active Requests below.",
      { scrollToNewest: true },
    );
    try {
      sessionStorage.removeItem("maxcren-last-submit-attempt-v1");
    } catch {
      /* ignore */
    }
    return;
  }

  // Incomplete guest submit after login: warn so "I reloaded and nothing happened" is explained
  try {
    const raw = sessionStorage.getItem("maxcren-last-submit-attempt-v1");
    if (!raw) return;
    const attempt = JSON.parse(raw);
    const phase = String(attempt?.phase || "");
    const ageMs = attempt?.at ? Date.now() - new Date(attempt.at).getTime() : Infinity;
    if (!Number.isFinite(ageMs) || ageMs > 2 * 60 * 60 * 1000) return; // only last 2 hours

    if (phase === "succeeded") return;

    const unfinished = [
      "awaiting_auth",
      "auth_cancelled",
      "authenticated_continuing",
      "uploading",
      "creating_request",
      "failed",
      "failed_no_files",
      "failed_validation",
    ].includes(phase);

    if (!unfinished) return;

    const detail = attempt?.error
      ? ` Last error: ${String(attempt.error).slice(0, 160)}`
      : "";
    showDashboardFlash(
      `Your last project submit did not finish (status: ${phase.replace(/_/g, " ")}). Nothing was saved to Active Requests yet — open Mixing / Mastering, re-select your audio files if needed, and submit again while signed in.${detail}`,
      { tone: "warn" },
    );
  } catch {
    /* ignore */
  }
}

function maybeShowReferralPrompt() {
  const completed = (state.requests || []).some((r) => r.status === "completed");
  if (!completed) return;
  try {
    if (sessionStorage.getItem("maxcren:referral-prompted")) return;
    sessionStorage.setItem("maxcren:referral-prompted", "1");
  } catch {
    // ignore
  }
  const host = document.querySelector(".profile-strip") || document.querySelector(".page-shell");
  if (!host || document.getElementById("referral-nudge")) return;
  const nudge = document.createElement("div");
  nudge.id = "referral-nudge";
  nudge.style.cssText = "margin:0.75rem 1.25rem 0;padding:0.85rem 1rem;border-radius:12px;border:1px solid rgba(124,106,255,0.3);background:rgba(124,106,255,0.1);color:var(--text);font-size:0.9rem;display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;justify-content:space-between;";
  nudge.innerHTML = `<span>Finished a release? Share Maxcren and earn <strong>20% on their first service</strong>.</span>
    <a href="/account-settings#referrals" style="padding:0.45rem 0.9rem;border-radius:999px;background:#7c6aff;color:#fff;text-decoration:none;font-weight:700;font-size:0.84rem;">Open referral link</a>`;
  host.parentNode?.insertBefore(nudge, host.nextSibling);
}

function updatePendingPaymentBanner() {
  const banner = document.getElementById("payment-pending-banner");
  const copy = document.getElementById("payment-pending-banner-copy");
  const link = document.getElementById("payment-pending-banner-link");
  if (!banner || !copy || !link) return;

  // Only show for drafts still inside the 48h hold — expired rows must not keep nagging.
  const pending = (state.requests || []).filter((r) => isPaymentHoldActive(r));
  if (!pending.length) {
    banner.classList.remove("is-visible");
    banner.hidden = true;
    return;
  }

  // Prefer the draft that expires soonest
  pending.sort((a, b) => {
    const aT = a.payment_expires_at ? new Date(a.payment_expires_at).getTime() : Number.MAX_SAFE_INTEGER;
    const bT = b.payment_expires_at ? new Date(b.payment_expires_at).getTime() : Number.MAX_SAFE_INTEGER;
    return aT - bT;
  });

  const first = pending[0];
  const expiresAt = first.payment_expires_at ? new Date(first.payment_expires_at) : null;
  const hoursLeft = expiresAt && !Number.isNaN(expiresAt.getTime())
    ? Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / (60 * 60 * 1000)))
    : null;
  const title = first.title || "your request";
  const more = pending.length > 1 ? ` (+${pending.length - 1} more)` : "";
  copy.textContent = hoursLeft != null
    ? `Payment pending for “${title}”${more}. Hold window: about ${hoursLeft} hour${hoursLeft === 1 ? "" : "s"} left (48-hour max).`
    : `Payment pending for “${title}”${more}. Complete payment to keep this request in the queue.`;
  link.href = `/payment?request_id=${encodeURIComponent(first.id)}`;
  link.textContent = pending.length > 1 ? "Pay now" : "Complete payment";
  try {
    sessionStorage.setItem("maxcren_pending_payment_request_id", String(first.id));
  } catch {
    /* ignore */
  }
  banner.hidden = false;
  banner.classList.add("is-visible");
}

init().catch((error) => {
  setFeedback(elements.historyFeedback, error.message || "Unable to load dashboard.", true);
});