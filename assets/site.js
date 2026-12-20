(() => {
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
  if (!copy) return;
  let reset;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    clearTimeout(reset);
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(address.textContent.trim());
      copy.classList.add('copied');
      status.classList.add('sr-only');
      status.textContent = status.dataset.copied;
      reset = setTimeout(() => {
        copy.classList.remove('copied');
        status.textContent = '';
      }, 2500);
    } catch {
      // The clipboard API may be blocked, including on non-HTTPS previews.
      copy.classList.remove('copied');
      window.getSelection().selectAllChildren(address);
      status.classList.remove('sr-only');
      status.textContent = status.dataset.manual;
    }
  });
})();

// Leave scrolling, touch gestures and keyboard navigation to the browser.
// A fixed thumb follows each scroller without changing its content width.
(() => {
  if (!window.ResizeObserver || !CSS.supports('scrollbar-width', 'none')) return;
  const page = document.scrollingElement;
  const forced = matchMedia('(forced-colors: active)');
  const scrollers = [page, ...document.querySelectorAll(
    '.chapter-links, #story-info, .main-navigation, #site-search-results'
  )];
  const active = {};
  for (const el of scrollers) {
    const horizontal = el.matches('.chapter-links');
    const axis = horizontal ? 'horizontal' : 'vertical';
    const position = horizontal ? 'scrollLeft' : 'scrollTop';
    const pointer = horizontal ? 'clientX' : 'clientY';
    const thumb = document.createElement('span');
    thumb.className = 'scroll-thumb ' + axis;
    thumb.setAttribute('aria-hidden', 'true');
    // Native modal dialogs are above the document's stacking contexts.
    (el.closest('dialog') || document.body).append(thumb);
    el.classList.add('overlay-scroll');
    let timer, drag, scale;

    function hide() {
      if (!drag) thumb.classList.remove('visible');
    }
    function show() {
      if (forced.matches) return;
      const size = horizontal ? el.clientWidth : el.clientHeight;
      const total = horizontal ? el.scrollWidth : el.scrollHeight;
      if (!size || total <= size || (el === page && getComputedStyle(document.body).overflowY === 'hidden')) {
        hide();
        return;
      }
      const box = el === page ? { top: 0, right: innerWidth } : el.getBoundingClientRect();
      const length = Math.min(size * .9, Math.max(32, size * size / total));
      scale = (total - size) / (size - length);
      const offset = Math.max(0, Math.min(size - length, el[position] / scale));
      thumb.style[horizontal ? 'width' : 'height'] = length + 'px';
      thumb.style.left = (horizontal ? box.left + offset : box.right - 14) + 'px';
      thumb.style.top = (horizontal ? box.bottom - 14 : box.top + offset) + 'px';
      if (active[axis] !== thumb) {
        active[axis]?.classList.remove('visible');
        active[axis] = thumb;
      }
      thumb.classList.add('visible');
      clearTimeout(timer);
      timer = setTimeout(hide, 950);
    }
    const target = el === page ? window : el;
    target.addEventListener('scroll', show, { passive: true });
    target.addEventListener('pointermove', event => {
      if (event.pointerType !== 'mouse' || drag || !(event.target instanceof Element)) return;
      if (event.target.closest('.scroll-thumb')) return;
      if (el === page && event.target.closest('.main-navigation, dialog[open], #site-search-results')) return;
      const edge = el === page ? innerWidth : el.getBoundingClientRect()[horizontal ? 'bottom' : 'right'];
      if (Math.abs(edge - event[horizontal ? 'clientY' : 'clientX']) <= 18) show();
    });
    new ResizeObserver(hide).observe(el);
    if (el !== page) window.addEventListener('scroll', hide, { passive: true });

    thumb.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      thumb.setPointerCapture(event.pointerId);
      drag = { start: event[pointer], offset: el[position] };
    });
    thumb.addEventListener('pointermove', event => {
      if (drag) el[position] = drag.offset + (event[pointer] - drag.start) * scale;
      else show();
    });
    thumb.addEventListener('lostpointercapture', () => {
      drag = null;
      show();
    });
    thumb.addEventListener('click', event => event.stopPropagation());
  }
})();
