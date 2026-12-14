(() => {
  const header = document.querySelector('.site-header');
  const menu = header.querySelector('.mobile-menu-toggle');
  const nav = header.querySelector('.main-navigation');
  const menus = [...header.querySelectorAll('details')];
  const search = header.querySelector('.site-search');
  const results = header.querySelector('#site-search-results');
  const status = header.querySelector('#search-status');
  const french = document.documentElement.lang === 'fr';

  function closeOutside(target) {
    for (const disclosure of menus) {
      if (!disclosure.contains(target)) disclosure.open = false;
    }
    if (!search.contains(target)) {
      results.hidden = true;
      status.textContent = '';
    }
    if (!nav.contains(target) && !menu.contains(target)) {
      menu.setAttribute('aria-expanded', 'false');
    }
  }

  menu.hidden = false;
  menu.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') === 'true';
    closeOutside(null);
    menu.setAttribute('aria-expanded', String(!open));
  });
  document.addEventListener('click', event => {
    closeOutside(event.target.closest('a') ? null : event.target);
  });
  document.addEventListener('focusin', event => closeOutside(event.target));
  window.matchMedia('(max-width: 990px)').addEventListener('change', () => closeOutside(null));
  header.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const open = menus.find(disclosure => disclosure.open);
    if (open) {
      open.open = false;
      open.querySelector('summary').focus();
    } else if (!results.hidden) {
      search.querySelector('input').focus();
      results.hidden = true;
      status.textContent = '';
    } else if (menu.getAttribute('aria-expanded') === 'true') {
      menu.setAttribute('aria-expanded', 'false');
      menu.focus();
    }
  });

  if (!window.DDCNorthConfig?.searchEnabled) return;
  search.hidden = search.inert = false;
  const input = search.querySelector('input');
  const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Index the translated text in the page so search follows edits to the content.
  const entries = [...document.querySelectorAll('.menu-items a, .main-navigation > a')].map(link => {
    const title = (link.querySelector('strong') || link).textContent.trim();
    const description = link.querySelector('span')?.textContent || '';
    const text = document.getElementById(link.hash.slice(1)).textContent;
    return { title, description, href: link.hash, words: normalize([title, description, text].join(' ')) };
  });

  function renderSearch() {
    const query = normalize(input.value.trim());
    status.textContent = '';
    results.replaceChildren();
    results.hidden = !query;
    if (!query) return;
    const terms = query.split(/\s+/);
    const matches = entries.filter(entry => terms.every(term => entry.words.includes(term)));
    for (const entry of matches) {
      const link = document.createElement('a');
      link.href = entry.href;
      link.textContent = entry.title;
      if (entry.description) {
        const span = document.createElement('span');
        span.textContent = entry.description;
        link.append(span);
      }
      results.append(link);
    }
    if (!matches.length) {
      const message = document.createElement('p');
      message.textContent = french ? 'Aucun résultat. Essayez « cartes ».' : 'No results. Try “maps”.';
      results.append(message);
      status.textContent = message.textContent;
    } else {
      status.textContent = matches.length + (french ? ' résultat(s)' : ' result(s)');
    }
  }
  input.addEventListener('input', renderSearch);
  input.addEventListener('focus', renderSearch);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && !results.hidden) {
      event.preventDefault();
      results.querySelector('a')?.focus();
    }
  });
  search.addEventListener('submit', event => {
    event.preventDefault();
    renderSearch();
    results.querySelector('a')?.click();
  });
})();
