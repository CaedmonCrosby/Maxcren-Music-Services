(() => {
  const hero = document.querySelector(".article-hero");
  const tag = document.querySelector(".article-tag");
  const backLink = document.querySelector(".back-link");
  const outer = document.querySelector(".article-outer");

  if (!hero || !tag || !backLink || !outer) return;

  const style = document.createElement("style");
  style.textContent = `
    .article-standard-hero { text-align: center; }
    .article-standard-hero .back-link { justify-content: center; }
    .article-standard-hero h1 { margin-left: auto; margin-right: auto; }
    .article-standard-hero .article-byline { justify-content: center; }
    .article-standard .article-outer { max-width: 1200px; grid-template-columns: 240px minmax(0, 900px); gap: clamp(2.5rem, 5vw, 4rem); justify-content: center; }
    .article-standard .toc { position: sticky; top: calc(var(--nav-height) + 2rem); }
    .article-standard .article-prose { max-width: none; }
    .article-standard .article-tag { color: #00ff9d; background: rgba(0,255,157,0.08); border-color: rgba(0,255,157,0.2); }
    @media (max-width: 900px) {
      .article-standard .article-outer { grid-template-columns: 1fr; gap: 2rem; }
      .article-standard .toc { position: static; }
    }
  `;
  document.head.appendChild(style);

  document.documentElement.classList.add("article-standard");
  tag.textContent = "MASTERING";
  tag.setAttribute("aria-label", "Article category: Mastering");
  backLink.textContent = "All articles";
  backLink.insertAdjacentHTML("afterbegin", '<i class="fas fa-arrow-left" aria-hidden="true"></i> ');
  hero.classList.add("article-standard-hero");
  outer.classList.add("article-standard-outer");
})();
