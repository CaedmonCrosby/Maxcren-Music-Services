export function showUndoToast({ message, onUndo, timeoutMs = 7000 } = {}) {
  document.getElementById("maxcren-undo-toast")?.remove();
  const toast = document.createElement("div");
  toast.id = "maxcren-undo-toast";
  toast.setAttribute("role", "status");
  toast.style.cssText = "position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1e293b;color:#e0e0e0;padding:10px 18px;border-radius:8px;border:1px solid rgba(255,255,255,0.12);display:flex;align-items:center;gap:12px;font-size:0.88rem;z-index:10050;box-shadow:0 8px 32px rgba(0,0,0,0.4);max-width:min(540px,calc(100vw - 24px));";
  const text = document.createElement("span");
  text.textContent = String(message || "Done.");
  const undoButton = document.createElement("button");
  undoButton.type = "button";
  undoButton.textContent = "Undo";
  undoButton.style.cssText = "background:transparent;border:1px solid rgba(255,255,255,0.3);color:#93c5fd;padding:3px 10px;border-radius:999px;cursor:pointer;font-size:0.82rem;font-weight:600;";
  toast.append(text, undoButton);
  document.body.appendChild(toast);
  let undone = false;
  const timer = window.setTimeout(() => {
    if (!undone) toast.remove();
  }, timeoutMs);
  toast.querySelector("button")?.addEventListener("click", async () => {
    if (undone) return;
    undone = true;
    window.clearTimeout(timer);
    const btn = toast.querySelector("button");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Restoring…";
    }
    try {
      if (typeof onUndo === "function") await onUndo();
    } finally {
      toast.remove();
    }
  });
  return () => {
    undone = true;
    window.clearTimeout(timer);
    toast.remove();
  };
}
