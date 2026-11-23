import { createServiceRequest, getSession, supabase } from "./supabase-client.js?v=20261026b";
import { ensureSessionWithModal } from "./auth-gate-modal.js?v=20261025a";

const MAX_ATTACHMENT_SIZE_BYTES = 500 * 1024 * 1024;
const WARN_SIZE_BYTES = 100 * 1024 * 1024; // Warn at 100MB

function t(key, fallback, vars) {
  return window.i18n?.t(key, fallback, vars) || fallback;
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 MB";
  }

  const sizeInMb = bytes / (1024 * 1024);
  if (sizeInMb >= 1024) {
    return `${(sizeInMb / 1024).toFixed(2)} GB`;
  }
  if (sizeInMb >= 100) {
    return `${sizeInMb.toFixed(0)} MB`;
  }
  return `${sizeInMb.toFixed(1)} MB`;
}

function getFileIdentity(file) {
  return [file?.name || "", file?.size || 0, file?.lastModified || 0].join("::");
}

function mergeFiles(existingFiles, incomingFiles) {
  const mergedFiles = [...existingFiles];
  const seenFileKeys = new Set(existingFiles.map((file) => getFileIdentity(file)));

  for (const file of incomingFiles) {
    const fileKey = getFileIdentity(file);
    if (seenFileKeys.has(fileKey)) {
      continue;
    }

    mergedFiles.push(file);
    seenFileKeys.add(fileKey);
  }

  return mergedFiles;
}

function syncInputFiles(input, files) {
  if (typeof DataTransfer === "undefined") {
    return false;
  }

  try {
    const transfer = new DataTransfer();
    for (const file of files) {
      transfer.items.add(file);
    }
    input.files = transfer.files;
    return true;
  } catch {
    return false;
  }
}

function ensureSelectedFilesPanel(fileInput) {
  const parent = fileInput.parentNode;
  if (!parent) {
    return null;
  }

  let panel = parent.querySelector(".selected-files-panel");
  if (panel) {
    return {
      panel,
      summary: panel.querySelector(".selected-files-summary"),
      list: panel.querySelector(".selected-files-list"),
      clearButton: panel.querySelector(".selected-files-clear"),
    };
  }

  panel = document.createElement("div");
  panel.className = "selected-files-panel";
  panel.hidden = true;
  panel.style.cssText = [
    "margin-top: 0.85rem",
    "padding: 0.9rem 1rem",
    "border: 1px solid rgba(255, 255, 255, 0.08)",
    "border-radius: 16px",
    "background: rgba(255, 255, 255, 0.03)",
  ].join("; ");

  const summary = document.createElement("div");
  summary.className = "selected-files-summary";
  summary.style.cssText = "font-size: 0.92rem; color: #e0e0e0; margin-bottom: 0.65rem;";

  const list = document.createElement("ul");
  list.className = "selected-files-list";
  list.style.cssText = [
    "list-style: none",
    "margin: 0",
    "padding: 0",
    "display: grid",
    "gap: 0.45rem",
    "max-height: 180px",
    "overflow-y: auto",
  ].join("; ");

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "selected-files-clear";
  clearButton.textContent = "Clear selection";
  clearButton.style.cssText = [
    "margin-top: 0.8rem",
    "padding: 0.55rem 0.85rem",
    "border: 1px solid rgba(255, 255, 255, 0.14)",
    "border-radius: 999px",
    "background: transparent",
    "color: #e0e0e0",
    "cursor: pointer",
    "font-size: 0.85rem",
  ].join("; ");

  panel.append(summary, list, clearButton);

  const smallHints = Array.from(parent.querySelectorAll("small"));
  const anchor = smallHints[smallHints.length - 1];
  if (anchor?.nextSibling) {
    parent.insertBefore(panel, anchor.nextSibling);
  } else {
    parent.appendChild(panel);
  }

  return { panel, summary, list, clearButton };
}

function renderSelectedFiles(fileInput, files, onClear, onRemove) {
  const elements = ensureSelectedFilesPanel(fileInput);
  if (!elements) {
    return;
  }

  const { panel, summary, list, clearButton } = elements;
  const totalSize = files.reduce((sum, file) => sum + (file?.size || 0), 0);

  list.replaceChildren();
  clearButton.onclick = onClear;

  if (files.length === 0) {
    summary.textContent = "";
    panel.hidden = true;
    return;
  }

  summary.textContent = `${files.length} ${files.length === 1 ? "file" : "files"} selected (${formatFileSize(totalSize)} total). Reopen the picker to add more files if needed.`;

  files.forEach((file, index) => {
    const item = document.createElement("li");
    item.style.cssText = [
      "display: flex",
      "justify-content: space-between",
      "gap: 0.75rem",
      "align-items: center",
      "padding: 0.45rem 0.55rem",
      "border-radius: 8px",
      "background: rgba(255, 255, 255, 0.025)",
      "font-size: 0.88rem",
      "color: #e0e0e0",
    ].join("; ");

    const name = document.createElement("span");
    name.textContent = file.name;
    name.style.cssText = "min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    const size = document.createElement("span");
    size.textContent = formatFileSize(file.size || 0);
    size.style.cssText = "flex-shrink: 0; color: #a0a0a0;";

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "\u00d7";
    removeBtn.setAttribute("aria-label", `Remove ${file.name}`);
    removeBtn.style.cssText = [
      "background: none",
      "border: none",
      "color: var(--accent-red, #ff2d55)",
      "cursor: pointer",
      "font-size: 1.15rem",
      "line-height: 1",
      "padding: 0 0 0 0.4rem",
      "flex-shrink: 0",
      "opacity: 0.8",
    ].join("; ");
    removeBtn.addEventListener("mouseover", () => { removeBtn.style.opacity = "1"; });
    removeBtn.addEventListener("mouseout", () => { removeBtn.style.opacity = "0.8"; });
    if (onRemove) {
      removeBtn.addEventListener("click", () => onRemove(index));
    } else {
      removeBtn.hidden = true;
    }

    item.append(name, size, removeBtn);
    list.appendChild(item);
  });

  panel.hidden = false;
}

const SIXTEEN_BIT_NOTE = "These are 16-bit, and we can use them. 24-bit or 32-bit float is better if you still have the session.";

function syncQualityNote(form, validation) {
  const note = form.querySelector("#mix-quality-note");
  if (!note) return;
  const show = validation.errors.length === 0 && validation.warnings.includes(SIXTEEN_BIT_NOTE);
  note.hidden = !show;
  note.textContent = show ? SIXTEEN_BIT_NOTE : "";
}

function renderValidationMessage(form, fileInput, validation) {
  const existingMsg = form.querySelector(".file-validation-msg");
  if (existingMsg) {
    existingMsg.remove();
  }

  syncQualityNote(form, validation);

  const otherWarnings = validation.warnings.filter((msg) => msg !== SIXTEEN_BIT_NOTE);
  const showSixteenBit = validation.errors.length === 0 && validation.warnings.includes(SIXTEEN_BIT_NOTE);
  if (validation.errors.length === 0 && otherWarnings.length === 0 && !showSixteenBit) {
    return;
  }

  const msgDiv = document.createElement("div");
  msgDiv.className = "file-validation-msg";
  msgDiv.style.cssText = "margin-top: 1rem; padding: 1rem; border-radius: 8px; font-size: 0.95rem; line-height: 1.45;";

  if (validation.errors.length > 0) {
    msgDiv.style.background = "rgba(255, 45, 85, 0.1)";
    msgDiv.style.border = "1px solid var(--accent-red)";
    msgDiv.style.color = "#ffc9d0";
    for (const msg of validation.errors) {
      const line = document.createElement("p");
      line.textContent = msg;
      line.style.margin = "0 0 0.4rem";
      msgDiv.appendChild(line);
    }
  } else if (otherWarnings.length > 0) {
    msgDiv.style.background = "rgba(249, 191, 75, 0.12)";
    msgDiv.style.border = "1px solid rgba(249, 191, 75, 0.45)";
    msgDiv.style.color = "#ffe29e";
    for (const msg of otherWarnings) {
      const line = document.createElement("p");
      line.textContent = msg;
      line.style.margin = "0 0 0.4rem";
      msgDiv.appendChild(line);
    }
  } else {
    msgDiv.style.background = "rgba(249, 191, 75, 0.12)";
    msgDiv.style.border = "1px solid rgba(249, 191, 75, 0.45)";
    msgDiv.style.color = "#ffe29e";
  }

  if (showSixteenBit) {
    const line = document.createElement("p");
    line.textContent = SIXTEEN_BIT_NOTE;
    line.style.margin = "0";
    msgDiv.appendChild(line);
  }

  fileInput.parentNode?.appendChild(msgDiv);
}

function mergeCustomFileValidation(fileInput, validation) {
  const mergedValidation = {
    valid: Boolean(validation?.valid),
    warnings: Array.isArray(validation?.warnings) ? [...validation.warnings] : [],
    errors: Array.isArray(validation?.errors) ? [...validation.errors] : [],
  };

  const customMessage = String(fileInput?.validationMessage || "").trim();
  if (customMessage && !mergedValidation.errors.includes(customMessage)) {
    mergedValidation.errors.unshift(customMessage);
  }

  mergedValidation.valid = mergedValidation.errors.length === 0;
  return mergedValidation;
}

function getAcceptedFileRules(acceptValue = "") {
  return String(acceptValue)
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .map((rule) => {
      if (rule.startsWith(".")) {
        return { kind: "extension", value: rule, label: rule };
      }

      if (rule.endsWith("/*")) {
        return {
          kind: "mime-prefix",
          value: rule.slice(0, -1),
          label: rule,
        };
      }

      return { kind: "mime", value: rule, label: rule };
    });
}

function matchesAcceptedFileRule(file, rule) {
  const fileName = String(file?.name || "").toLowerCase();
  const fileType = String(file?.type || "").toLowerCase();

  if (rule.kind === "extension") {
    return fileName.endsWith(rule.value);
  }

  if (rule.kind === "mime-prefix") {
    return fileType.startsWith(rule.value);
  }

  return fileType === rule.value;
}

function buildNextPath() {
  const pathname = window.location.pathname || "/";
  let normalizedPath = pathname === "/"
    ? "/"
    : pathname.replace(/\/+$/, "").replace(/\.html$/i, "");

  if (!normalizedPath || normalizedPath === "/index") {
    normalizedPath = "/";
  }

  // Prefer returning to the submission form anchor when present.
  let hash = window.location.hash || "";
  if (!hash && document.querySelector('form[name="mixing-mastering-submission"]')) {
    hash = "#submission-form";
  }

  return `${normalizedPath}${window.location.search || ""}${hash}`;
}

const AUTH_FORM_DRAFT_PREFIX = "maxcren-auth-form-draft-v1:";

function formDraftKey(form) {
  const name = form?.getAttribute("name") || form?.id || "form";
  const path = (window.location.pathname || "/").replace(/\/+$/, "").replace(/\.html$/i, "") || "/";
  return `${AUTH_FORM_DRAFT_PREFIX}${path}:${name}`;
}

/** Snapshot all non-file fields so login redirect does not wipe a filled brief. */
function saveAuthFormDraft(form, extra = {}) {
  if (!form) return;
  const fields = {};
  form.querySelectorAll("input, select, textarea").forEach((el) => {
    const key = el.name || el.id;
    if (!key || el.type === "file" || el.type === "password") return;
    if (el.type === "checkbox") {
      fields[key] = el.checked;
      return;
    }
    if (el.type === "radio") {
      if (el.checked) fields[key] = el.value;
      return;
    }
    fields[key] = el.value;
  });

  // Multi-checkbox groups like format[] need array form
  const multi = {};
  form.querySelectorAll('input[type="checkbox"][name$="[]"]').forEach((el) => {
    const key = el.name;
    if (!multi[key]) multi[key] = [];
    if (el.checked) multi[key].push(el.value);
  });
  Object.assign(fields, multi);

  const draft = {
    saved_at: new Date().toISOString(),
    fields,
    extra: extra && typeof extra === "object" ? extra : {},
    file_names: (() => {
      const fileInput = form.querySelector('input[type="file"]');
      if (!fileInput?.files?.length) return [];
      return Array.from(fileInput.files).map((f) => f.name);
    })(),
  };

  try {
    sessionStorage.setItem(formDraftKey(form), JSON.stringify(draft));
  } catch (err) {
    console.warn("Unable to save form draft before login.", err?.message || err);
  }
}

function loadAuthFormDraft(form) {
  if (!form) return null;
  try {
    const raw = sessionStorage.getItem(formDraftKey(form));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.fields || typeof parsed.fields !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearAuthFormDraft(form) {
  if (!form) return;
  try {
    sessionStorage.removeItem(formDraftKey(form));
  } catch {
    /* ignore */
  }
}

function applyAuthFormDraft(form, draft) {
  if (!form || !draft?.fields) return { applied: 0, fileNames: [] };
  let applied = 0;
  Object.entries(draft.fields).forEach(([key, value]) => {
    if (value == null) return;

    if (Array.isArray(value)) {
      const boxes = form.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(key)}"]`);
      boxes.forEach((box) => {
        const next = value.includes(box.value);
        if (box.checked !== next) {
          box.checked = next;
          applied += 1;
          box.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
      return;
    }

    const el = form.elements?.namedItem?.(key)
      || form.querySelector(`[name="${CSS.escape(key)}"]`)
      || document.getElementById(key);
    if (!el || el.type === "file") return;

    if (el instanceof RadioNodeList) {
      const radio = form.querySelector(`input[type="radio"][name="${CSS.escape(key)}"][value="${CSS.escape(String(value))}"]`);
      if (radio && !radio.checked) {
        radio.checked = true;
        applied += 1;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return;
    }

    if (el.type === "checkbox") {
      const next = value === true || value === "true" || value === "1" || value === el.value;
      if (el.checked !== next) {
        el.checked = next;
        applied += 1;
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return;
    }

    if (String(el.value) !== String(value)) {
      el.value = String(value);
      applied += 1;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });

  return {
    applied,
    fileNames: Array.isArray(draft.file_names) ? draft.file_names : [],
    extra: draft.extra || {},
  };
}

function showDraftRestoredNotice(form, fileNames) {
  let el = form.querySelector(".form-draft-restored");
  if (!el) {
    el = document.createElement("div");
    el.className = "form-draft-restored";
    el.setAttribute("role", "status");
    el.style.cssText = [
      "margin:0 0 1rem",
      "padding:0.85rem 1rem",
      "border-radius:8px",
      "border:1px solid rgba(249,191,75,0.45)",
      "background:rgba(249,191,75,0.12)",
      "color:#ffe29e",
      "font-size:0.92rem",
      "line-height:1.55",
    ].join(";");
    form.insertBefore(el, form.firstChild);
  }
  const fileNote = fileNames.length
    ? ` Your brief was NOT submitted yet. Browsers clear file uploads after a full-page sign-in — re-select these ${fileNames.length} file${fileNames.length === 1 ? "" : "s"} then click submit again: ${fileNames.slice(0, 10).join(", ")}${fileNames.length > 10 ? "…" : ""}.`
    : " Your brief was NOT submitted yet. Re-select your audio files, then click submit again.";
  el.innerHTML = `<strong style="display:block;margin-bottom:0.35rem;color:#fff;">Sign-in restored your form — finish submit</strong>${fileNote}`;
}

function ensureSubmitStatusPanel(form) {
  let el = form.querySelector(".form-submit-status");
  if (el) return el;
  el = document.createElement("div");
  el.className = "form-submit-status";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.hidden = true;
  el.style.cssText = [
    "margin:0 0 1rem",
    "padding:0.85rem 1rem",
    "border-radius:16px",
    "border:1px solid rgba(88,208,255,0.35)",
    "background:rgba(88,208,255,0.1)",
    "color:#e0e0e0",
    "font-size:0.92rem",
    "line-height:1.5",
    "display:none",
  ].join(";");
  form.insertBefore(el, form.firstChild);
  return el;
}

function showSubmitStatusPanel(form, message, tone = "info") {
  const el = ensureSubmitStatusPanel(form);
  if (!message) {
    el.hidden = true;
    el.style.display = "none";
    el.textContent = "";
    return;
  }
  const colors = {
    info: { border: "rgba(88,208,255,0.35)", bg: "rgba(88,208,255,0.1)", color: "#e0e0e0" },
    success: { border: "rgba(0,255,157,0.35)", bg: "rgba(0,255,157,0.1)", color: "#e0e0e0" },
    error: { border: "rgba(255,80,100,0.4)", bg: "rgba(255,80,100,0.12)", color: "#e0e0e0" },
    warn: { border: "rgba(249,191,75,0.45)", bg: "rgba(249,191,75,0.12)", color: "#ffe29e" },
  };
  const palette = colors[tone] || colors.info;
  el.style.borderColor = palette.border;
  el.style.background = palette.bg;
  el.style.color = palette.color;
  el.hidden = false;
  el.style.display = "block";
  el.textContent = message;
  el.style.whiteSpace = "pre-line";
}

const LAST_SUBMIT_ATTEMPT_KEY = "maxcren-last-submit-attempt-v1";

function recordSubmitAttempt(payload) {
  try {
    sessionStorage.setItem(
      LAST_SUBMIT_ATTEMPT_KEY,
      JSON.stringify({
        at: new Date().toISOString(),
        ...payload,
      }),
    );
  } catch {
    /* ignore */
  }
}

function readLastSubmitAttempt() {
  try {
    const raw = sessionStorage.getItem(LAST_SUBMIT_ATTEMPT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function setSubmitState(form, isSubmitting, statusText = "Creating portal request...") {
  const submitButton = form.querySelector('button[type="submit"]');
  if (!submitButton) return;

  if (!submitButton.dataset.originalText) {
    submitButton.dataset.originalText = submitButton.textContent || "Submit";
  }

  submitButton.disabled = isSubmitting;
  submitButton.textContent = isSubmitting
    ? statusText
    : submitButton.dataset.originalText;

  if (isSubmitting) {
    showSubmitStatusPanel(form, statusText, "info");
  } else {
    // Keep error panels; clear neutral progress when idle
    const status = form.querySelector(".form-submit-status");
    if (status && !status.dataset.stickyError) {
      showSubmitStatusPanel(form, "");
    }
  }
}

function setSubmitStatus(form, statusText, tone = "info") {
  const submitButton = form.querySelector('button[type="submit"]');
  if (submitButton && statusText) {
    submitButton.disabled = true;
    submitButton.textContent = statusText;
  }
  if (statusText) {
    const status = form.querySelector(".form-submit-status");
    if (status) delete status.dataset.stickyError;
    showSubmitStatusPanel(form, statusText, tone);
  }
}

async function createPortalRequest(payload) {
  return await createServiceRequest(payload);
}

function validateFiles(files, acceptValue = "") {
  if (!files || files.length === 0) {
    return { valid: true, warnings: [], errors: [] };
  }

  let totalSize = 0;
  const warnings = [];
  const errors = [];
  const acceptedFileRules = getAcceptedFileRules(acceptValue);
  const acceptedFileLabel = acceptedFileRules.map((rule) => rule.label).join(", ");

  for (const file of files) {
    totalSize += file.size;

    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      const maxSizeMb = (MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024)).toFixed(0);
      errors.push(`File "${file.name}" exceeds ${maxSizeMb} MB limit.`);
    } else if (file.size > WARN_SIZE_BYTES) {
      const fileSizeMb = (file.size / (1024 * 1024)).toFixed(1);
      warnings.push(`File "${file.name}" is ${fileSizeMb} MB - large files may take longer to upload.`);
    }

    if (
      acceptedFileRules.length > 0 &&
      !acceptedFileRules.some((rule) => matchesAcceptedFileRule(file, rule))
    ) {
      errors.push(
        `File "${file.name}" does not match the expected file types (${acceptedFileLabel}).`
      );
    }
  }

  if (files.length > 1 && totalSize > MAX_ATTACHMENT_SIZE_BYTES) {
    warnings.push(
      `Combined file size is ${formatFileSize(totalSize)}. Larger uploads may take longer to finish.`
    );
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors
  };
}

function mergeValidationResults(...validations) {
  const warnings = [];
  const errors = [];

  for (const validation of validations) {
    for (const warning of validation?.warnings || []) {
      if (!warnings.includes(warning)) {
        warnings.push(warning);
      }
    }

    for (const error of validation?.errors || []) {
      if (!errors.includes(error)) {
        errors.push(error);
      }
    }
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors,
  };
}

const MIXING_ALLOWED_EXTENSIONS = new Set([".wav", ".aiff", ".aif", ".aifc"]);
const MIXING_HEADER_READ_BYTES = 256 * 1024;
const MIXING_PEAK_WINDOW_BYTES = 256 * 1024;
const MIXING_PEAK_WINDOW_COUNT = 6;
const MIXING_MIN_SAMPLE_RATE = 44100;
const MIXING_HEADROOM_WARNING_AMPLITUDE = Math.pow(10, -1 / 20);

function getFileExtension(fileName = "") {
  const normalizedName = String(fileName || "").toLowerCase();
  const lastDotIndex = normalizedName.lastIndexOf(".");
  return lastDotIndex >= 0 ? normalizedName.slice(lastDotIndex) : "";
}

function readAscii(view, offset, length) {
  let result = "";
  for (let index = 0; index < length; index += 1) {
    result += String.fromCharCode(view.getUint8(offset + index));
  }
  return result;
}

function alignDown(value, step) {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(step) || step <= 0) {
    return 0;
  }
  return value - (value % step);
}

function readExtendedFloat80(view, offset) {
  const exponentWithSign = view.getUint16(offset, false);
  const sign = (exponentWithSign & 0x8000) !== 0 ? -1 : 1;
  const exponent = exponentWithSign & 0x7fff;
  const hiMantissa = view.getUint32(offset + 2, false);
  const loMantissa = view.getUint32(offset + 6, false);

  if (exponent === 0 && hiMantissa === 0 && loMantissa === 0) {
    return 0;
  }

  const mantissa = Number((BigInt(hiMantissa) << 32n) | BigInt(loMantissa));
  return sign * mantissa * 2 ** (exponent - 16383 - 63);
}

function parseWavHeader(view, fileSize) {
  if (view.byteLength < 12 || readAscii(view, 0, 4) !== "RIFF" || readAscii(view, 8, 4) !== "WAVE") {
    return null;
  }

  let formatCode = null;
  let bitsPerSample = null;
  let channels = null;
  let sampleRate = null;
  let blockAlign = null;
  let dataOffset = null;
  let dataSize = null;

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const chunkDataOffset = offset + 8;

    if (chunkId === "fmt " && chunkDataOffset + chunkSize <= view.byteLength) {
      formatCode = view.getUint16(chunkDataOffset, true);
      channels = view.getUint16(chunkDataOffset + 2, true);
      sampleRate = view.getUint32(chunkDataOffset + 4, true);
      blockAlign = view.getUint16(chunkDataOffset + 12, true);
      bitsPerSample = view.getUint16(chunkDataOffset + 14, true);

      if (formatCode === 0xfffe && chunkSize >= 40) {
        formatCode = view.getUint16(chunkDataOffset + 24, true);
      }
    }

    if (chunkId === "data") {
      dataOffset = chunkDataOffset;
      dataSize = Math.min(chunkSize, Math.max(0, fileSize - chunkDataOffset));
      break;
    }

    offset = chunkDataOffset + chunkSize + (chunkSize % 2);
  }

  if (!formatCode || !bitsPerSample || !channels || !sampleRate || !blockAlign || dataOffset == null || dataSize == null) {
    return null;
  }

  const isFloat = formatCode === 3;
  return {
    container: "WAV",
    channels,
    sampleRate,
    bitsPerSample,
    blockAlign,
    dataOffset,
    dataSize,
    littleEndian: true,
    isFloat,
  };
}

function parseAiffHeader(view, fileSize) {
  if (view.byteLength < 12 || readAscii(view, 0, 4) !== "FORM") {
    return null;
  }

  const formType = readAscii(view, 8, 4);
  if (formType !== "AIFF" && formType !== "AIFC") {
    return null;
  }

  let channels = null;
  let sampleRate = null;
  let bitsPerSample = null;
  let compressionType = formType === "AIFC" ? null : "NONE";
  let dataOffset = null;
  let dataSize = null;

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, false);
    const chunkDataOffset = offset + 8;

    if (chunkId === "COMM" && chunkDataOffset + Math.min(chunkSize, 22) <= view.byteLength) {
      channels = view.getUint16(chunkDataOffset, false);
      bitsPerSample = view.getUint16(chunkDataOffset + 6, false);
      sampleRate = Math.round(readExtendedFloat80(view, chunkDataOffset + 8));

      if (formType === "AIFC" && chunkSize >= 22 && chunkDataOffset + 22 <= view.byteLength) {
        compressionType = readAscii(view, chunkDataOffset + 18, 4);
      }
    }

    if (chunkId === "SSND" && chunkDataOffset + 8 <= view.byteLength) {
      const soundDataOffset = view.getUint32(chunkDataOffset, false);
      const payloadOffset = chunkDataOffset + 8 + soundDataOffset;
      dataOffset = payloadOffset;
      dataSize = Math.max(0, Math.min(fileSize, offset + 8 + chunkSize) - payloadOffset);
      break;
    }

    offset = chunkDataOffset + chunkSize + (chunkSize % 2);
  }

  if (!channels || !sampleRate || !bitsPerSample || dataOffset == null || dataSize == null) {
    return null;
  }

  const normalizedCompression = String(compressionType || "NONE").trim();
  const isFloat = /^(fl32|FL32)$/i.test(normalizedCompression);
  return {
    container: formType === "AIFC" ? "AIFC" : "AIFF",
    channels,
    sampleRate,
    bitsPerSample,
    blockAlign: channels * Math.max(1, Math.ceil(bitsPerSample / 8)),
    dataOffset,
    dataSize,
    littleEndian: false,
    isFloat,
    compressionType: normalizedCompression,
  };
}

async function parseMixingAudioMetadata(file) {
  const headerBuffer = await file.slice(0, Math.min(file.size, MIXING_HEADER_READ_BYTES)).arrayBuffer();
  const view = new DataView(headerBuffer);

  return parseWavHeader(view, file.size) || parseAiffHeader(view, file.size);
}

function buildPeakWindows(metadata) {
  const windowSize = Math.max(metadata.blockAlign, alignDown(MIXING_PEAK_WINDOW_BYTES, metadata.blockAlign));
  const usableDataSize = alignDown(metadata.dataSize, metadata.blockAlign);

  if (usableDataSize <= 0) {
    return [];
  }

  if (usableDataSize <= windowSize) {
    return [{ offset: metadata.dataOffset, size: usableDataSize }];
  }

  const starts = new Set();
  for (let index = 0; index < MIXING_PEAK_WINDOW_COUNT; index += 1) {
    const ratio = MIXING_PEAK_WINDOW_COUNT === 1 ? 0 : index / (MIXING_PEAK_WINDOW_COUNT - 1);
    const startWithinData = alignDown(Math.floor((usableDataSize - windowSize) * ratio), metadata.blockAlign);
    starts.add(metadata.dataOffset + startWithinData);
  }

  return Array.from(starts)
    .sort((left, right) => left - right)
    .map((start) => ({ offset: start, size: windowSize }));
}

function readInt24Sample(view, offset, littleEndian) {
  let value;

  if (littleEndian) {
    value = view.getUint8(offset) | (view.getUint8(offset + 1) << 8) | (view.getUint8(offset + 2) << 16);
  } else {
    value = (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
  }

  if (value & 0x800000) {
    value -= 0x1000000;
  }

  return Math.abs(value / 8388608);
}

function readFloat32Sample(view, offset, littleEndian) {
  return Math.abs(view.getFloat32(offset, littleEndian));
}

async function estimateMixingPeakAmplitude(file, metadata) {
  const bytesPerSample = metadata.isFloat ? 4 : 3;
  let maxAmplitude = 0;

  for (const window of buildPeakWindows(metadata)) {
    const slice = await file.slice(window.offset, window.offset + window.size).arrayBuffer();
    const view = new DataView(slice);

    for (let frameOffset = 0; frameOffset + metadata.blockAlign <= view.byteLength; frameOffset += metadata.blockAlign) {
      for (let channelIndex = 0; channelIndex < metadata.channels; channelIndex += 1) {
        const sampleOffset = frameOffset + channelIndex * bytesPerSample;
        const amplitude = metadata.isFloat
          ? readFloat32Sample(view, sampleOffset, metadata.littleEndian)
          : readInt24Sample(view, sampleOffset, metadata.littleEndian);

        if (!Number.isFinite(amplitude)) {
          return Number.POSITIVE_INFINITY;
        }

        if (amplitude > maxAmplitude) {
          maxAmplitude = amplitude;
        }
      }
    }
  }

  return maxAmplitude;
}

async function analyzeMixingAudioFile(file) {
  const errors = [];
  const warnings = [];
  const extension = getFileExtension(file.name);

  if (!MIXING_ALLOWED_EXTENSIONS.has(extension)) {
    errors.push(`File "${file.name}" must be uploaded as WAV or AIFF.`);
    return { errors, warnings, sampleRate: null };
  }

  const metadata = await parseMixingAudioMetadata(file);
  if (!metadata) {
    errors.push(`File "${file.name}" could not be read as a valid WAV or AIFF file.`);
    return { errors, warnings, sampleRate: null };
  }

  const isPcm16 = metadata.bitsPerSample === 16 && !metadata.isFloat;
  const isPcm24 = metadata.bitsPerSample === 24 && !metadata.isFloat;
  const isFloat32 = metadata.bitsPerSample === 32 && metadata.isFloat;

  if (isPcm16) {
    warnings.push(`bit16:${file.name}`);
  } else if (!isPcm24 && !isFloat32) {
    errors.push(`bitbad:${file.name}`);
  }

  if (metadata.sampleRate < MIXING_MIN_SAMPLE_RATE) {
    errors.push(`File "${file.name}" is ${metadata.sampleRate} Hz. Upload files at 44.1 kHz or higher.`);
  }

  if (metadata.container === "AIFC" && metadata.isFloat !== true) {
    errors.push(`We can't use ${file.name} yet. Export it again as a WAV. 16-bit, 24-bit, or 32-bit float all work.`);
  }

  if (errors.length > 0) {
    return {
      errors,
      warnings,
      sampleRate: metadata.sampleRate,
    };
  }

  const peakAmplitude = await estimateMixingPeakAmplitude(file, metadata);
  if (!Number.isFinite(peakAmplitude)) {
    errors.push(`File "${file.name}" contains invalid sample data. Please re-export it before uploading.`);
  } else if (!metadata.isFloat && peakAmplitude >= 1) {
    errors.push(`File "${file.name}" reaches 0 dBFS and appears clipped. Re-export it with headroom before uploading.`);
  } else {
    if (metadata.isFloat) {
      warnings.push(`File "${file.name}" is 32-bit float and will be manually reviewed for recoverable overs and true peak.`);
      if (peakAmplitude >= 1) {
        warnings.push(`File "${file.name}" exceeds 0 dBFS sample peak. Float overs can be recoverable, but they still require manual review.`);
      }
    } else if (peakAmplitude >= MIXING_HEADROOM_WARNING_AMPLITUDE) {
      warnings.push(`File "${file.name}" is very close to full scale. Leave around 1 dB of headroom when possible.`);
    }
  }

  return {
    errors,
    warnings,
    sampleRate: metadata.sampleRate,
  };
}

async function validateMixingAudioFiles(files) {
  if (!files || files.length === 0) {
    return { valid: true, warnings: [], errors: [] };
  }

  const warnings = [];
  const errors = [];
  const sampleRates = new Set();
  const sixteenBitNames = [];
  const rejectedNames = [];

  for (const file of files) {
    const result = await analyzeMixingAudioFile(file);

    for (const warning of result.warnings) {
      if (warning.startsWith("bit16:")) {
        sixteenBitNames.push(warning.slice("bit16:".length));
      } else if (!warnings.includes(warning)) {
        warnings.push(warning);
      }
    }

    for (const error of result.errors) {
      if (error.startsWith("bitbad:")) {
        rejectedNames.push(error.slice("bitbad:".length));
      } else if (!errors.includes(error)) {
        errors.push(error);
      }
    }

    if (Number.isFinite(result.sampleRate)) {
      sampleRates.add(result.sampleRate);
    }
  }

  if (sixteenBitNames.length > 0) {
    warnings.unshift(SIXTEEN_BIT_NOTE);
  }

  if (rejectedNames.length === 1) {
    errors.push(`We can't use ${rejectedNames[0]} yet. Export it again as a WAV. 16-bit, 24-bit, or 32-bit float all work.`);
  } else if (rejectedNames.length > 1) {
    errors.push(`We can't use these yet: ${rejectedNames.join(", ")}. Export them again as a WAV. 16-bit, 24-bit, or 32-bit float all work.`);
  }

  if (sampleRates.size > 1) {
    errors.push(
      `All files in one mixing upload must use the same sample rate. Found ${Array.from(sampleRates).sort((left, right) => left - right).join(", ")} Hz.`
    );
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors,
  };
}

async function uploadAttachments(userId, files, onProgress) {
  if (!files || files.length === 0) return [];

  const paths = [];
  try {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      if (typeof onProgress === "function") {
        onProgress({
          index,
          total: files.length,
          fileName: file.name,
          phase: "uploading",
        });
      }

      if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
        const maxSizeMb = (MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024)).toFixed(0);
        throw new Error(`Attachment \"${file.name}\" exceeds ${maxSizeMb} MB.`);
      }

      const extension = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")) : "";
      const path = `${userId}/${crypto.randomUUID()}${extension}`;

      const { error } = await supabase.storage.from("service-files").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
      });

      if (error) {
        throw new Error(error.message || "Failed to upload attachment.");
      }

      paths.push(path);
    }
  } catch (error) {
    await deleteAttachments(paths);
    throw error;
  }

  return paths;
}

async function deleteAttachments(paths) {
  if (!paths || paths.length === 0) return;

  const { error } = await supabase.storage.from("service-files").remove(paths);
  if (error) {
    console.error("Failed to delete attachments:", error);
  }
}

async function getStorageUsage(userId) {
  try {
    const { data, error } = await supabase.storage.from("service-files").list(userId);
    if (error) throw error;

    let totalSize = 0;
    for (const file of data || []) {
      // Note: Supabase doesn't provide file sizes in list, we'd need to get metadata
      // This is a simplified version
    }

    return { files: data?.length || 0, size: totalSize };
  } catch (error) {
    console.error("Failed to get storage usage:", error);
    return { files: 0, size: 0 };
  }
}

function showFormError(form, message) {
  let errorEl = form.querySelector(".form-submit-error");
  if (!errorEl) {
    errorEl = document.createElement("p");
    errorEl.className = "form-submit-error feedback error";
    errorEl.setAttribute("role", "alert");
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.insertAdjacentElement("afterend", errorEl);
    } else {
      form.appendChild(errorEl);
    }
  }
  errorEl.textContent = message;
  errorEl.style.whiteSpace = "pre-line";
  errorEl.style.display = message ? "" : "none";
  if (message) {
    const status = ensureSubmitStatusPanel(form);
    status.dataset.stickyError = "1";
    showSubmitStatusPanel(form, message, "error");
    errorEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

export function initPublicRequestSubmission(config) {
  const form = document.querySelector(config.formSelector);
  if (!form) return;

  form.dataset.portalSubmitReady = "1";

  // Restore draft saved when guest was sent to /auth mid-submit
  const pendingDraft = loadAuthFormDraft(form);
  if (pendingDraft) {
    const result = applyAuthFormDraft(form, pendingDraft);
    showDraftRestoredNotice(form, result.fileNames);
    if (typeof config.onDraftRestored === "function") {
      try {
        config.onDraftRestored({ draft: pendingDraft, result });
      } catch (err) {
        console.warn("onDraftRestored failed", err);
      }
    }
    // Keep draft until successful submit so refresh still recovers; clear after success.
    form.dataset.authDraftRestored = "1";
  }

  // Add file validation on change
  const fileInput = config.fileInputSelector ? form.querySelector(config.fileInputSelector) : null;
  let runCurrentFileValidation = null;
  /** Authoritative multi-file list (file inputs alone lose accumulated picks on some browsers). */
  let selectedFiles = [];
  if (fileInput) {
    const supportsFileSync = syncInputFiles(fileInput, Array.from(fileInput.files || []));
    selectedFiles = Array.from(fileInput.files || []);
    let isSyncingSelection = false;
    let validationToken = 0;

    // Keep selectedFiles in sync when other scripts (e.g. mixing-form remove buttons) mutate input.files
    const pullFilesFromInput = () => {
      selectedFiles = Array.from(fileInput.files || []);
    };

    runCurrentFileValidation = async () => {
      const nextToken = ++validationToken;
      const baseValidation = mergeCustomFileValidation(
        fileInput,
        validateFiles(selectedFiles, fileInput.accept)
      );

      if (!baseValidation.valid || config.category !== "mixing" || selectedFiles.length === 0) {
        renderValidationMessage(form, fileInput, baseValidation);
        return baseValidation;
      }

      const audioValidation = await validateMixingAudioFiles(selectedFiles);
      const mergedValidation = mergeCustomFileValidation(
        fileInput,
        mergeValidationResults(baseValidation, audioValidation)
      );

      if (nextToken !== validationToken) {
        return mergedValidation;
      }

      renderValidationMessage(form, fileInput, mergedValidation);
      return mergedValidation;
    };

    const renderCurrentFileValidation = () => {
      void runCurrentFileValidation();
    };

    const updateSelectedFilesUi = () => {
      renderSelectedFiles(
        fileInput,
        selectedFiles,
        () => {
          selectedFiles = [];
          syncInputFiles(fileInput, selectedFiles);
          renderSelectedFiles(fileInput, selectedFiles, updateSelectedFilesUi, null);
          renderCurrentFileValidation();
          isSyncingSelection = true;
          fileInput.dispatchEvent(new Event("change", { bubbles: true }));
        },
        (index) => {
          selectedFiles = selectedFiles.filter((_, i) => i !== index);
          syncInputFiles(fileInput, selectedFiles);
          updateSelectedFilesUi();
          renderCurrentFileValidation();
          isSyncingSelection = true;
          fileInput.dispatchEvent(new Event("change", { bubbles: true }));
        },
      );
    };

    updateSelectedFilesUi();

    fileInput.addEventListener("change", (event) => {
      if (isSyncingSelection) {
        isSyncingSelection = false;
        // Other code paths may have rewritten input.files; prefer the input as source of truth after sync events
        if ((fileInput.files?.length || 0) > 0 && (fileInput.files?.length || 0) !== selectedFiles.length) {
          pullFilesFromInput();
        }
        updateSelectedFilesUi();
        renderCurrentFileValidation();
        return;
      }

      const nextFiles = Array.from(event.target.files || []);
      const previousFileCount = selectedFiles.length;
      const canAccumulateFiles = supportsFileSync && fileInput.multiple;
      // mixing-form remove buttons set input.files then dispatch change with data-files-rewritten
      const filesRewritten = fileInput.dataset.filesRewritten === "1";
      if (filesRewritten) {
        delete fileInput.dataset.filesRewritten;
        pullFilesFromInput();
      } else if (canAccumulateFiles && nextFiles.length > 0) {
        selectedFiles = mergeFiles(selectedFiles, nextFiles);
        syncInputFiles(fileInput, selectedFiles);
      } else {
        selectedFiles = nextFiles;
      }

      updateSelectedFilesUi();
      renderCurrentFileValidation();

      if (!filesRewritten && canAccumulateFiles && selectedFiles.length > nextFiles.length && previousFileCount > 0) {
        isSyncingSelection = true;
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  }

  function resolveSubmitFiles() {
    if (!fileInput) return [];
    const inputFiles = Array.from(fileInput.files || []);
    // Prefer the longer list: accumulation lives in selectedFiles when DataTransfer sync works;
    // if another script rewrote input.files, input may be the truth.
    if (selectedFiles.length >= inputFiles.length && selectedFiles.length > 0) {
      syncInputFiles(fileInput, selectedFiles);
      return [...selectedFiles];
    }
    selectedFiles = inputFiles;
    return inputFiles;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (form.dataset.portalSynced === "1") {
      return;
    }

    try {
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      let session = await getSession();
      if (!session?.user?.id) {
        // Backup draft (for MFA / full-page auth fallback). Prefer same-page modal so files stay selected.
        const mixingStep = window.MaxcrenMixingForm?.getStep?.();
        saveAuthFormDraft(form, {
          mixingStep: Number.isFinite(mixingStep) ? mixingStep : undefined,
          selectedPlan: form.querySelector('[name="selected-plan"]')?.value || "",
        });
        recordSubmitAttempt({
          phase: "awaiting_auth",
          category: config.category,
          plan: form.querySelector('[name="selected-plan"]')?.value || "",
          fileCount: resolveSubmitFiles().length,
        });

        const next = encodeURIComponent(buildNextPath());
        const fullAuthHref = `/auth?next=${next}`;

        try {
          session = await ensureSessionWithModal({
            message: "Sign in here to keep your form and selected audio files. You will not lose your brief.",
            fullAuthHref,
          });
        } catch (authModalError) {
          console.warn("Auth modal failed; falling back to full auth page.", authModalError);
          window.location.href = fullAuthHref;
          return;
        }

        if (!session?.user?.id) {
          // User cancelled modal — stay on form with fields intact. Keep draft for retry.
          showFormError(
            form,
            t(
              "public_request.auth.required",
              "Sign in is required to submit. Your form fields are still here — click submit again when ready."
            )
          );
          recordSubmitAttempt({
            phase: "auth_cancelled",
            category: config.category,
          });
          return;
        }

        // Keep draft until the request is actually saved (upload can still fail).
        const notice = form.querySelector(".form-draft-restored");
        if (notice) notice.remove();
        setSubmitStatus(form, "Signed in — continuing your submit…");
        recordSubmitAttempt({
          phase: "authenticated_continuing",
          category: config.category,
          userId: session.user.id,
        });
      }

      // Only lock after we know we can proceed (avoids sticky lock if auth cancelled).
      form.dataset.portalSynced = "1";

      // Validate files before submission (use accumulated selectedFiles, not only input.files)
      const files = resolveSubmitFiles();
      // Mixing/mastering always needs audio (empty was previously treated as valid).
      if (config.category === "mixing" && files.length === 0) {
        setSubmitState(form, false);
        showFormError(
          form,
          t(
            "public_request.validation.files_required",
            "Audio files are required. If you just signed in on a full page, browsers clear uploads — please select your files again, then submit."
          )
        );
        recordSubmitAttempt({
          phase: "failed_no_files",
          category: config.category,
        });
        return;
      }

      setSubmitStatus(form, files.length > 1
        ? `Checking ${files.length} audio files…`
        : "Checking audio files…");

      // Keep selectedFiles aligned for validation
      if (fileInput && selectedFiles.length !== files.length) {
        selectedFiles = files;
      }

      const validation = fileInput
        ? await runCurrentFileValidation()
        : validateFiles(files, "");
      if (!validation.valid) {
        setSubmitState(form, false);
        showFormError(form, `${t("public_request.validation.fix_file_errors", "Please fix the file errors before submitting:")}\n${validation.errors.join("\n")}`);
        recordSubmitAttempt({
          phase: "failed_validation",
          category: config.category,
          errors: validation.errors?.slice?.(0, 5) || [],
        });
        return;
      }

      try {
        setSubmitState(form, true, files.length > 1
          ? `Uploading 0 of ${files.length} files…`
          : "Uploading files…");
        recordSubmitAttempt({
          phase: "uploading",
          category: config.category,
          fileCount: files.length,
        });

        const formData = new FormData(form);
        const title = config.buildTitle(formData);
        const description = config.buildDescription(formData);
        const notifyByEmail = config.notifyByEmail !== false;
        const submitFiles = resolveSubmitFiles();

        if (typeof config.beforeUpload === "function") {
          await config.beforeUpload({
            form,
            formData,
            session,
            title,
            description,
            notifyByEmail,
            files: submitFiles,
            t,
          });
        }

        const generatedAttachments = typeof config.buildAttachments === "function"
          ? await config.buildAttachments(formData, form)
          : [];
        const extraFiles = Array.isArray(generatedAttachments)
          ? generatedAttachments.filter(Boolean)
          : [];
        const attachmentPaths = await uploadAttachments(
          session.user.id,
          [...submitFiles, ...extraFiles],
          ({ index, total, fileName }) => {
            setSubmitStatus(
              form,
              total > 1
                ? `Uploading file ${index + 1} of ${total}: ${fileName || "audio"}…`
                : `Uploading ${fileName || "file"}…`
            );
          },
        );

        setSubmitStatus(form, "Saving your request to the portal…");
        recordSubmitAttempt({
          phase: "creating_request",
          category: config.category,
          fileCount: attachmentPaths.length,
        });

        if (typeof config.onSubmit === "function") {
          const result = await config.onSubmit({
            form,
            formData,
            session,
            title,
            description,
            notifyByEmail,
            attachmentPaths,
            createPortalRequest,
            deleteAttachments,
            t,
          });

          if (result?.redirectTo) {
            clearAuthFormDraft(form);
            recordSubmitAttempt({
              phase: "succeeded",
              category: config.category,
              redirectTo: result.redirectTo,
              fileCount: attachmentPaths.length,
            });
            setSubmitStatus(form, "Request saved — opening your dashboard…", "success");
            window.location.href = result.redirectTo;
            return;
          }

          clearAuthFormDraft(form);
          recordSubmitAttempt({ phase: "succeeded", category: config.category });
          setSubmitState(form, false);
          showSubmitStatusPanel(form, "Request saved.", "success");
          return;
        }

        let createdRequest;
        try {
          createdRequest = await createPortalRequest({
            user_id: session.user.id,
            title,
            category: config.category,
            description,
            status: "pending_approval",
            notify_by_email: notifyByEmail,
            attachment_paths: attachmentPaths,
          });
        } catch (error) {
          await deleteAttachments(attachmentPaths);
          throw error;
        }

        if (createdRequest?.id) {
          try {
            const { error: notifyError } = await supabase.functions.invoke("notify-new-submission", {
              body: { request_id: createdRequest.id },
            });

            if (notifyError) {
              console.warn("notify-new-submission failed:", notifyError);
            }
          } catch (notifyError) {
            console.warn("notify-new-submission failed:", notifyError);
          }
        }

        clearAuthFormDraft(form);
        recordSubmitAttempt({
          phase: "succeeded",
          category: config.category,
          requestId: createdRequest?.id || null,
        });
        // Success - redirect to the protected dashboard entrypoint.
        window.location.href = "/dashboard?success=submitted";
      } catch (error) {
        setSubmitState(form, false);
        const msg = error.message || t("public_request.submit.error", "Unable to submit right now. Please try again.");
        showFormError(form, msg);
        recordSubmitAttempt({
          phase: "failed",
          category: config.category,
          error: String(msg).slice(0, 300),
        });
      }
    } finally {
      form.dataset.portalSynced = "";
    }
  });
}
