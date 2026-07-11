// index.html module logic — dashboard preview auth check + mobile-safe demo audio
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

// Mobile audio: only one demo plays at a time; avoid pause-on-play races
(function initDemoAudio() {
  const players = Array.from(document.querySelectorAll("audio.demo-audio, .audio-proof audio"));
  if (!players.length) return;

  players.forEach((audio) => {
    try {
      audio.setAttribute("playsinline", "");
      audio.setAttribute("webkit-playsinline", "");
      audio.preload = "metadata";
    } catch {
      // ignore attribute failures
    }

    audio.addEventListener("play", () => {
      players.forEach((other) => {
        if (other !== audio && !other.paused) {
          try {
            other.pause();
          } catch {
            // ignore
          }
        }
      });
    });
  });
})();
