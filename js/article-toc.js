// Highlights the "In this article" link for the section in view.
// Kept as an external file so the site CSP (nonce-only script-src) allows it.
(function() {
  const headings = document.querySelectorAll('.article-prose h2[id]');
  const links = document.querySelectorAll('.toc a');
  if (!headings.length || !links.length) return;
  const observer = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(l => l.classList.remove('toc-active'));
      const active = document.querySelector('.toc a[href="#' + e.target.id + '"]');
      if (active) active.classList.add('toc-active');
    });
  }, { rootMargin: '-20% 0px -70% 0px' });
  headings.forEach(h => observer.observe(h));
})();
