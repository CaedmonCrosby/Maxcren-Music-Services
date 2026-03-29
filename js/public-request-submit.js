import { getSession, supabase } from "./supabase-client.js";

const MAX_ATTACHMENT_SIZE_BYTES = 500 * 1024 * 1024;
const WARN_SIZE_BYTES = 100 * 1024 * 1024; // Warn at 100MB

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
  const path = window.location.pathname.split("/").pop() || "index.html";
  const hash = window.location.hash || "";
  return `${path}${hash}`;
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
      warnings.push(
        `File "${file.name}" does not match the expected file types (${acceptedFileLabel}).`
      );
    }
  }

  if (totalSize > MAX_ATTACHMENT_SIZE_BYTES) {
    errors.push(`Total file size exceeds ${MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024)} MB limit.`);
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

  // Add file validation on change
  const fileInput = config.fileInputSelector ? form.querySelector(config.fileInputSelector) : null;
  if (fileInput) {
    fileInput.addEventListener('change', (e) => {
      const files = Array.from(e.target.files);
      const validation = validateFiles(files, fileInput.accept);
      
      // Clear previous messages
      const existingMsg = form.querySelector('.file-validation-msg');
      if (existingMsg) existingMsg.remove();
      
      if (validation.warnings.length > 0 || validation.errors.length > 0) {
        const msgDiv = document.createElement('div');
        msgDiv.className = 'file-validation-msg';
        msgDiv.style.cssText = 'margin-top: 1rem; padding: 1rem; border-radius: 8px; font-size: 0.9rem;';
        
        if (validation.errors.length > 0) {
          msgDiv.style.background = 'rgba(255, 45, 85, 0.1)';
          msgDiv.style.border = '1px solid var(--accent-red)';
          msgDiv.style.color = 'var(--accent-red)';
          msgDiv.innerHTML = '<strong>Errors:</strong><br>' + validation.errors.join('<br>');
        } else if (validation.warnings.length > 0) {
          msgDiv.style.background = 'rgba(255, 193, 7, 0.1)';
          msgDiv.style.border = '1px solid #ffc107';
          msgDiv.style.color = '#856404';
          msgDiv.innerHTML = '<strong>Warnings:</strong><br>' + validation.warnings.join('<br>');
        }
        
        fileInput.parentNode.insertBefore(msgDiv, fileInput.nextSibling);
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

    // Validate files before submission
    const files = fileInput ? Array.from(fileInput.files) : [];
    const validation = validateFiles(files, fileInput?.accept || "");
    if (!validation.valid) {
      alert('Please fix the file errors before submitting:\n' + validation.errors.join('\n'));
      return;
    }

    try {
      setSubmitState(form, true);

      const session = await getSession();
      if (!session?.user?.id) {
        const next = encodeURIComponent(buildNextPath());
        window.location.href = `auth.html?next=${next}`;
        return;
      }

      const formData = new FormData(form);
      const title = config.buildTitle(formData);
      const description = config.buildDescription(formData);
      const notifyByEmail = config.notifyByEmail !== false;

      const fileInput = config.fileInputSelector
        ? form.querySelector(config.fileInputSelector)
        : null;
      const files = fileInput?.files ? Array.from(fileInput.files) : [];
      const attachmentPaths = await uploadAttachments(session.user.id, files);

      const { error } = await supabase.from("service_requests").insert({
        user_id: session.user.id,
        title,
        category: config.category,
        description,
        status: "pending_approval",
        notify_by_email: notifyByEmail,
        attachment_paths: attachmentPaths,
      });

      if (error) {
        throw new Error(error.message || "Unable to create your portal request.");
      }

      // Success - redirect to dashboard
      window.location.href = "dashboard.html?success=submitted";
    } catch (error) {
      setSubmitState(form, false);
      window.alert(error.message || "Unable to submit right now. Please try again.");
    }
  });
}
