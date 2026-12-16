(() => {
  if (window.__maxcrenPhraseStoryInit) return;
  window.__maxcrenPhraseStoryInit = true;

  const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)");

  function clamp(n, a, b) {
    return Math.max(a, Math.min(b, n));
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function injectStyles() {
    if (document.getElementById("maxcren-phrase-story-css")) return;
    const style = document.createElement("style");
    style.id = "maxcren-phrase-story-css";
    style.textContent = `
      .phrase-story {
        position: relative;
        color: #fff;
        isolation: isolate;
      }
      .phrase-story--studio {
        background:
          linear-gradient(180deg, rgba(10,11,13,0.62) 0%, rgba(18,20,23,0.82) 52%, rgba(26,28,31,0.94) 100%),
          url("/images/hero-studio-800.webp") center/cover no-repeat;
      }
      @media (min-width: 769px) {
        .phrase-story--studio {
          background-image:
            linear-gradient(180deg, rgba(10,11,13,0.62) 0%, rgba(18,20,23,0.82) 52%, rgba(26,28,31,0.94) 100%),
            url("/images/hero-studio-1200.webp");
        }
      }
      .phrase-story--docs {
        background:
          linear-gradient(180deg, rgba(12,16,22,0.72) 0%, rgba(18,22,28,0.9) 100%),
          repeating-linear-gradient(
            0deg,
            transparent,
            transparent 31px,
            rgba(255,255,255,0.03) 32px
          ),
          url("/images/hero-studio-800.webp") center 28%/cover no-repeat;
      }
      .phrase-story-sticky {
        position: sticky;
        top: 0;
        height: 100svh;
        display: flex;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: calc(var(--nav-height, 88px) + 0.75rem) 6% 5rem;
        box-sizing: border-box;
        z-index: 1;
      }
      .phrase-story-frame {
        width: min(56rem, 100%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: clamp(0.85rem, 2vh, 1.35rem);
      }
      .phrase-story-brand {
        margin: 0;
        font-size: clamp(2.5rem, 6.5vw, 4.8rem);
        font-weight: 800;
        letter-spacing: -0.05em;
        line-height: 1;
        color: #fff;
      }
      .phrase-story-stage {
        width: min(52rem, 100%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: clamp(0.7rem, 1.8vh, 1.15rem);
        margin: 0.35rem 0 0.15rem;
      }
      .phrase-line {
        margin: 0;
        width: 100%;
        font-size: clamp(1.7rem, 4.1vw, 2.95rem);
        font-weight: 700;
        letter-spacing: -0.04em;
        line-height: 1.14;
        color: #fff;
        text-wrap: balance;
        opacity: 0.22;
        transform: scale(0.985);
        transform-origin: center;
        will-change: opacity, transform;
        transition: none;
      }
      .phrase-line.is-active {
        font-weight: 800;
      }
      .phrase-line em {
        font-style: normal;
        color: #00ff9d;
      }
      .phrase-story-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.85rem;
        justify-content: center;
        margin-top: 0.35rem;
        opacity: 1;
        will-change: opacity;
      }
      .phrase-story-actions.is-live {
        pointer-events: auto;
      }
      .phrase-story #audio-bundle-note {
        max-width: 34rem;
        margin: 0.15rem 0 0;
        color: rgba(255,255,255,0.72);
        font-size: 0.95rem;
        line-height: 1.4;
      }
      .phrase-story-hint {
        position: absolute;
        left: 50%;
        bottom: max(1.25rem, env(safe-area-inset-bottom, 0px));
        transform: translateX(-50%);
        margin: 0;
        font-size: 0.75rem;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.4);
        opacity: 0;
        pointer-events: none;
      }
      .phrase-story-hint.is-visible {
        opacity: 1;
      }
      .phrase-story-spacer {
        position: relative;
        z-index: 0;
        height: calc(var(--phrase-beats, 3) * 55svh);
        pointer-events: none;
      }
      body.phrase-story-active .sticky-buy {
        opacity: 0 !important;
        pointer-events: none !important;
        transform: translateY(110%) !important;
      }
      @media (max-width: 767px) {
        .phrase-line {
          font-size: clamp(1.45rem, 6.8vw, 1.95rem);
        }
        .phrase-story-brand {
          font-size: clamp(2.2rem, 11vw, 3rem);
        }
        .phrase-story-spacer {
          height: calc(var(--phrase-beats, 3) * 48svh);
        }
        .phrase-story--studio,
        .phrase-story--docs {
          background:
            linear-gradient(180deg, rgba(10,11,13,0.48) 0%, rgba(18,20,23,0.72) 55%, rgba(26,28,31,0.9) 100%),
            url("/images/hero-studio-800.webp") center/cover no-repeat;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .phrase-story-sticky {
          position: relative;
          height: auto;
          min-height: 100svh;
          padding-top: calc(var(--nav-height, 88px) + 2rem);
          padding-bottom: 3rem;
        }
        .phrase-line {
          opacity: 1 !important;
          transform: none !important;
          font-weight: 700;
        }
        .phrase-story-spacer,
        .phrase-story-hint {
          display: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function initStory(root) {
    const lines = Array.from(root.querySelectorAll("[data-phrase-index]"));
    const spacer = root.querySelector(".phrase-story-spacer");
    const actions = root.querySelector(".phrase-story-actions");
    const hint = root.querySelector(".phrase-story-hint");
    if (!lines.length || !spacer) return;

    const beats = lines.length;
    root.style.setProperty("--phrase-beats", String(beats));

    function setLine(el, opacity, scale, active) {
      el.style.opacity = String(opacity);
      el.style.transform = `scale(${scale})`;
      el.classList.toggle("is-active", active);
    }

    if (REDUCE.matches) {
      lines.forEach((el) => setLine(el, 1, 1, true));
      if (actions) actions.classList.add("is-live");
      return;
    }

    lines.forEach((el, i) => {
      if (i === 0) setLine(el, 1, 1.03, true);
      else setLine(el, 0.22, 0.985, false);
    });
    if (actions) actions.classList.add("is-live");

    let ticking = false;
    let pinned = false;

    function render() {
      ticking = false;
      const rect = root.getBoundingClientRect();
      const total = Math.max(1, root.offsetHeight - window.innerHeight);
      const scrolled = clamp(-rect.top, 0, total);
      const progress = scrolled / total;

      const t = progress * (beats - 1);
      const i0 = Math.floor(t);
      const i1 = Math.min(beats - 1, i0 + 1);
      const f = t - i0;
      const blend = f < 0.62 ? 0 : smoothstep(0.62, 1, f);

      lines.forEach((el, i) => {
        let weight = 0.22;
        if (i === i0) weight = 1 - blend * 0.78;
        if (i === i1) weight = Math.max(weight, 0.22 + blend * 0.78);
        if (i === i0 && i === i1) weight = 1;
        const activeLine = weight > 0.7;
        const scale = 0.985 + (weight - 0.22) * (0.045 / 0.78);
        setLine(el, weight, scale, activeLine);
      });

      if (actions) {
        const mid = 1 - Math.sin(progress * Math.PI) * 0.18;
        actions.style.opacity = String(clamp(mid, 0.72, 1));
        actions.classList.add("is-live");
      }

      if (hint) {
        hint.classList.toggle("is-visible", progress < 0.06);
      }

      const inPin = rect.top <= 0 && rect.bottom > window.innerHeight * 0.5;
      if (inPin !== pinned) {
        pinned = inPin;
        document.body.classList.toggle("phrase-story-active", pinned);
      }
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(render);
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    render();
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
