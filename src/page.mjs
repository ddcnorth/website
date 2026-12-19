const email = 'info@ddcnorth.com';
// Keep legacy fragment IDs and icon filenames independent of the translated text.
const serviceKeys = ['data', 'planning', 'digital', 'ai', 'support'];
const stepIcons = ['understand', 'build', 'hand-over'];

export function renderPage(lang, copy, headerLogo, assets, page = {}) {
  const alternate = lang === 'en' ? 'fr' : 'en';
  const { route = '', title = copy.title, description = copy.description } = page;
  const locale = lang === 'fr' ? 'fr/' : '';
  const root = '../'.repeat((locale + route).split('/').length - 1);
  const home = route ? root + locale : '';
  const canonical = 'https://ddcnorth.com/' + locale + route;
  const current = code => lang === code ? ' aria-current="page"' : '';
  const services = serviceKeys.map(key => ({ id: 'service-' + key, ...copy.services[key] }));
  const steps = stepIcons.map(icon => ({ icon, ...copy.steps[icon] }));

  return `<!doctype html>
<!-- Generated from src/page.mjs and src/${lang}.json. Run npm run build to refresh. -->
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#FAFBFD">
  <script src="${root}assets/theme.js"></script>
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:type" content="${page.article ? 'article' : 'website'}">
  <meta property="og:site_name" content="DDCNorth">
  <meta property="og:locale" content="${lang}_CA">
  <meta property="og:locale:alternate" content="${alternate}_CA">
  <meta property="og:url" content="${canonical}">
  <link rel="canonical" href="${canonical}">
  <link rel="alternate" hreflang="en" href="https://ddcnorth.com/${route}">
  <link rel="alternate" hreflang="fr" href="https://ddcnorth.com/fr/${route}">
  <link rel="alternate" hreflang="x-default" href="https://ddcnorth.com/${route}">
  <link rel="icon" href="${root}assets/brand/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="${root}assets/fonts/InterDisplay-Medium.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${root}assets/foundations.css">
  <link rel="stylesheet" href="${root}${assets.site}">
  <link rel="stylesheet" href="${root}assets/header.css">
  <link rel="stylesheet" href="${root}assets/footer.css">
  <script src="${root}assets/config.js" defer></script>
  <script src="${root}${assets.header}" defer></script>
  <script src="${root}${assets.behavior}" defer></script>
${route ? `  <link rel="stylesheet" href="${root}${assets.storiesCss}">` : `  <script src="${root}${assets.globe}" defer></script>`}${page.article ? `
  <script src="${root}${assets.storiesJs}" defer></script>` : ''}
</head>
<body id="top">
  <a class="skip-link" href="#main">${copy.skip}</a>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="site-brand" href="${home || './'}" aria-label="${copy.home}">${headerLogo}</a>
      <button class="mobile-menu-toggle" type="button" aria-controls="navigation" aria-expanded="false" aria-label="Menu" hidden>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20M2 12h20M2 19h20"/></svg><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>
      </button>
      <nav class="main-navigation" id="navigation" aria-label="${copy.navigation}">
        <details class="nav-menu" name="navigation">
          <summary>${copy.servicesMenu} <svg class="chevron icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg></summary>
          <div class="dropdown">
            <div class="wrap">
              <div class="menu-items">
${services.map(({ id, name, menu }) => `                <a href="${home}#${id}"><strong>${name}</strong><span>${menu}</span></a>`).join('\n')}
              </div>
              <a class="text-link" href="${home}#services">${copy.allServices} <svg class="icon arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg></a>
            </div>
          </div>
        </details>
        <a href="${home}#approach">${copy.approach}</a>
        <a href="${home}stories/"${route ? ` aria-current="${page.article ? 'location' : 'page'}"` : ''}>${copy.stories.title}</a>
        <a href="${home}#about">${copy.about}</a>
        <a class="button mobile-contact" href="${home}#contact">${copy.contact}</a>
      </nav>
      <div class="utilities">
        <form class="site-search" role="search" hidden inert>
          <label class="sr-only" for="site-search-input">${copy.searchLabel}</label>
          <input id="site-search-input" type="search" placeholder="${copy.search}" autocomplete="off" aria-controls="site-search-results">
          <button type="submit" aria-label="${copy.search}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg></button>
          <div id="site-search-results" hidden></div>
          <div id="search-status" data-empty="${copy.noResults}" data-results="${copy.results}" class="sr-only" role="status"></div>
        </form>
        <button type="button" class="theme-toggle" data-light="${copy.toLight}" data-dark="${copy.toDark}" aria-label="${copy.darkMode}" hidden>
          <svg class="icon moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 14.1A9.2 9.2 0 0 1 9.9 3.4 9.2 9.2 0 1 0 20.6 14.1Z"/></svg>
          <svg class="icon sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 1v2.3M12 20.7V23M1 12h2.3M20.7 12H23M4.2 4.2l1.7 1.7M18.1 18.1l1.7 1.7M4.2 19.8l1.7-1.7M18.1 5.9l1.7-1.7"/></svg>
        </button>
        <nav class="language-switch" aria-label="${copy.language}">
          <details class="language-picker" name="navigation">
            <summary aria-label="${copy.languageSelected}">
              <svg class="icon globe" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9.3225"/>
                <path d="M12 2.565C13.3638 3.75651 14.4588 5.22416 15.2126 6.87077C15.9664 8.51737 16.3618 10.3053 16.3725 12.1163C16.3725 18.1875 13.6425 19.9913 12 21.2063"/>
                <path d="M12 2.565C10.6342 3.75547 9.53699 5.22267 8.78123 6.86933C8.02546 8.51598 7.62834 10.3045 7.61621 12.1163C7.61621 18.1875 10.3462 19.9913 11.9887 21.2063"/>
                <path d="M3.88867 7.40625H20.1562M12 2.565V21.2063M4.1438 16.9988H19.8675M2.67749 12.1162L21.3225 11.8837"/>
              </svg>
            </summary>
            <div class="language-options">
              <a href="${lang === 'en' ? './' : root + route}" lang="en" hreflang="en"${current('en')}>English</a>
              <a href="${lang === 'fr' ? './' : root + 'fr/' + route}" lang="fr" hreflang="fr"${current('fr')}>Français</a>
            </div>
          </details>
        </nav>
        <a class="button desktop-contact" href="${home}#contact">${copy.contact}</a>
      </div>
    </div>
  </header>
  <main id="main">
${page.content ?? `    <section class="hero" aria-labelledby="hero-title">
      <div class="wrap">
        <h1 id="hero-title">${copy.headline}<br>${copy.headlineEnd}<span class="period">.</span></h1>
        <p>${copy.intro}</p>
        <a class="button" href="${home}#services">${copy.servicesLink}</a>
        <div class="hero-art">
          <button type="button" class="map-toggle" data-globe="${copy.globe}" data-location="${copy.location}" aria-label="${copy.map}" hidden>
            <span class="map-stage" aria-hidden="true">
              <span class="map-bounds"></span>
              <span class="map-renderer"></span>
            </span>
            <span class="map-hint" aria-hidden="true">
              <svg class="icon" viewBox="0 0 24 24"><path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17"/></svg>
              <svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.5" ry="10"/><path d="M2 12h20"/></svg>
            </span>
          </button>
        </div>
      </div>
    </section>

    <section class="wrap directory section" id="services" aria-labelledby="services-title">
      <div class="directory-intro">
        <h2 id="services-title">${copy.servicesTitle}</h2>
        <a class="text-link" href="${home}#contact">${copy.project}</a>
      </div>
      <div class="item-list">
${services.map(({ id, name, description, body }) => `        <details id="${id}" name="service">
          <summary>
            <span class="item-name">${name}</span>
            <span class="description">${description}</span>
            <span class="plus" aria-hidden="true"></span>
          </summary>
          <div class="item-content"><p>${body}</p></div>
        </details>`).join('\n')}
      </div>
    </section>

    <section class="approach section" id="approach" aria-labelledby="approach-title">
      <div class="wrap">
        <h2 id="approach-title">${copy.approach}</h2>
        <div class="steps">
${steps.map(({ icon, title, body }) => `          <article>
            <img src="${root}assets/brand/${icon}.svg" width="56" height="56" alt="">
            <h3>${title}</h3>
            <p>${body}</p>
          </article>`).join('\n')}
        </div>
      </div>
    </section>

    <section class="about section" id="about" aria-labelledby="about-title">
      <div class="wrap split">
        <div>
          <h2 id="about-title">${copy.about}</h2>
          <p>${copy.aboutText}</p>
        </div>
        <div id="contact">
          <h2>${copy.contact}</h2>
          <p>${copy.contactText}</p>
          <div class="email">
            <a id="email-address" href="mailto:${email}">${email}</a>
            <button type="button" class="copy-email" aria-label="${copy.copyEmail}" title="${copy.copyEmail}" aria-describedby="email-address" hidden>
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg>
              <svg class="icon check" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5 11-11"/></svg>
            </button>
          </div>
          <div class="copy-status sr-only" data-copied="${copy.copied}" data-manual="${copy.manualCopy}" role="status"></div>
        </div>
      </div>
    </section>`}
  </main>
  <footer class="site-footer">
    <div class="wrap footer-bar">
      <a class="footer-brand" href="${home || '#top'}" aria-label="${copy.home}"><img src="${root}assets/brand/ddcnorth-horizontal-white.svg" width="220" height="42" alt="DDCNorth"></a>
      <p>© <span id="year">2026</span> DDC North Inc.</p>
      <p class="footer-location">${copy.location}</p>
      <a class="text-link" href="https://ddcnorth.com/access/">${copy.access}</a>
    </div>
  </footer>
</body>
</html>
`;
}
