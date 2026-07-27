import { createServiceRequest, getSession, supabase } from "./supabase-client.js";
import { ensureSessionWithModal } from "./auth-gate-modal.js";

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
    "border-radius: 12px",
    "background: rgba(255, 255, 255, 0.03)",
  ].join("; ");

  const summary = document.createElement("div");
  summary.className = "selected-files-summary";
  summary.style.cssText = "font-size: 0.92rem; color: #d7d7d7; margin-bottom: 0.65rem;";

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
    "color: #f1f1f1",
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
      "color: #cfcfcf",
    ].join("; ");

    const name = document.createElement("span");
    name.textContent = file.name;
    name.style.cssText = "min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    const size = document.createElement("span");
    size.textContent = formatFileSize(file.size || 0);
    size.style.cssText = "flex-shrink: 0; color: #9f9f9f;";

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

function renderValidationMessage(form, fileInput, validation) {
  const existingMsg = form.querySelector(".file-validation-msg");
  if (existingMsg) {
    existingMsg.remove();
  }

  if (validation.warnings.length === 0 && validation.errors.length === 0) {
    return;
  }

  const msgDiv = document.createElement("div");
  msgDiv.className = "file-validation-msg";
  msgDiv.style.cssText = "margin-top: 1rem; padding: 1rem; border-radius: 8px; font-size: 0.9rem;";

  if (validation.errors.length > 0) {
    msgDiv.style.background = "rgba(255, 45, 85, 0.1)";
    msgDiv.style.border = "1px solid var(--accent-red)";
    msgDiv.style.color = "var(--accent-red)";
    const errLabel = document.createElement("strong");
    errLabel.textContent = "Errors:";
    msgDiv.appendChild(errLabel);
    for (const msg of validation.errors) {
      msgDiv.appendChild(document.createElement("br"));
      msgDiv.appendChild(document.createTextNode(msg));
    }
  } else {
    msgDiv.style.background = "rgba(255, 193, 7, 0.1)";
    msgDiv.style.border = "1px solid #ffc107";
    msgDiv.style.color = "#856404";
    const warnLabel = document.createElement("strong");
    warnLabel.textContent = "Warnings:";
    msgDiv.appendChild(warnLabel);
    for (const msg of validation.warnings) {
      msgDiv.appendChild(document.createElement("br"));
      msgDiv.appendChild(document.createTextNode(msg));
    }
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
      "border-radius:12px",
      "border:1px solid rgba(0,255,157,0.28)",
      "background:rgba(0,255,157,0.08)",
      "color:#b8ffe4",
      "font-size:0.9rem",
      "line-height:1.5",
    ].join(";");
    form.insertBefore(el, form.firstChild);
  }
  const fileNote = fileNames.length
    ? ` Please re-select your audio file${fileNames.length === 1 ? "" : "s"} (browsers cannot restore uploads after login): ${fileNames.slice(0, 8).join(", ")}${fileNames.length > 8 ? "…" : ""}.`
    : " If you had uploaded audio, please select those files again — browsers cannot restore uploads after login.";
  el.textContent = `Welcome back — we restored your form from before sign-in.${fileNote}`;
}

function setSubmitState(form, isSubmitting) {
  const submitButton = form.querySelector('button[type="submit"]');
  if (!submitButton) return;

  if (!submitButton.dataset.originalText) {
    submitButton.dataset.originalText = submitButton.textContent || "Submit";
  }

  submitButton.disabled = isSubmitting;
  submitButton.textContent = isSubmitting
    ? "Creating portal request..."
    : submitButton.dataset.originalText;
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

  const isValidPcm24 = metadata.bitsPerSample === 24 && !metadata.isFloat;
  const isValidFloat32 = metadata.bitsPerSample === 32 && metadata.isFloat;

  if (!isValidPcm24 && !isValidFloat32) {
    errors.push(`File "${file.name}" must be 24-bit PCM or 32-bit float.`);
  }

  if (metadata.sampleRate < MIXING_MIN_SAMPLE_RATE) {
    errors.push(`File "${file.name}" is ${metadata.sampleRate} Hz. Upload files at 44.1 kHz or higher.`);
  }

  if (metadata.container === "AIFC" && metadata.isFloat !== true) {
    errors.push(`File "${file.name}" uses unsupported AIFF-C compression. Export uncompressed 24-bit AIFF or 32-bit float AIFF-C.`);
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

  for (const file of files) {
    const result = await analyzeMixingAudioFile(file);

    for (const warning of result.warnings) {
      if (!warnings.includes(warning)) {
        warnings.push(warning);
      }
    }

    for (const error of result.errors) {
      if (!errors.includes(error)) {
        errors.push(error);
      }
    }

    if (Number.isFinite(result.sampleRate)) {
      sampleRates.add(result.sampleRate);
    }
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

async function uploadAttachments(userId, files) {
  if (!files || files.length === 0) return [];

  const paths = [];
  try {
    for (const file of files) {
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
  errorEl.style.display = message ? "" : "none";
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
  if (fileInput) {
    const supportsFileSync = syncInputFiles(fileInput, Array.from(fileInput.files || []));
    let selectedFiles = Array.from(fileInput.files || []);
    let isSyncingSelection = false;
    let validationToken = 0;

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
        updateSelectedFilesUi();
        renderCurrentFileValidation();
        return;
      }

      const nextFiles = Array.from(event.target.files || []);
      const previousFileCount = selectedFiles.length;
      const canAccumulateFiles = supportsFileSync && fileInput.multiple;

      if (canAccumulateFiles && nextFiles.length > 0) {
        selectedFiles = mergeFiles(selectedFiles, nextFiles);
        syncInputFiles(fileInput, selectedFiles);
      } else {
        selectedFiles = nextFiles;
      }

      updateSelectedFilesUi();
      renderCurrentFileValidation();

      if (canAccumulateFiles && selectedFiles.length > nextFiles.length && previousFileCount > 0) {
        isSyncingSelection = true;
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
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
          // User cancelled modal — stay on form with fields intact.
          showFormError(
            form,
            t(
              "public_request.auth.required",
              "Sign in is required to submit. Your form fields are still here — click submit again when ready."
            )
          );
          return;
        }

        // Successful same-page sign-in — draft no longer needed for this attempt.
        clearAuthFormDraft(form);
        const notice = form.querySelector(".form-draft-restored");
        if (notice) notice.remove();
      }

      // Only lock after we know we can proceed (avoids sticky lock if auth cancelled).
      form.dataset.portalSynced = "1";

      // Validate files before submission
      const files = fileInput ? Array.from(fileInput.files) : [];
      const validation = fileInput
        ? await runCurrentFileValidation()
        : validateFiles(files, "");
      if (!validation.valid) {
        showFormError(form, `${t("public_request.validation.fix_file_errors", "Please fix the file errors before submitting:")}\n${validation.errors.join("\n")}`);
        return;
      }

      try {
        setSubmitState(form, true);

        const formData = new FormData(form);
        const title = config.buildTitle(formData);
        const description = config.buildDescription(formData);
        const notifyByEmail = config.notifyByEmail !== false;

        const fileInput = config.fileInputSelector
          ? form.querySelector(config.fileInputSelector)
          : null;
        const files = fileInput?.files ? Array.from(fileInput.files) : [];

        if (typeof config.beforeUpload === "function") {
          await config.beforeUpload({
            form,
            formData,
            session,
            title,
            description,
            notifyByEmail,
            files,
            t,
          });
        }

        const generatedAttachments = typeof config.buildAttachments === "function"
          ? await config.buildAttachments(formData, form)
          : [];
        const extraFiles = Array.isArray(generatedAttachments)
          ? generatedAttachments.filter(Boolean)
          : [];
        const attachmentPaths = await uploadAttachments(session.user.id, [...files, ...extraFiles]);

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
            window.location.href = result.redirectTo;
            return;
          }

          clearAuthFormDraft(form);
          setSubmitState(form, false);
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
        // Success - redirect to the protected dashboard entrypoint.
        window.location.href = "/dashboard?success=submitted";
      } catch (error) {
        setSubmitState(form, false);
        showFormError(form, error.message || t("public_request.submit.error", "Unable to submit right now. Please try again."));
      }
    } finally {
      form.dataset.portalSynced = "";
    }
  });
}
