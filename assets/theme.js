// Resolve the preference before loading the stylesheets, including on language changes.
(() => {
  const key = 'ddcnorth-theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const color = document.querySelector('meta[name="theme-color"]');
  let preference;
  let toggle;
  function readPreference() {
    try {
      const saved = localStorage.getItem(key);
      preference = ['light', 'dark'].includes(saved) ? saved : null;
    } catch {
      // Storage may be blocked. The switch still works for this page.
    }
  }
  function apply() {
    const dark = preference ? preference === 'dark' : system.matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    color.content = dark ? '#071C30' : '#FAFBFD';
    if (!toggle) return;
    const french = root.lang === 'fr';
    toggle.title = dark
      ? (french ? 'Passer au mode clair' : 'Switch to light mode')
      : (french ? 'Passer au mode sombre' : 'Switch to dark mode');
    toggle.setAttribute('aria-label', toggle.title);
  }
  readPreference();
  apply();
  system.addEventListener('change', apply);
  window.addEventListener('storage', () => { readPreference(); apply(); });
  window.addEventListener('pageshow', () => { readPreference(); apply(); });
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.querySelector('.theme-toggle');
    const compact = window.matchMedia('(max-width: 374px)');
    const languages = document.querySelector('.language-switch');
    const mobileSlot = document.querySelector('.mobile-appearance');
    function placeToggle() {
      if (compact.matches) mobileSlot.append(toggle);
      else languages.before(toggle);
    }
    placeToggle();
    compact.addEventListener('change', placeToggle);
    toggle.addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      apply();
      try { localStorage.setItem(key, preference); } catch { /* Session only. */ }
    });
    apply();
    toggle.hidden = false;
  });
})();
