// GoFundMe donate modal — loaded by all pages with a donate button

document.addEventListener('DOMContentLoaded', function () {
  const donateBtn = document.getElementById('donate-btn');
  const modal = document.getElementById('donate-modal');
  if (!donateBtn || !modal) return;

  const closeBtn = modal.querySelector('.close');
  const widget = modal.querySelector('.gfm-embed');

  function ensureDonateWidget() {
    if (!widget || widget.dataset.loaded === 'true') return;
    if (!document.getElementById('gofundme-embed-script')) {
      const script = document.createElement('script');
      script.id = 'gofundme-embed-script';
      script.src = 'https://www.gofundme.com/static/js/embed.js';
      script.async = true;
      document.body.appendChild(script);
    }
    widget.dataset.loaded = 'true';
  }

  function closeDonateModal() {
    modal.style.display = 'none';
  }

  donateBtn.addEventListener('click', function (event) {
    event.preventDefault();
    modal.style.display = 'block';
    ensureDonateWidget();
  });

  closeBtn?.addEventListener('click', closeDonateModal);

  window.addEventListener('click', (event) => {
    if (event.target === modal) closeDonateModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.style.display !== 'none') closeDonateModal();
  });

  // Pause other audio-proof players when one starts playing
  const audioProofPlayers = Array.from(document.querySelectorAll('.audio-proof audio'));
  audioProofPlayers.forEach(function (player) {
    player.addEventListener('play', function () {
      audioProofPlayers.forEach(function (other) {
        if (other !== player && !other.paused) other.pause();
      });
    });
  });
});
