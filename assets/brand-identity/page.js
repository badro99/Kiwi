(() => {
  const toast = document.getElementById('toast');
  function showToast(msg) {
    toast.innerHTML = msg;
    toast.classList.add('in');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove('in'), 2200);
  }
  // Click a color → copy its hex
  document.querySelectorAll('[data-hex]').forEach(el => {
    el.addEventListener('click', () => {
      const hex = el.dataset.hex;
      if (navigator.clipboard) navigator.clipboard.writeText(hex);
      showToast(`Couleur copiée <span class="mint">${hex}</span>`);
    });
  });
  // Download-kit button (mock — real kit would be hosted)
  document.getElementById('download-kit')?.addEventListener('click', (e) => {
    e.preventDefault();
    showToast('Contactez <span class="mint">invest@kiwi-os.com</span> pour le kit');
  });
})();
