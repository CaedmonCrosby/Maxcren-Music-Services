(() => {
  if (window.__maxcrenSingleAudioInit) return;
  window.__maxcrenSingleAudioInit = true;

  function players() {
    return Array.from(document.querySelectorAll("audio.demo-audio, .audio-proof audio, audio[data-single-play]"));
  }

  function bind(audio, group) {
    try {
      audio.setAttribute("playsinline", "");
      audio.setAttribute("webkit-playsinline", "");
      if (!audio.getAttribute("preload")) audio.preload = "metadata";
    } catch {
      // ignore
    }

    audio.addEventListener("play", () => {
      group.forEach((other) => {
        if (other !== audio && !other.paused) {
          try {
            other.pause();
          } catch {
            // ignore
          }
        }
      });
    });
  }

  function boot() {
    const group = players();
    if (!group.length) return;
    group.forEach((audio) => bind(audio, group));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
