/**
 * Shared simple modal shell (overlay + Escape + backdrop + scroll lock).
 */
import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";

/**
 * @param {{
 *   id?: string,
 *   title?: string,
 *   subtitle?: string,
 *   ariaLabelledBy?: string,
 *   maxWidth?: string,
 *   onClose?: () => void,
 * }} options
 * @returns {{ overlay: HTMLElement, card: HTMLElement, body: HTMLElement, close: () => void }}
 */
export function openUiModal(options = {}) {
  const {
    id = `ui-modal-${Date.now()}`,
    title = "",
    subtitle = "",
    maxWidth = "560px",
    onClose = null,
  } = options;

  document.getElementById(id)?.remove();

  const overlay = document.createElement("div");
  overlay.id = id;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  const titleId = `${id}-title`;
  if (title) overlay.setAttribute("aria-labelledby", titleId);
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
  card.className = "ui-modal-card";
  card.setAttribute("data-maxcren-scroll", "");
  card.style.cssText = [
    `width:min(${maxWidth},100%)`,
    "margin:0 auto",
    "border-radius:16px",
    "border:1px solid rgba(255,255,255,0.12)",
    "background:linear-gradient(165deg,#1a1218 0%,#0f172a 70%)",
    "box-shadow:0 28px 80px rgba(0,0,0,0.55)",
    "padding:1.15rem 1.2rem 1.25rem",
    "color:#e2e8f0",
  ].join(";");

  const header = document.createElement("div");
  header.style.cssText = "display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:0.85rem;";

  const titleWrap = document.createElement("div");
  if (title) {
    const h = document.createElement("h2");
    h.id = titleId;
    h.style.cssText = "margin:0;font-size:1.1rem;color:#e2e8f0;font-weight:750;";
    h.textContent = title;
    titleWrap.appendChild(h);
  }
  if (subtitle) {
    const sub = document.createElement("p");
    sub.style.cssText = "margin:0.3rem 0 0;font-size:0.84rem;color:#94a3b8;";
    sub.textContent = subtitle;
    titleWrap.appendChild(sub);
  }

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "✕";
  closeBtn.style.cssText = "background:transparent;border:none;color:#94a3b8;font-size:1.15rem;cursor:pointer;padding:0 4px;line-height:1;";

  header.append(titleWrap, closeBtn);

  const body = document.createElement("div");
  body.className = "ui-modal-body";

  card.append(header, body);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  lockBodyScroll();
  trapOverlayScroll(overlay);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    unlockBodyScroll();
    document.removeEventListener("keydown", onKey);
    if (typeof onClose === "function") onClose();
  };

  const onKey = (event) => {
    if (event.key === "Escape") close();
  };

  closeBtn.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onKey);

  return { overlay, card, body, close, closeBtn };
}
