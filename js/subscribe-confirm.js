// /subscribe-confirm?token=... : the link from the confirmation email.
// Nothing is confirmed until the visitor presses the button, so link scanners
// that open the page don't subscribe anyone.

const LIST_TEXT = {
  articles: "New articles: one email each time a new article is published.",
  newsletter: "Newsletter: Maxcren service updates and music production tips.",
};

const params = new URLSearchParams(window.location.search);
const token = String(params.get("token") || "").trim();

const ready = document.getElementById("confirm-ready");
const done = document.getElementById("confirm-done");
const missing = document.getElementById("confirm-missing");
const button = document.getElementById("confirm-btn");
const errorEl = document.getElementById("confirm-error");
const listEl = document.getElementById("confirm-lists");

if (!token) {
  ready.hidden = true;
  missing.hidden = false;
} else {
  button.addEventListener("click", async () => {
    button.disabled = true;
    errorEl.hidden = true;
    const idle = button.textContent;
    button.textContent = "Confirming...";
    try {
      const { confirmEmailSubscription } = await import("./supabase-client.js?v=20261026a");
      const result = await confirmEmailSubscription(token);
      const lists = Array.isArray(result?.lists) ? result.lists : [];
      listEl.replaceChildren(...lists.filter((l) => LIST_TEXT[l]).map((l) => {
        const li = document.createElement("li");
        li.textContent = LIST_TEXT[l];
        return li;
      }));
      if (!listEl.children.length) {
        listEl.previousElementSibling.hidden = true;
        listEl.hidden = true;
      }
      ready.hidden = true;
      done.hidden = false;
      // The link is used up; keep it out of the address bar and history.
      window.history?.replaceState?.(null, "", window.location.pathname);
    } catch (error) {
      errorEl.textContent = error?.message || "Something went wrong. Try again in a minute.";
      errorEl.hidden = false;
      button.disabled = false;
      button.textContent = idle;
    }
  });
}
