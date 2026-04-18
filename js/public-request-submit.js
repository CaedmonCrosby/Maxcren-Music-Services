import { getSession, supabase } from "./supabase-client.js";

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

function renderSelectedFiles(fileInput, files, onClear) {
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

  for (const file of files) {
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

    item.append(name, size);
    list.appendChild(item);
  }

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
    msgDiv.innerHTML = "<strong>Errors:</strong><br>" + validation.errors.join("<br>");
  } else {
    msgDiv.style.background = "rgba(255, 193, 7, 0.1)";
    msgDiv.style.border = "1px solid #ffc107";
    msgDiv.style.color = "#856404";
    msgDiv.innerHTML = "<strong>Warnings:</strong><br>" + validation.warnings.join("<br>");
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

  return `${normalizedPath}${window.location.search || ""}${window.location.hash || ""}`;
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
  const { data, error } = await supabase
    .from("service_requests")
    .insert(payload)
    .select("id")
    .single();

  if (error) {
    throw new Error(error.message || t("public_request.create.error", "Unable to create your portal request."));
  }

  return data;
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

export function initPublicRequestSubmission(config) {
  const form = document.querySelector(config.formSelector);
  if (!form) return;

  form.dataset.portalSubmitReady = "1";

  // Add file validation on change
  const fileInput = config.fileInputSelector ? form.querySelector(config.fileInputSelector) : null;
  if (fileInput) {
    const supportsFileSync = syncInputFiles(fileInput, Array.from(fileInput.files || []));
    let selectedFiles = Array.from(fileInput.files || []);
    let isSyncingSelection = false;

    const renderCurrentFileValidation = () => {
      renderValidationMessage(
        form,
        fileInput,
        mergeCustomFileValidation(fileInput, validateFiles(selectedFiles, fileInput.accept))
      );
    };

    const updateSelectedFilesUi = () => {
      renderSelectedFiles(fileInput, selectedFiles, () => {
        selectedFiles = [];
        syncInputFiles(fileInput, selectedFiles);
        renderSelectedFiles(fileInput, selectedFiles, updateSelectedFilesUi);
        renderCurrentFileValidation();
        isSyncingSelection = true;
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
      });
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
    if (form.dataset.portalSynced === "1") {
      return;
    }

    event.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const session = await getSession();
    if (!session?.user?.id) {
      const next = encodeURIComponent(buildNextPath());
      window.location.href = `/auth?next=${next}`;
      return;
    }

    // Validate files before submission
    const files = fileInput ? Array.from(fileInput.files) : [];
    const validation = fileInput
      ? mergeCustomFileValidation(fileInput, validateFiles(files, fileInput.accept || ""))
      : validateFiles(files, "");
    if (!validation.valid) {
      alert(`${t("public_request.validation.fix_file_errors", "Please fix the file errors before submitting:")}\n${validation.errors.join("\n")}`);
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
          window.location.href = result.redirectTo;
          return;
        }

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

      // Success - redirect to the protected dashboard entrypoint.
      window.location.href = "/dashboard?success=submitted";
    } catch (error) {
      setSubmitState(form, false);
      window.alert(error.message || t("public_request.submit.error", "Unable to submit right now. Please try again."));
    }
  });
}
