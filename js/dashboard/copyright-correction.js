/**
 * Client copyright rejection / correction flow (modal-first).
 */
import { supabase } from "../supabase-client.js";
import {
  getDescriptionFieldValue,
  upsertDescriptionFields,
} from "../request-benefits.js";
import { openUiModal } from "../ui-modal.js";

const CORRECTION_EXTENSIONS = new Set([
  ".pdf", ".png", ".jpg", ".jpeg", ".webp",
  ".wav", ".mp3", ".aiff", ".aif", ".flac", ".zip", ".doc", ".docx", ".txt",
]);

export function isCopyrightRequest(request) {
  return String(request?.category || "").trim().toLowerCase() === "copyright";
}

export function needsCopyrightCorrection(request) {
  if (!request) return false;
  const rejected = request.status === "rejected" || request.status === "uncorrectable";
  if (!rejected) return false;
  return isCopyrightRequest(request)
    || Boolean(String(request.rejection_reason || "").trim())
    || Boolean(request.rejection_date);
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

function getFileExtension(fileName) {
  const normalizedName = String(fileName || "").trim().toLowerCase();
  const extensionIndex = normalizedName.lastIndexOf(".");
  return extensionIndex >= 0 ? normalizedName.slice(extensionIndex) : "";
}

function validateCorrectionFile(file, maxBytes) {
  if (!file) {
    throw new Error("Choose a file to upload, or leave the file field empty and only send a note.");
  }
  if (file.size > maxBytes) {
    throw new Error("Each file must be 50 MB or smaller.");
  }
  const extension = getFileExtension(file.name);
  if (!CORRECTION_EXTENSIONS.has(extension)) {
    throw new Error("Use PDF, image, audio (WAV/MP3/AIFF/FLAC), ZIP, or Word/text for corrections.");
  }
}

/**
 * @param {object} request
 * @param {{ onSubmit: Function }} handlers
 */
export function buildCopyrightRejectionPanel(request, handlers = {}) {
  if (!request || (request.status !== "rejected" && request.status !== "uncorrectable")) {
    return null;
  }
  // Allow non-copyright if rejection fields present (older rows)
  if (!isCopyrightRequest(request) && !request.rejection_reason && !request.rejection_date) {
    return null;
  }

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
    submitBtn.addEventListener("click", () => {
      if (typeof handlers.onSubmit === "function") {
        handlers.onSubmit(request, { fileInput, notesEl, submitBtn, panel });
      }
    });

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

/**
 * Slim top banner: list of rejected filings with Fix buttons (form is modal-only).
 */
export function renderCopyrightActionBanner(requests, {
  sectionEl,
  listEl,
  introEl,
  getStatusLabel,
  onFix,
} = {}) {
  if (!sectionEl || !listEl) return;

  const needingAction = (requests || []).filter(needsCopyrightCorrection);
  listEl.innerHTML = "";
  if (!needingAction.length) {
    sectionEl.hidden = true;
    return;
  }

  sectionEl.hidden = false;
  if (introEl) {
    introEl.textContent = needingAction.length === 1
      ? "The Copyright Office rejected a filing. Tap Fix this filing to send corrections."
      : `${needingAction.length} copyright filings need your attention.`;
  }

  needingAction.forEach((request) => {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;flex-wrap:wrap;gap:0.65rem;align-items:center;justify-content:space-between;padding:0.75rem 0;border-top:1px solid rgba(248,113,113,0.2);";
    if (!listEl.children.length) row.style.borderTop = "none";

    const left = document.createElement("div");
    left.style.cssText = "display:grid;gap:0.2rem;min-width:0;";
    const title = document.createElement("strong");
    title.style.cssText = "font-size:0.95rem;color:#fff;";
    title.textContent = request.title || `Copyright request #${request.id}`;
    const meta = document.createElement("span");
    meta.style.cssText = "font-size:0.8rem;color:#fca5a5;";
    meta.textContent = `#${request.id} · ${getStatusLabel?.(request.status) || request.status}`;
    left.append(title, meta);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = request.status === "uncorrectable" ? "View details" : "Fix this filing";
    btn.style.cssText = "min-height:40px;padding:0.45rem 1rem;border-radius:999px;border:none;cursor:pointer;font-weight:750;font-size:0.88rem;color:#0a0a0a;background:linear-gradient(90deg,#fca5a5,#f87171);";
    btn.addEventListener("click", () => onFix?.(request));

    row.append(left, btn);
    listEl.appendChild(row);
  });
}

export function openCopyrightCorrectionModal(request, handlers = {}) {
  if (!request) return null;

  document.getElementById("copyright-correction-modal")?.remove();

  const { body, close } = openUiModal({
    id: "copyright-correction-modal",
    title: request.status === "uncorrectable" ? "Refund details" : "Fix this copyright filing",
    subtitle: `${request.title || "Copyright request"} · #${request.id}`,
    maxWidth: "560px",
  });

  // Red tint for copyright cards
  const card = body.parentElement;
  if (card) {
    card.style.borderColor = "rgba(248,113,113,0.35)";
  }

  const panel = buildCopyrightRejectionPanel(request, {
    onSubmit: (req, ui) => handlers.onSubmit?.(req, { ...ui, closeModal: close }),
  });
  if (panel) {
    panel.id = `copyright-correction-modal-panel-${request.id}`;
    panel.style.marginTop = "0";
    panel.style.background = "rgba(127,29,29,0.28)";
    body.appendChild(panel);
  } else {
    const empty = document.createElement("p");
    empty.style.cssText = "margin:0;color:#fca5a5;";
    empty.textContent = "This request cannot be corrected here. Email support@maxcren.com with your request number.";
    body.appendChild(empty);
  }

  window.setTimeout(() => {
    body.querySelector(".copyright-correction-notes")?.focus();
  }, 50);

  return { close };
}

/**
 * Submit correction note (+ optional file). Pure data path; UI callbacks via deps.
 */
export async function submitCopyrightCorrection(request, {
  notes,
  file = null,
  currentUser,
  getAttachmentPaths,
  uploadAttachment,
  maxBytes = 50 * 1024 * 1024,
}) {
  if (!currentUser?.id || !request?.id) {
    throw new Error("Not signed in.");
  }
  const noteText = String(notes || "").trim();
  if (!noteText) {
    throw new Error("Please describe what you fixed (even a short note helps us refile correctly).");
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session) {
    throw new Error("Your sign-in expired. Refresh the page, sign in again, then submit.");
  }

  let nextAttachmentPaths = typeof getAttachmentPaths === "function"
    ? getAttachmentPaths(request)
    : [];
  if (file) {
    validateCorrectionFile(file, maxBytes);
    if (typeof uploadAttachment !== "function") {
      throw new Error("Upload is not available.");
    }
    const attachmentPath = await uploadAttachment(file, {
      subdirectory: `copyright-corrections/${request.id}`,
      preserveFileName: true,
    });
    nextAttachmentPaths = [...nextAttachmentPaths, attachmentPath];
  }

  const stamp = new Date().toISOString();
  const nextDescription = upsertDescriptionFields(request.description || "", {
    "Latest correction notes": noteText,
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
    .eq("user_id", currentUser.id)
    .select("id, description, attachment_paths, status, updated_at")
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new Error(
      "Save did not go through (no row updated). Refresh, confirm you are signed in as the account that owns this request, and try again.",
    );
  }

  return {
    ...data,
    description: data.description || nextDescription,
    attachment_paths: data.attachment_paths || nextAttachmentPaths,
    status: data.status || "resubmitted",
  };
}

export function createFixFilingButton(request, { onClick } = {}) {
  const fixBtn = document.createElement("button");
  fixBtn.type = "button";
  fixBtn.className = "request-action-btn copyright-fix-filing-btn";
  fixBtn.style.cssText = "color:#0a0a0a;font-weight:750;background:linear-gradient(90deg,#fca5a5,#f87171);border:none;border-radius:999px;padding:0.45rem 0.95rem;cursor:pointer;";
  fixBtn.textContent = request.status === "uncorrectable"
    ? "View refund details"
    : "Fix this filing";
  fixBtn.addEventListener("click", () => onClick?.(request));
  return fixBtn;
}
