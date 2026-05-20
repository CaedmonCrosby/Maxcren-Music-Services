// index.html module logic — dashboard preview auth check
import { getSession } from "./supabase-client.js";

const preview = document.getElementById("dashboard-preview");
if (preview) {
  getSession()
    .then((session) => {
      if (session) {
        preview.classList.add("active");
      }
    })
    .catch(() => {
      preview.classList.remove("active");
    });
}
