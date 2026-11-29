/**
 * Client-facing finished master download UI.
 */

export function getDeliverablePaths(request) {
  return Array.isArray(request?.deliverable_paths)
    ? request.deliverable_paths.filter(Boolean)
    : [];
}

/**
 * Large, hard-to-miss download panel for finished masters.
 * @param {object} request
 * @param {{
 *   compact?: boolean,
 *   createAttachmentButton: (path: string) => HTMLElement,
 *   onAfterDownload?: (request: object) => void,
 * }} options
 */
export function buildFinishedMasterPanel(request, options = {}) {
  const {
    compact = false,
    createAttachmentButton,
    onAfterDownload,
  } = options;

  const paths = getDeliverablePaths(request);
  const isCompleted = request?.status === "completed";
  if (!paths.length && !isCompleted) return null;
  if (typeof createAttachmentButton !== "function") return null;

  const panel = document.createElement("div");
  panel.className = "finished-master-panel";
  panel.id = `finished-master-${request.id}`;
  panel.dataset.requestId = String(request.id);
  panel.style.cssText = compact
    ? "margin-top:0.75rem;padding:0.85rem 0.95rem;border-radius:16px;background:rgba(0,255,157,0.08);border:1px solid rgba(0,255,157,0.28);"
    : "margin-top:0.85rem;padding:1rem 1.05rem;border-radius:16px;background:linear-gradient(145deg,rgba(0,255,157,0.12),rgba(0,180,120,0.06));border:1px solid rgba(0,255,157,0.35);box-shadow:0 8px 28px rgba(0,0,0,0.2);";

  const heading = document.createElement("strong");
  heading.style.cssText = "display:block;font-size:0.95rem;color:#6ee7b7;margin:0 0 0.35rem;";
  heading.textContent = paths.length
    ? (paths.length === 1 ? "Your finished master is ready" : "Your finished masters are ready")
    : "Marked complete — files not listed yet";

  const hint = document.createElement("p");
  hint.style.cssText = "margin:0 0 0.75rem;font-size:0.84rem;line-height:1.45;color:var(--text-soft,#a0a0a0);";
  hint.textContent = paths.length
    ? "Your finished file is ready. Use the download button below to save it to your device."
    : "This request is completed, but no downloadable master is attached yet. Email support@maxcren.com or reply to your completion email and we’ll sort it out.";

  panel.append(heading, hint);

  if (paths.length) {
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;";
    paths.forEach((path, index) => {
      const button = createAttachmentButton(path);
      button.textContent = paths.length === 1 ? "Download master" : `Download master ${index + 1}`;
      button.dataset.download = "1";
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
        "color:#0f0f0f",
      ].join(";");
      button.addEventListener("click", () => onAfterDownload?.(request));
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

/**
 * Shown on a mixing request before a master file exists.
 * The confirmation page links here so the download spot is not a blank card.
 */
export function buildMasterWaitingPanel(request) {
  if (!request || request.category !== "mixing") return null;
  if (request.status === "cancelled" || request.status === "completed") return null;
  if (getDeliverablePaths(request).length) return null;

  const panel = document.createElement("div");
  panel.className = "master-waiting-panel";
  panel.id = `master-waiting-${request.id}`;
  panel.style.cssText = "margin-top:0.85rem;padding:1rem 1.05rem;border-radius:16px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.12);";

  const heading = document.createElement("strong");
  heading.style.cssText = "display:block;font-size:0.95rem;color:#fff;margin:0 0 0.35rem;";
  heading.textContent = "No download yet";

  const hint = document.createElement("p");
  hint.style.cssText = "margin:0;font-size:0.84rem;line-height:1.45;color:var(--text-soft,#a0a0a0);";
  hint.textContent = "The master isn't ready yet. When it is, the download button will be here.";

  panel.append(heading, hint);
  return panel;
}
