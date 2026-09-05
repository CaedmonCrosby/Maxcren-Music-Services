/**
 * Admin inbox: list threads, open, reply, compose, archive.
 */
import { supabase } from "../supabase-client.js?v=20260905a";
import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "../scroll-lock.js";
import { renderFeedbackMessage } from "../error-reporting.js";
import { showUndoToast } from "../undo-toast.js";
import { escapeHtml } from "../html-escape.js";

const SELECT_COLS = "id, direction, thread_key, resend_email_id, message_id, in_reply_to, from_address, to_address, subject, body_text, attachments, read_at, archived_at, created_at, opened_at, open_count, opened_by, notification_event_id";

const FROM_CHOICES = [
  { email: "support@maxcren.com", label: "Support — support@maxcren.com" },
  { email: "hello@maxcren.com", label: "Hello — hello@maxcren.com" },
  { email: "admin@maxcren.com", label: "Admin — admin@maxcren.com" },
  { email: "caedmon@maxcren.com", label: "Caedmon — caedmon@maxcren.com" },
];
const FROM_STORAGE_KEY = "maxcren-inbox-from";

let showArchived = false;
let cache = [];

function getSavedFrom() {
  try {
    const stored = localStorage.getItem(FROM_STORAGE_KEY) || "";
    if (FROM_CHOICES.some((c) => c.email === stored)) return stored;
  } catch {
    /* ignore */
  }
  return FROM_CHOICES[0].email;
}

function saveFrom(email) {
  try {
    localStorage.setItem(FROM_STORAGE_KEY, email);
  } catch {
    /* ignore */
  }
}

function extractEmail(raw) {
  const s = String(raw || "").trim();
  const angle = s.match(/<([^>]+)>/);
  return (angle ? angle[1] : s).trim();
}

function parseEmailList(raw) {
  return String(raw || "")
    .split(/[,;\n]+|\s+/)
    .map((part) => extractEmail(part))
    .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
}

function invokeErrorMessage(error, data) {
  if (data?.error) return String(data.error);
  const raw = error?.message || "Could not send.";
  if (/401|unauthorized|jwt/i.test(raw)) {
    return "Your admin session expired. Refresh the page, then send again.";
  }
  if (/failed to fetch|networkerror|cors/i.test(raw)) {
    return "Could not reach the mail server. Check your connection and try again.";
  }
  return raw.includes("non-2xx")
    ? "Send failed. Check the addresses and try again, or tap Report error."
    : raw;
}

function showComposeStatus(el, message, { isError = false, reportContext = null } = {}) {
  if (!el) return;
  el.style.display = message ? "block" : "none";
  el.style.color = isError ? "#fca5a5" : "#6ee7b7";
  renderFeedbackMessage(el, message, {
    isError,
    reportable: isError ? true : false,
    source: "Admin inbox",
    reportContext,
  });
}

function formatWhen(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return String(iso);
  }
}

function extractVerificationCode(text) {
  const s = String(text || "");
  const labeled = s.match(/(?:verification code|sign-in code|your code is|code is)[^\d]{0,24}(\d{6})\b/i);
  if (labeled) return labeled[1];
  if (/maxcren|two-factor|2fa|verification/i.test(s)) {
    const loose = s.match(/\b(\d{6})\b/);
    return loose ? loose[1] : "";
  }
  return "";
}

function previewText(text, max = 90) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s) return "(no body)";
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function outboundOpenBadge(msg, { compact = false } = {}) {
  if (msg?.direction !== "out") return "";
  const openedAt = msg.opened_at;
  const openedBy = Array.isArray(msg.opened_by) ? msg.opened_by : [];
  const recipients = parseEmailList(msg.to_address);
  if (!openedAt && !openedBy.length) {
    return `<span title="The recipient has not opened this email yet. Some inboxes hide tracking pixels." style="display:inline-block;margin-top:${compact ? "4px" : "6px"};font-size:0.72rem;color:#94a3b8;border:1px solid rgba(148,163,184,0.35);border-radius:999px;padding:2px 8px;">Not opened</span>`;
  }
  const names = openedBy
    .map((item) => extractEmail(item?.email || item))
    .filter(Boolean);
  const count = Number(msg.open_count || openedBy.length || 1);
  const who = names.length ? names.join(", ") : "recipient";
  const times = count > 1 ? ` · ${count} times` : "";
  const label = compact
    ? `Opened${times}`
    : `Opened${names.length ? ` by ${who}` : ""}${recipients.length > 1 && names.length ? ` (${names.length} of ${recipients.length})` : ""}${times} · ${formatWhen(openedAt)}`;
  return `<span title="${escapeHtml(`Opened ${formatWhen(openedAt)}${names.length ? ` by ${who}` : ""}`)}" style="display:inline-block;margin-top:${compact ? "4px" : "6px"};font-size:0.72rem;color:#6ee7b7;border:1px solid rgba(52,211,153,0.4);border-radius:999px;padding:2px 8px;">${escapeHtml(label)}</span>`;
}

function setInboxStatus(message, isError = false) {
  const el = document.getElementById("inbox-status");
  if (!el) return;
  el.style.color = isError ? "#fca5a5" : "";
  if (!isError) {
    el.textContent = message || "";
    return;
  }
  renderFeedbackMessage(el, message, {
    isError: true,
    reportable: true,
    source: "Admin inbox",
  });
}

function groupThreads(rows) {
  const map = new Map();
  (rows || []).forEach((row) => {
    const key = row.thread_key || `solo:${row.id}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  });
  const threads = [];
  map.forEach((messages, threadKey) => {
    messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const latest = messages[messages.length - 1];
    const inbound = messages.filter((m) => m.direction === "in");
    const unread = inbound.some((m) => !m.read_at);
    const archived = messages.every((m) => m.archived_at);
    const counterpart = latest.direction === "out" ? latest.to_address : latest.from_address;
    threads.push({
      threadKey,
      messages,
      latest,
      unread,
      archived,
      counterpart,
      subject: latest.subject || messages.find((m) => m.subject)?.subject || "(no subject)",
    });
  });
  threads.sort((a, b) => new Date(b.latest.created_at) - new Date(a.latest.created_at));
  return threads;
}

function renderInbox() {
  const body = document.getElementById("inbox-body");
  if (!body) return;

  const threads = groupThreads(cache).filter((t) => showArchived || !t.archived);
  body.innerHTML = "";

  if (!threads.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "muted";
    cell.textContent = showArchived
      ? "No archived conversations."
      : "No mail yet. New messages to @maxcren.com show up here.";
    row.appendChild(cell);
    body.appendChild(row);
    return;
  }

  threads.forEach((thread) => {
    const row = document.createElement("tr");
    row.style.cursor = "pointer";
    if (thread.unread) {
      row.style.background = "rgba(56,189,248,0.07)";
    }

    const unreadCell = document.createElement("td");
    unreadCell.style.width = "12px";
    unreadCell.innerHTML = thread.unread
      ? `<span title="Unread" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#38bdf8;"></span>`
      : "";

    const who = document.createElement("td");
    who.innerHTML = `<strong style="color:${thread.unread ? "#e2e8f0" : "inherit"};">${escapeHtml(thread.counterpart || "—")}</strong>
      <div style="font-size:0.75rem;color:#94a3b8;">${thread.messages.length} message${thread.messages.length === 1 ? "" : "s"}</div>`;

    const sub = document.createElement("td");
    sub.innerHTML = `<div style="font-weight:${thread.unread ? 700 : 500};">${escapeHtml(thread.subject)}</div>
      <div style="font-size:0.78rem;color:#94a3b8;">${escapeHtml(previewText(thread.latest.body_text))}</div>`;

    const when = document.createElement("td");
    when.style.whiteSpace = "nowrap";
    when.innerHTML = `${escapeHtml(formatWhen(thread.latest.created_at))}${
      thread.latest.direction === "out" ? `<div>${outboundOpenBadge(thread.latest, { compact: true })}</div>` : ""
    }`;

    const action = document.createElement("td");
    action.style.whiteSpace = "nowrap";
    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "text-button";
    openBtn.style.color = "#7dd3fc";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      openThread(thread);
    });
    action.append(openBtn);

    row.addEventListener("click", () => openThread(thread));
    row.append(unreadCell, who, sub, when, action);
    body.appendChild(row);
  });
}

function isInboundNotification(item) {
  const p = item?.payload && typeof item.payload === "object" ? item.payload : {};
  const kind = String(p.kind || p.type || "").toLowerCase();
  if (kind === "inbound_email") return true;
  if (String(p.source || "").toLowerCase() === "resend-webhook") return true;
  return typeof p.message === "string" && /^inbound from\b/i.test(p.message.trim());
}

function notificationToMessage(item) {
  const p = item.payload || {};
  const emailId = String(p.email_id || "").trim();
  const messageId = String(p.message_id || "").trim();
  const threadKey = (messageId.replace(/^<|>$/g, "").toLowerCase())
    || (emailId ? `resend:${emailId}` : `notif:${item.id}`);
  return {
    id: item.id ? `notif-${item.id}` : `notif-x`,
    notification_id: item.id,
    direction: "in",
    thread_key: threadKey,
    resend_email_id: emailId || null,
    message_id: messageId || null,
    in_reply_to: p.in_reply_to || null,
    from_address: p.from || p.email || "unknown",
    to_address: p.to || "support@maxcren.com",
    subject: p.subject || p.title || "(no subject)",
    body_text: p.body_text || p.preview || "",
    attachments: Array.isArray(p.attachments) ? p.attachments : [],
    read_at: p.read_at || null,
    archived_at: p.archived_at || null,
    opened_at: p.opened_at || null,
    open_count: p.open_count || 0,
    opened_by: Array.isArray(p.opened_by) ? p.opened_by : [],
    created_at: p.resend_created_at || item.sent_at,
    _virtual: true,
  };
}

function mergeInboxRows(stored, notifications) {
  const rows = [...(stored || [])];
  const seen = new Set(
    rows.map((r) => String(r.resend_email_id || "").trim()).filter(Boolean),
  );
  (notifications || []).filter(isInboundNotification).forEach((item) => {
    const mapped = notificationToMessage(item);
    if (mapped.resend_email_id && seen.has(mapped.resend_email_id)) return;
    if (mapped.resend_email_id) seen.add(mapped.resend_email_id);
    rows.push(mapped);
  });
  return rows;
}

async function loadInbox() {
  const body = document.getElementById("inbox-body");
  if (!body) return;
  setInboxStatus("Loading…");
  try {
    const [storedRes, notifRes] = await Promise.all([
      supabase
        .from("inbox_messages")
        .select(SELECT_COLS)
        .order("created_at", { ascending: false })
        .limit(250)
        .then(async (first) => {
          if (first.error && /opened_at|open_count|opened_by/i.test(first.error.message || "")) {
            return supabase
              .from("inbox_messages")
              .select("id, direction, thread_key, resend_email_id, message_id, in_reply_to, from_address, to_address, subject, body_text, attachments, read_at, archived_at, created_at")
              .order("created_at", { ascending: false })
              .limit(250);
          }
          return first;
        }),
      supabase
        .from("notification_events")
        .select("id, payload, sent_at")
        .eq("channel", "feedback")
        .order("sent_at", { ascending: false })
        .limit(100),
    ]);
    if (storedRes.error && !/schema cache|does not exist|inbox_messages/i.test(storedRes.error.message || "")) {
      throw storedRes.error;
    }
    cache = mergeInboxRows(storedRes.data || [], notifRes.data || []);
    renderInbox();
    const unread = groupThreads(cache).filter((t) => t.unread && !t.archived).length;
    setInboxStatus(unread ? `${unread} unread conversation${unread === 1 ? "" : "s"}.` : "Caught up.");
  } catch (err) {
    cache = [];
    renderInbox();
    setInboxStatus(err?.message || "Inbox failed to load.", true);
  }
}

async function markThreadRead(threadKey) {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("inbox_messages")
    .update({ read_at: now })
    .eq("thread_key", threadKey)
    .eq("direction", "in")
    .is("read_at", null);
  if (!error) {
    cache = cache.map((row) => (
      row.thread_key === threadKey && row.direction === "in" && !row.read_at
        ? { ...row, read_at: now }
        : row
    ));
  }
}

async function setThreadArchived(threadKey, archived) {
  const stamp = archived ? new Date().toISOString() : null;
  const { error } = await supabase
    .from("inbox_messages")
    .update({ archived_at: stamp })
    .eq("thread_key", threadKey);
  if (error) throw error;
  cache = cache.map((row) => (
    row.thread_key === threadKey ? { ...row, archived_at: stamp } : row
  ));
}

async function deleteThread(thread) {
  const threadKey = thread?.threadKey || thread?.thread_key;
  const messages = thread?.messages || cache.filter((row) => row.thread_key === threadKey);
  const storedIds = messages
    .map((row) => row.id)
    .filter((id) => Number.isFinite(Number(id)));
  const notificationIds = messages
    .map((row) => row.notification_id || row.notification_event_id)
    .filter((id) => Number.isFinite(Number(id)));
  const emailIds = messages
    .map((row) => String(row.resend_email_id || "").trim())
    .filter(Boolean);

  if (storedIds.length) {
    const { error } = await supabase.from("inbox_messages").delete().in("id", storedIds);
    if (error) throw error;
  }
  if (threadKey) {
    const { error } = await supabase.from("inbox_messages").delete().eq("thread_key", threadKey);
    if (error && !/permission|rls|policy/i.test(error.message || "")) {
      throw error;
    }
  }
  if (notificationIds.length) {
    await supabase.from("notification_events").delete().in("id", notificationIds);
  }
  if (emailIds.length) {
    const { data: notifs } = await supabase
      .from("notification_events")
      .select("id, payload")
      .eq("channel", "feedback")
      .limit(200);
    const extraIds = (notifs || [])
      .filter((item) => emailIds.includes(String(item.payload?.email_id || "").trim()))
      .map((item) => item.id);
    if (extraIds.length) {
      await supabase.from("notification_events").delete().in("id", extraIds);
    }
  }

  cache = cache.filter((row) => {
    if (threadKey && row.thread_key === threadKey) return false;
    if (storedIds.includes(row.id)) return false;
    if (emailIds.includes(String(row.resend_email_id || "").trim())) return false;
    return true;
  });
}

function closeOverlay(overlay) {
  overlay?.remove();
  unlockBodyScroll();
}

function openCompose({ to = "", subject = "", parent = null, threadKey = "", inReplyTo = "" } = {}) {
  document.getElementById("inbox-compose-modal")?.remove();

  const overlay = document.createElement("div");
  overlay.id = "inbox-compose-modal";
  overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:10020;display:flex;align-items:flex-start;justify-content:center;padding:max(16px,4vh) 16px 24px;overflow-y:auto;";

  const box = document.createElement("div");
  box.setAttribute("data-maxcren-scroll", "");
  box.style.cssText = "background:#1e293b;border:1px solid rgba(255,255,255,0.12);border-radius:14px;max-width:640px;width:100%;padding:22px;color:#e2e8f0;";

  const title = parent ? "Reply" : "Write email";
  const savedFrom = getSavedFrom();
  const fromOptions = FROM_CHOICES.map((choice) => (
    `<option value="${escapeHtml(choice.email)}"${choice.email === savedFrom ? " selected" : ""}>${escapeHtml(choice.label)}</option>`
  )).join("");
  const sendHint = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || "")
    ? "⌘ + Return to send · Esc to close"
    : "Ctrl + Enter to send · Esc to close";
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
      <h3 style="margin:0;font-size:1.05rem;color:#7dd3fc;">${escapeHtml(title)}</h3>
      <button type="button" id="inbox-compose-close" aria-label="Close" style="background:transparent;border:none;color:#94a3b8;font-size:1.2rem;cursor:pointer;">✕</button>
    </div>
    <p style="margin:0 0 12px;font-size:0.8rem;color:#94a3b8;">Replies to this address come back to Inbox.</p>
    <label style="display:grid;gap:4px;font-size:0.75rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;">From
      <select id="inbox-compose-from" style="width:100%;box-sizing:border-box;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.25);color:#e2e8f0;padding:8px 10px;font:inherit;font-size:0.9rem;font-weight:500;text-transform:none;letter-spacing:normal;">${fromOptions}</select>
    </label>
    <label style="display:grid;gap:4px;font-size:0.75rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;">To
      <input id="inbox-compose-to" type="text" value="${escapeHtml(to)}" ${parent ? "readonly" : ""} placeholder="name@email.com, another@email.com" style="width:100%;box-sizing:border-box;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.25);color:#e2e8f0;padding:8px 10px;font:inherit;font-size:0.9rem;font-weight:500;text-transform:none;letter-spacing:normal;" />
    </label>
    <label style="display:grid;gap:4px;font-size:0.75rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;">Subject
      <input id="inbox-compose-subject" type="text" value="${escapeHtml(subject)}" style="width:100%;box-sizing:border-box;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.25);color:#e2e8f0;padding:8px 10px;font:inherit;font-size:0.9rem;font-weight:500;text-transform:none;letter-spacing:normal;" />
    </label>
    <label style="display:grid;gap:4px;font-size:0.75rem;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:10px;">Message
      <textarea id="inbox-compose-body" rows="8" style="width:100%;box-sizing:border-box;border-radius:8px;border:1px solid rgba(255,255,255,0.14);background:rgba(0,0,0,0.25);color:#e2e8f0;padding:8px 10px;font:inherit;font-size:0.9rem;font-weight:500;resize:vertical;text-transform:none;letter-spacing:normal;"></textarea>
    </label>
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
      <button type="button" id="inbox-compose-send" class="button" style="min-height:40px;">Send</button>
      <span style="font-size:0.75rem;color:#64748b;">${sendHint}</span>
      <span id="inbox-compose-status" role="status" style="font-size:0.82rem;color:#94a3b8;"></span>
    </div>
  `;

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  lockBodyScroll();
  trapOverlayScroll(overlay);

  const close = () => {
    document.removeEventListener("keydown", onKey);
    closeOverlay(overlay);
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };
  document.addEventListener("keydown", onKey);
  box.querySelector("#inbox-compose-close")?.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });

  const status = box.querySelector("#inbox-compose-status");
  const sendBtn = box.querySelector("#inbox-compose-send");
  box.querySelector("#inbox-compose-body")?.focus();

  async function sendMail() {
    const toVal = String(box.querySelector("#inbox-compose-to")?.value || "").trim();
    const toList = parseEmailList(toVal);
    const subjectVal = String(box.querySelector("#inbox-compose-subject")?.value || "").trim();
    const bodyVal = String(box.querySelector("#inbox-compose-body")?.value || "").trim();
    const fromVal = String(box.querySelector("#inbox-compose-from")?.value || "").trim();
    if (!toList.length || !bodyVal) {
      showComposeStatus(status, toList.length ? "Write a message before sending." : "Add at least one valid To address (comma-separated if more than one).", { isError: true, reportContext: { to: toVal } });
      return;
    }
    sendBtn.disabled = true;
    sendBtn.textContent = "Sending…";
    showComposeStatus(status, "Sending via Resend…", { isError: false });
    try {
      saveFrom(fromVal);
      const { data, error } = await supabase.functions.invoke("reply-inbox-email", {
        body: {
          from: fromVal,
          to: toList,
          subject: subjectVal,
          body_text: bodyVal,
          parent_id: parent && !parent._virtual ? parent.id : null,
          thread_key: threadKey || parent?.thread_key || "",
          in_reply_to: inReplyTo || parent?.message_id || "",
        },
      });
      if (data?.ok === false) throw new Error(data.error || "Send failed.");
      if (error) throw new Error(invokeErrorMessage(error, data));
      showComposeStatus(status, "Sent.", { isError: false });
      await loadInbox();
      window.setTimeout(close, 500);
    } catch (err) {
      showComposeStatus(status, err?.message || "Could not send.", {
        isError: true,
        reportContext: {
          action: "inbox_send",
          from: fromVal,
          to: toList.join(", "),
          subject: subjectVal,
        },
      });
      sendBtn.disabled = false;
      sendBtn.textContent = "Send";
    }
  }

  sendBtn?.addEventListener("click", () => {
    void sendMail();
  });
  box.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void sendMail();
    }
  });
}

function openThread(thread) {
  document.getElementById("inbox-thread-modal")?.remove();
  void markThreadRead(thread.threadKey).then(() => renderInbox());

  const overlay = document.createElement("div");
  overlay.id = "inbox-thread-modal";
  overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:10010;display:flex;align-items:flex-start;justify-content:center;padding:max(16px,4vh) 16px 24px;overflow-y:auto;";

  const box = document.createElement("div");
  box.setAttribute("data-maxcren-scroll", "");
  box.style.cssText = "background:#1e293b;border:1px solid rgba(255,255,255,0.12);border-radius:14px;max-width:720px;width:100%;max-height:calc(100vh - 4vh - 40px);overflow-y:auto;padding:22px;color:#e2e8f0;overscroll-behavior:contain;";

  const messagesHtml = thread.messages.map((msg) => {
    const mine = msg.direction === "out";
    const atts = Array.isArray(msg.attachments) && msg.attachments.length
      ? `<div style="margin-top:8px;font-size:0.78rem;color:#94a3b8;">Attachments: ${escapeHtml(msg.attachments.map((a) => a?.filename || a?.name || "file").join(", "))}</div>`
      : "";
    const code = extractVerificationCode(msg.body_text);
    const copy = code
      ? `<div style="margin-top:8px;"><button type="button" class="button ghost inbox-copy-code" data-code="${escapeHtml(code)}">Copy code</button></div>`
      : "";
    return `<article style="margin:0 0 12px;padding:12px 14px;border-radius:12px;border:1px solid ${mine ? "rgba(52,211,153,0.28)" : "rgba(255,255,255,0.08)"};background:${mine ? "rgba(16,185,129,0.08)" : "rgba(0,0,0,0.22)"};">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px;">
        <strong style="font-size:0.86rem;">${escapeHtml(mine ? `You (${extractEmail(msg.from_address) || "support@maxcren.com"})` : msg.from_address)}</strong>
        <span style="font-size:0.75rem;color:#94a3b8;">${escapeHtml(formatWhen(msg.created_at))}</span>
      </div>
      <pre style="margin:0;white-space:pre-wrap;word-break:break-word;font:inherit;font-size:0.88rem;line-height:1.5;">${escapeHtml(msg.body_text || "(no body)")}</pre>
      ${copy}
      ${mine ? outboundOpenBadge(msg) : ""}
      ${atts}
    </article>`;
  }).join("");

  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:12px;">
      <div>
        <h3 style="margin:0;font-size:1.05rem;color:#7dd3fc;">${escapeHtml(thread.subject)}</h3>
        <p style="margin:4px 0 0;font-size:0.8rem;color:#94a3b8;">${escapeHtml(thread.counterpart)}</p>
      </div>
      <button type="button" id="inbox-thread-close" aria-label="Close" style="background:transparent;border:none;color:#94a3b8;font-size:1.2rem;cursor:pointer;">✕</button>
    </div>
    <div>${messagesHtml}</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">
      <button type="button" id="inbox-thread-reply" class="button">Reply</button>
      <button type="button" id="inbox-thread-archive" class="button ghost">${thread.archived ? "Move back to inbox" : "Archive"}</button>
      <button type="button" id="inbox-thread-delete" class="button ghost" style="color:#fca5a5;border-color:rgba(248,113,113,0.35);">Delete</button>
    </div>
    <p id="inbox-thread-status" role="status" style="margin:10px 0 0;font-size:0.82rem;color:#94a3b8;"></p>
  `;

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  lockBodyScroll();
  trapOverlayScroll(overlay);

  const close = () => {
    document.removeEventListener("keydown", onKey);
    closeOverlay(overlay);
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };
  document.addEventListener("keydown", onKey);
  box.querySelector("#inbox-thread-close")?.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });

  const lastInbound = [...thread.messages].reverse().find((m) => m.direction === "in") || thread.latest;
  box.querySelectorAll(".inbox-copy-code").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const code = String(btn.dataset.code || "");
      if (!code) return;
      const original = btn.textContent;
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = "Copied";
      } catch {
        btn.textContent = "Select and copy";
      }
      window.setTimeout(() => {
        btn.textContent = original;
      }, 1600);
    });
  });

  box.querySelector("#inbox-thread-reply")?.addEventListener("click", () => {
    close();
    const parent = lastInbound._virtual
      ? null
      : lastInbound;
    openCompose({
      to: extractEmail(lastInbound.from_address),
      subject: /^re\s*:/i.test(thread.subject || "") ? thread.subject : `Re: ${thread.subject || ""}`,
      parent,
      threadKey: thread.threadKey,
      inReplyTo: lastInbound.message_id || "",
    });
  });

  box.querySelector("#inbox-thread-archive")?.addEventListener("click", async () => {
    const status = box.querySelector("#inbox-thread-status");
    const wasArchived = Boolean(thread.archived);
    try {
      await setThreadArchived(thread.threadKey, !wasArchived);
      renderInbox();
      close();
      showUndoToast({
        message: wasArchived ? "Moved back to inbox." : "Conversation archived.",
        onUndo: async () => {
          await setThreadArchived(thread.threadKey, wasArchived);
          await loadInbox();
        },
      });
    } catch (err) {
      if (status) {
        status.style.color = "#fca5a5";
        status.textContent = err?.message || "Could not archive.";
      }
    }
  });

  box.querySelector("#inbox-thread-delete")?.addEventListener("click", async () => {
    const status = box.querySelector("#inbox-thread-status");
    if (!window.confirm("Delete this conversation from the inbox?")) return;
    const snapshot = (thread.messages || []).map((row) => ({ ...row }));
    try {
      await deleteThread(thread);
      renderInbox();
      close();
      showUndoToast({
        message: "Conversation deleted.",
        onUndo: async () => {
          const rows = snapshot
            .filter((row) => !row._virtual)
            .map((row) => {
              const copy = { ...row };
              delete copy.id;
              delete copy._virtual;
              return copy;
            });
          if (rows.length) {
            const { error } = await supabase.from("inbox_messages").insert(rows);
            if (error) throw error;
          }
          await loadInbox();
        },
      });
    } catch (err) {
      if (status) {
        status.style.color = "#fca5a5";
        status.textContent = err?.message || "Could not delete.";
      }
    }
  });
}

export function openInboxForAddresses({ from = "", subject = "", emailId = "" } = {}) {
  const match = cache.find((row) => (
    (emailId && row.resend_email_id === emailId)
    || (from && extractEmail(row.from_address).toLowerCase() === extractEmail(from).toLowerCase()
      && String(row.subject || "") === String(subject || ""))
  ));
  if (match) {
    const thread = groupThreads(cache).find((t) => t.threadKey === match.thread_key);
    if (thread) {
      openThread(thread);
      return;
    }
  }
  openCompose({ to: extractEmail(from), subject: subject ? `Re: ${subject.replace(/^re\s*:/i, "").trim()}` : "" });
}

export function initAdminInbox() {
  const composeBtn = document.getElementById("inbox-compose-btn");
  const archivedToggle = document.getElementById("inbox-show-archived");
  composeBtn?.addEventListener("click", () => openCompose({}));
  archivedToggle?.addEventListener("change", () => {
    showArchived = Boolean(archivedToggle.checked);
    renderInbox();
  });
  return loadInbox();
}

export { loadInbox };
