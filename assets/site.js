(() => {
  const french = document.documentElement.lang === 'fr';
  document.querySelector('#year').textContent = new Date().getFullYear();

  // Preserve the selected section on both static hosts, including /website/fr/.
  function syncLanguage() {
    for (const link of document.querySelectorAll('.language-options a')) {
      link.hash = location.hash;
    }
  }

  // Keep the public section URLs working, including a second visit to a collapsed item.
  function revealItem(hash) {
    const target = document.getElementById(hash.slice(1));
    if (target?.matches('.item-list details')) target.open = true;
  }
  function followFragment() {
    revealItem(location.hash);
    syncLanguage();
  }
  followFragment();
  window.addEventListener('hashchange', followFragment);
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) revealItem(link.hash);
  });

  // Directly opening a row also makes that row shareable, without scrolling the page.
  for (const item of document.querySelectorAll('.item-list details')) {
    item.addEventListener('toggle', () => {
      const selected = location.hash === '#' + item.id;
      if (selected === item.open) return;
      const target = item.open ? item : item.closest('section');
      history.replaceState(null, '', '#' + target.id);
      syncLanguage();
    });
  }

  const address = document.getElementById('email-address');
  const copy = document.querySelector('.copy-email');
  const status = document.querySelector('.copy-status');
  let reset;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    clearTimeout(reset);
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(address.textContent.trim());
      copy.classList.add('copied');
      status.classList.add('sr-only');
      status.textContent = french ? 'Adresse copiée.' : 'Email address copied.';
      reset = setTimeout(() => {
        copy.classList.remove('copied');
        status.textContent = '';
      }, 2500);
    } catch {
      // The clipboard API may be blocked, including on non-HTTPS previews.
      copy.classList.remove('copied');
      window.getSelection().selectAllChildren(address);
      status.classList.remove('sr-only');
      status.textContent = french
        ? 'Adresse sélectionnée. Utilisez la commande Copier.'
        : 'Address selected. Use your device’s Copy command.';
    }
  });
})();
