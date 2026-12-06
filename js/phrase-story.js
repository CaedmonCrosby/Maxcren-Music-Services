(() => {
  if (window.__maxcrenPhraseStoryInit) return;
  window.__maxcrenPhraseStoryInit = true;

  const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)");

  function injectStyles() {
    if (document.getElementById("maxcren-phrase-story-css")) return;
    const style = document.createElement("style");
    style.id = "maxcren-phrase-story-css";
    style.textContent = `
      .phrase-story {
        position: relative;
        background: #1a1c1f;
        color: #fff;
        border-top: 1px solid rgba(255,255,255,0.06);
        border-bottom: 1px solid rgba(255,255,255,0.06);
      }
      .phrase-story-sticky {
        position: sticky;
        top: 0;
        height: 100svh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 5.5rem 5% 4rem;
        box-sizing: border-box;
        pointer-events: none;
        z-index: 1;
      }
      .phrase-story-brand {
        margin: 0 0 1.1rem;
        font-size: clamp(0.9rem, 1.5vw, 1.05rem);
        font-weight: 700;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.72);
      }
      .phrase-story-stage {
        position: relative;
        width: min(16ch, 92vw);
        min-height: clamp(5.5rem, 16vw, 8.5rem);
        display: grid;
        place-items: center;
      }
      .phrase-story-stage[data-wide="true"] {
        width: min(22ch, 94vw);
      }
      .phrase-line {
        grid-area: 1 / 1;
        margin: 0;
        font-size: clamp(2rem, 5.6vw, 3.75rem);
        font-weight: 800;
        letter-spacing: -0.045em;
        line-height: 1.08;
        color: #fff;
        opacity: 0;
        transform: translateY(18px);
        transition:
          opacity 0.55s cubic-bezier(0.16, 1, 0.3, 1),
          transform 0.55s cubic-bezier(0.16, 1, 0.3, 1);
        pointer-events: none;
      }
      .phrase-line.is-active {
        opacity: 1;
        transform: translateY(0);
      }
      .phrase-line.is-exit {
        opacity: 0;
        transform: translateY(-14px);
      }
      .phrase-story-scroller {
        position: relative;
        z-index: 0;
      }
      .phrase-story-beat {
        height: 85svh;
      }
      .phrase-story-beat:last-child {
        height: 70svh;
      }
      .phrase-story-progress {
        position: absolute;
        left: 50%;
        bottom: max(1.5rem, env(safe-area-inset-bottom, 0px));
        transform: translateX(-50%);
        display: flex;
        gap: 0.45rem;
        pointer-events: none;
      }
      .phrase-story-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: rgba(255,255,255,0.22);
        transition: background 0.35s ease, transform 0.35s ease;
      }
      .phrase-story-dot.is-active {
        background: #00ff9d;
        transform: scale(1.2);
      }
      @media (prefers-reduced-motion: reduce) {
        .phrase-story-sticky {
          position: relative;
          height: auto;
          min-height: 0;
          padding: 4.5rem 5%;
          pointer-events: auto;
        }
        .phrase-story-stage {
          display: grid;
          gap: 1.25rem;
          width: min(28rem, 92vw);
          min-height: 0;
        }
        .phrase-line {
          position: static;
          grid-area: auto;
          opacity: 1;
          transform: none;
          transition: none;
          font-size: clamp(1.55rem, 4vw, 2.2rem);
        }
        .phrase-story-scroller,
        .phrase-story-progress {
          display: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function initStory(root) {
    const lines = Array.from(root.querySelectorAll("[data-phrase-index]"));
    const beats = Array.from(root.querySelectorAll("[data-phrase-beat]"));
    if (!lines.length || !beats.length || lines.length !== beats.length) return;

    const stage = root.querySelector(".phrase-story-stage");
    if (!stage) return;

    let progress = root.querySelector(".phrase-story-progress");
    if (!progress) {
      progress = document.createElement("div");
      progress.className = "phrase-story-progress";
      progress.setAttribute("aria-hidden", "true");
      lines.forEach((_, i) => {
        const dot = document.createElement("span");
        dot.className = "phrase-story-dot" + (i === 0 ? " is-active" : "");
        progress.appendChild(dot);
      });
      root.querySelector(".phrase-story-sticky")?.appendChild(progress);
    }
    const dots = Array.from(progress.querySelectorAll(".phrase-story-dot"));

    let active = 0;
    let exitTimer = 0;

    function setActive(next) {
      if (next === active || next < 0 || next >= lines.length) return;
      const prev = active;
      active = next;

      if (REDUCE.matches) {
        lines.forEach((el, i) => {
          el.classList.toggle("is-active", i === active);
          el.classList.remove("is-exit");
        });
      } else {
        const prevEl = lines[prev];
        const nextEl = lines[active];
        prevEl.classList.remove("is-active");
        prevEl.classList.add("is-exit");
        window.clearTimeout(exitTimer);
        exitTimer = window.setTimeout(() => {
          prevEl.classList.remove("is-exit");
        }, 560);
        nextEl.classList.add("is-active");
      }

      dots.forEach((dot, i) => dot.classList.toggle("is-active", i === active));
      stage.setAttribute("data-active-phrase", String(active));
    }

    if (REDUCE.matches) {
      lines.forEach((el) => {
        el.classList.add("is-active");
        el.removeAttribute("hidden");
      });
      return;
    }

    lines.forEach((el, i) => {
      el.classList.toggle("is-active", i === 0);
      el.removeAttribute("hidden");
    });

    const observer = new IntersectionObserver(
      (entries) => {
        let best = null;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          if (!best || entry.intersectionRatio > best.intersectionRatio) {
            best = entry;
          }
        }
        if (!best) return;
        const idx = Number(best.target.getAttribute("data-phrase-beat"));
        if (Number.isFinite(idx)) setActive(idx);
      },
      {
        root: null,
        threshold: [0.35, 0.55, 0.75],
        rootMargin: "-20% 0px -35% 0px",
      }
    );

    beats.forEach((beat) => observer.observe(beat));
  }

  function boot() {
    injectStyles();
    document.querySelectorAll("[data-phrase-story]").forEach(initStory);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
