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
          linear-gradient(180deg, rgba(10,11,13,0.78) 0%, rgba(18,20,23,0.9) 55%, rgba(26,28,31,0.96) 100%),
          url("/images/hero-studio-800.webp") center/cover no-repeat;
      }
      @media (min-width: 769px) {
        .phrase-story--studio {
          background-image:
            linear-gradient(180deg, rgba(10,11,13,0.78) 0%, rgba(18,20,23,0.9) 55%, rgba(26,28,31,0.96) 100%),
            url("/images/hero-studio-1200.webp");
        }
      }
      .phrase-story--docs {
        background:
          linear-gradient(180deg, rgba(12,16,22,0.86) 0%, rgba(18,22,28,0.94) 100%),
          repeating-linear-gradient(
            0deg,
            transparent,
            transparent 31px,
            rgba(255,255,255,0.035) 32px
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
        padding: calc(var(--nav-height, 88px) + 1rem) 6% 5.5rem;
        box-sizing: border-box;
        z-index: 1;
      }
      .phrase-story-frame {
        width: min(58rem, 100%);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: clamp(1rem, 2.4vh, 1.6rem);
      }
      .phrase-story-brand {
        margin: 0;
        font-size: clamp(2.6rem, 7vw, 5.2rem);
        font-weight: 800;
        letter-spacing: -0.05em;
        line-height: 1;
        color: #fff;
      }
      .phrase-story-stage {
        position: relative;
        width: min(52rem, 100%);
        min-height: clamp(5.5rem, 18vh, 9rem);
        display: grid;
        place-items: center;
      }
      .phrase-line {
        grid-area: 1 / 1;
        margin: 0;
        width: 100%;
        font-size: clamp(2.1rem, 5.8vw, 4.4rem);
        font-weight: 700;
        letter-spacing: -0.04em;
        line-height: 1.12;
        color: #fff;
        text-wrap: balance;
        opacity: 0;
        transform: translate3d(0, 28px, 0);
        will-change: opacity, transform;
        pointer-events: none;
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
        opacity: 0;
        transform: translate3d(0, 12px, 0);
        will-change: opacity, transform;
        pointer-events: none;
      }
      .phrase-story-actions.is-live {
        pointer-events: auto;
      }
      .phrase-story-hint {
        position: absolute;
        left: 50%;
        bottom: max(1.35rem, env(safe-area-inset-bottom, 0px));
        transform: translateX(-50%);
        margin: 0;
        font-size: 0.78rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.42);
        opacity: 0;
        transition: opacity 0.35s ease;
        pointer-events: none;
      }
      .phrase-story-hint.is-visible {
        opacity: 1;
      }
      .phrase-story-spacer {
        position: relative;
        z-index: 0;
        height: calc(var(--phrase-beats, 3) * 58svh);
        pointer-events: none;
      }
      body.phrase-story-active .sticky-buy {
        opacity: 0 !important;
        pointer-events: none !important;
        transform: translateY(110%) !important;
      }
      @media (max-width: 767px) {
        .phrase-line {
          font-size: clamp(1.85rem, 9vw, 2.55rem);
        }
        .phrase-story-sticky {
          padding-bottom: 4.5rem;
        }
        .phrase-story-spacer {
          height: calc(var(--phrase-beats, 3) * 52svh);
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
        .phrase-story-stage {
          display: grid;
          gap: 1.1rem;
          min-height: 0;
        }
        .phrase-line {
          position: static;
          grid-area: auto;
          opacity: 1 !important;
          transform: none !important;
        }
        .phrase-story-actions {
          opacity: 1 !important;
          transform: none !important;
          pointer-events: auto;
        }
        .phrase-story-spacer,
        .phrase-story-hint {
          display: none;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function lineOpacity(local) {
    // local 0..1 within a beat: rise, hold, fall — no overlap with neighbors
    if (local < 0.12) return smoothstep(0, 0.12, local);
    if (local < 0.72) return 1;
    if (local < 0.9) return 1 - smoothstep(0.72, 0.9, local);
    return 0;
  }

  function lineY(local) {
    if (local < 0.12) return 28 * (1 - smoothstep(0, 0.12, local));
    if (local < 0.72) return 0;
    if (local < 0.9) return -18 * smoothstep(0.72, 0.9, local);
    return -22;
  }

  function initStory(root) {
    const lines = Array.from(root.querySelectorAll("[data-phrase-index]"));
    const spacer = root.querySelector(".phrase-story-spacer");
    const actions = root.querySelector(".phrase-story-actions");
    const bundle = root.querySelector("#audio-bundle-note");
    const hint = root.querySelector(".phrase-story-hint");
    if (!lines.length || !spacer) return;

    const beats = lines.length;
    root.style.setProperty("--phrase-beats", String(beats));

    if (REDUCE.matches) {
      lines.forEach((el) => {
        el.style.opacity = "1";
        el.style.transform = "none";
      });
      if (actions) {
        actions.style.opacity = "1";
        actions.style.transform = "none";
        actions.classList.add("is-live");
      }
      return;
    }

    let ticking = false;
    let active = false;

    function render() {
      ticking = false;
      const rect = root.getBoundingClientRect();
      const total = root.offsetHeight - window.innerHeight;
      if (total <= 0) return;

      const scrolled = clamp(-rect.top, 0, total);
      const progress = scrolled / total;
      const raw = progress * beats;
      let anyVisible = 0;

      lines.forEach((el, i) => {
        const local = raw - i;
        let opacity = 0;
        let y = 28;
        if (local >= 0 && local <= 1) {
          opacity = lineOpacity(local);
          y = lineY(local);
        } else if (i === 0 && raw < 0) {
          opacity = 1;
          y = 0;
        } else if (i === beats - 1 && raw > beats) {
          opacity = 1;
          y = 0;
        }
        el.style.opacity = String(opacity);
        el.style.transform = `translate3d(0, ${y}px, 0)`;
        anyVisible = Math.max(anyVisible, opacity);
      });

      // CTAs hold on the opening beat, ease out, then return on the last beat
      if (actions) {
        const firstLocal = raw;
        const lastLocal = raw - (beats - 1);
        const open = 1 - smoothstep(0.55, 0.85, firstLocal);
        const close = smoothstep(0.28, 0.55, lastLocal);
        const cta = clamp(Math.max(open, close), 0, 1);
        actions.style.opacity = String(cta);
        actions.style.transform = `translate3d(0, ${(1 - cta) * 14}px, 0)`;
        actions.classList.toggle("is-live", cta > 0.4);
        if (bundle) {
          bundle.style.opacity = String(0.35 + cta * 0.5);
          bundle.style.transform = `translate3d(0, ${(1 - cta) * 10}px, 0)`;
        }
      }

      if (hint) {
        const showHint = progress < 0.08 && anyVisible > 0.7;
        hint.classList.toggle("is-visible", showHint);
      }

      const inPin = rect.top <= 0 && rect.bottom > window.innerHeight * 0.55;
      if (inPin !== active) {
        active = inPin;
        document.body.classList.toggle("phrase-story-active", active);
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
