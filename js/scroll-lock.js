/**
 * Prevent background page scroll while a modal / overlay is open.
 * Nested opens use a depth counter so only the last close unlocks.
 *
 *   import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";
 *   window.MaxcrenScrollLock.lock() / .unlock() / .trapOverlay(el)
 */
let depth = 0;
let savedScrollY = 0;
let stylesInjected = false;

function injectStyles() {
  if (stylesInjected || document.getElementById("maxcren-scroll-lock-styles")) {
    stylesInjected = true;
    return;
  }
  stylesInjected = true;
  const style = document.createElement("style");
  style.id = "maxcren-scroll-lock-styles";
  style.textContent = `
    html.maxcren-scroll-locked,
    body.maxcren-scroll-locked {
      overflow: hidden !important;
      overscroll-behavior: none;
    }
    body.maxcren-scroll-locked {
      touch-action: none;
    }
    body.maxcren-scroll-locked .maxcren-modal-scroll,
    body.maxcren-scroll-locked [data-maxcren-scroll],
    body.maxcren-scroll-locked .auth-gate-panel,
    body.maxcren-scroll-locked .stripe-payment-panel,
    body.maxcren-scroll-locked .stripe-payment-body,
    body.maxcren-scroll-locked .feedback-modal-content,
    body.maxcren-scroll-locked .footer-feedback-panel,
    body.maxcren-scroll-locked .modal,
    body.maxcren-scroll-locked #rejection-reason-modal,
    body.maxcren-scroll-locked .admin-notif-details-box {
      touch-action: pan-y;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
    }
  `;
  document.head.appendChild(style);
}

export function lockBodyScroll() {
  injectStyles();
  depth += 1;
  if (depth !== 1) return;

  savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
  document.documentElement.classList.add("maxcren-scroll-locked");
  document.body.classList.add("maxcren-scroll-locked", "modal-open");
  // Fixed body keeps iOS Safari from rubber-banding the page behind
  document.body.style.position = "fixed";
  document.body.style.top = `-${savedScrollY}px`;
  document.body.style.left = "0";
  document.body.style.right = "0";
  document.body.style.width = "100%";
}

export function unlockBodyScroll() {
  if (depth <= 0) {
    depth = 0;
    return;
  }
  depth -= 1;
  if (depth > 0) return;

  document.documentElement.classList.remove("maxcren-scroll-locked");
  document.body.classList.remove("maxcren-scroll-locked", "modal-open");
  document.body.style.position = "";
  document.body.style.top = "";
  document.body.style.left = "";
  document.body.style.right = "";
  document.body.style.width = "";
  window.scrollTo(0, savedScrollY);
}

function findScrollableAncestor(start, boundary) {
  let el = start;
  while (el && el !== boundary && el !== document.body && el !== document.documentElement) {
    if (el.nodeType === 1) {
      const style = window.getComputedStyle(el);
      const overflowY = style.overflowY;
      const canScrollY =
        (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay")
        && el.scrollHeight > el.clientHeight + 1;
      if (canScrollY) return el;
    }
    el = el.parentElement;
  }
  return null;
}

/**
 * Stop wheel scroll from chaining to the page when on the backdrop
 * or a scroller that is already at its edge.
 */
export function trapOverlayScroll(overlay) {
  if (!overlay || overlay.dataset.maxcrenScrollTrap === "1") return;
  overlay.dataset.maxcrenScrollTrap = "1";
  overlay.classList.add("maxcren-modal-scroll");

  const onWheel = (event) => {
    if (event.target === overlay) {
      event.preventDefault();
      return;
    }
    const scroller = findScrollableAncestor(event.target, overlay);
    if (!scroller) {
      event.preventDefault();
      return;
    }
    const delta = event.deltaY;
    const { scrollTop, scrollHeight, clientHeight } = scroller;
    const atTop = scrollTop <= 0 && delta < 0;
    const atBottom = scrollTop + clientHeight >= scrollHeight - 1 && delta > 0;
    if (atTop || atBottom) {
      event.preventDefault();
    }
  };

  overlay.addEventListener("wheel", onWheel, { passive: false });
  overlay.querySelectorAll(
    ".auth-gate-panel, .stripe-payment-panel, .stripe-payment-body, .feedback-modal-content, .footer-feedback-panel, .modal, .admin-notif-details-box, pre, textarea",
  ).forEach((node) => {
    node.setAttribute("data-maxcren-scroll", "");
  });
}

export function getScrollLockDepth() {
  return depth;
}

const api = {
  lock: lockBodyScroll,
  unlock: unlockBodyScroll,
  trapOverlay: trapOverlayScroll,
  lockBodyScroll,
  unlockBodyScroll,
  trapOverlayScroll,
  get depth() {
    return depth;
  },
};

if (typeof window !== "undefined") {
  window.MaxcrenScrollLock = api;
}

export default api;
