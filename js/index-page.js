// index.html module logic — dashboard preview auth check + mobile-safe demo audio
function bootSignedInBits() {
  const preview = document.getElementById("dashboard-preview");
  import("./supabase-client.js?v=20260912a")
    .then(({ getSession }) => getSession())
    .then((session) => {
      if (preview && session) preview.classList.add("active");
    })
    .catch(() => {
      if (preview) preview.classList.remove("active");
    });
  import("./nav-auth.js?v=20260912a").catch(() => {});
  import("./footer-newsletter.js?v=20261007s").catch(() => {});
}

if (document.readyState === "complete") {
  bootSignedInBits();
} else {
  window.addEventListener("load", bootSignedInBits, { once: true });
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
