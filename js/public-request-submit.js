import { getSession, supabase } from "./supabase-client.js";

const MAX_ATTACHMENT_SIZE_BYTES = 50 * 1024 * 1024;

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

async function uploadAttachment(userId, file) {
  if (!file) return null;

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

  return path;
}

export function initPublicRequestSubmission(config) {
  const form = document.querySelector(config.formSelector);
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    if (form.dataset.portalSynced === "1") {
      return;
    }

    event.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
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
      const firstFile = fileInput?.files?.[0] || null;
      const attachmentPath = await uploadAttachment(session.user.id, firstFile);

      const { error } = await supabase.from("service_requests").insert({
        user_id: session.user.id,
        title,
        category: config.category,
        description,
        status: "pending_approval",
        notify_by_email: notifyByEmail,
        attachment_path: attachmentPath,
      });

      if (error) {
        throw new Error(error.message || "Unable to create your portal request.");
      }

      form.dataset.portalSynced = "1";
      form.submit();
    } catch (error) {
      setSubmitState(form, false);
      window.alert(error.message || "Unable to submit right now. Please try again.");
    }
  });
}
