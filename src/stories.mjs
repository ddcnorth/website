const arrow = '<svg class="icon arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>';
const number = index => String(index + 1).padStart(2, '0');

export function collection(stories, ui, root) {
  return {
    route: 'stories/',
    title: ui.title + ' | DDC North',
    description: ui.intro,
    content: `    <div class="story-heading">
      <div class="wrap">
        <h1>${ui.title}<span class="period">.</span></h1>
        <p>${ui.intro}</p>
      </div>
    </div>
    <div class="wrap">
${stories.map(story => `      <article>
        <a class="story-card" href="${story.slug}/">
          <div class="story-cover"><img src="${root}assets/stories/${story.slug}/${story.cover}" alt=""></div>
          <div>
            <h2>${story.title}</h2>
            <p>${story.summary}</p>
            <span class="text-link">${ui.read} ${arrow}</span>
          </div>
        </a>
      </article>`).join('\n')}
    </div>`,
  };
}

// The standalone project uses the first sample. The page also links each
// value to the corresponding field in the interactive layer stack.
function sampleText(text, media, html = false) {
  if (!media.readings) return text;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!Object.hasOwn(media.readings, name)) throw new Error(`Unknown survey reading ${name}`);
    const value = media.readings[name];
    return html ? `<strong data-reading="${name}">${value}</strong>` : value;
  });
}

export function article(story, ui, root, lang) {
  const { slug, scenes, title, summary } = story;
  const folder = root + 'assets/stories/' + slug + '/';
  return {
    route: `stories/${slug}/`, article: true, title: title + ' | DDC North', description: summary,
    content: `    <article class="story" data-assets="${folder}"${story.reader ? ` data-reader="${story.reader}"` : ''}>
      <div class="story-heading">
        <div class="wrap">
          <h1>${title}<span class="period">.</span></h1>
          <p>${summary}</p>
        </div>
      </div>
      <nav class="chapters" aria-label="${ui.chapters}">
        <div class="wrap">
          <a class="chapter-brand" href="../../" aria-label="${ui.home}"></a>
          <div class="chapter-links">
${scenes.map((s, i) => `          <a href="#${s.id}"><span aria-hidden="true">${number(i)}</span> <span>${s.label}</span></a>`).join('\n')}
          </div>
          <button class="info-open" type="button" aria-label="${ui.info}" title="${ui.info}" aria-haspopup="dialog" aria-controls="story-info" hidden>
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M11 11h1v5h1M12 7.5v.2"/></svg>
          </button>
        </div>
      </nav>
      <div class="chapter-list">
${scenes.map(({ id, title, text, paragraphs = [], decision, media, href, visibleLayerIds = [] }, i) => `        <section class="chapter section" data-side="${media.side === 'left' ? 'left' : 'right'}" id="${id}" aria-labelledby="${id}-title" data-layers="${visibleLayerIds.join(' ')}">
          <figure class="chapter-art"${media.panel ? ` data-panel="${media.panel}"` : ''}${media.compare ? ` data-compare="${folder}${media.compare}" data-left="${media.left}" data-right="${media.right}"` : ''}${media.alternate ? ` data-alternate="${folder}${media.alternate}" data-alternate-label="${media.alternateLabel}"` : ''}>
            <div class="story-image">
              <img src="${folder}${media.image}" alt="${media.alt}"${i ? ' loading="lazy"' : ''}>${media.compare ? `
              <img src="${folder}${media.compare}" alt="${media.right}">` : ''}
            </div>
          </figure>
          <div class="chapter-copy">
            <p class="story-label">${number(i)} / ${scenes[i].label}</p>
            <h2 id="${id}-title">${title}</h2>
${[text, ...paragraphs].map((p, j) => media.stepTitles?.[j - 1]
  ? `            <div class="story-beat"><h3>${media.stepTitles[j - 1]}</h3><p>${sampleText(p, media, true)}</p>${decision && j === paragraphs.length ? `<p class="next-decision">${decision}</p>` : ''}</div>`
  : `            <p>${sampleText(p, media, true)}</p>`).join('\n')}${href ? `
            <a class="text-link exercise" href="${href}" target="_blank" rel="noopener">${ui.exercise} ${arrow}</a>` : ''}
          </div>
        </section>`).join('\n')}
      </div>
      <section class="story-close section">
        <div class="wrap">
          <h2>${story.takeaway || ui.takeaway}</h2>
          <p>${story.conclusion}</p>${story.invitation ? `
          <a class="text-link invitation" href="../../#contact">${story.invitation} ${arrow}</a>` : ''}
          <a class="text-link" href="../">${ui.return} ${arrow}</a>
        </div>
        <details class="wrap info-fallback">
          <summary class="text-link">${ui.info}</summary>
          <div class="info-body">
            <p><strong>${story.series}</strong><br>${story.region}</p>
            <p>${lang === 'en'
              ? `<a class="chapter-language" lang="fr" hreflang="fr" href="${root}fr/stories/${slug}/">Lire ce chapitre en français</a>`
              : `<a class="chapter-language" lang="en" hreflang="en" href="${root}stories/${slug}/">Read this chapter in English</a>`}</p>
${story.publishedProject ? `            <p><a class="chapter-project" href="https://pgmaps.ahmadjalil.com/projects/ddcnorth-${slug}?lang=${lang}&amp;scene=${scenes[0].id}">${lang === 'en' ? 'Open the full map' : 'Ouvrir la carte complète'}</a></p>
` : ''}            <h3>${ui.sources}</h3>
            <p>${story.sourceNote}</p>
${story.links.map(link => `            <p><a href="${link.href}">${link.label}</a></p>`).join('\n')}
          </div>
        </details>
      </section>
      <dialog id="story-info" aria-labelledby="story-info-title">
        <div class="info-header">
          <h2 id="story-info-title">${ui.info}</h2>
          <form method="dialog">
            <button autofocus aria-label="${ui.close}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg></button>
          </form>
        </div>
      </dialog>
    </article>`,
  };
}

// PGMaps' story-map-v1 envelope. The website and Projects use the same
// narrative and layer order. Only the website-specific controls stay behind.
export function projectPackage(story, lang, origin = 'https://ddcnorth.com') {
  const { slug, title, summary, sourceNote, region, links, conclusion, project } = story;
  const { layers, places = [], map, ...metadata } = project;
  const scenes = story.scenes.map(({ media, href, decision, ...scene }, i) => ({
    ...scene, text: sampleText(scene.text, media),
    paragraphs: scene.paragraphs?.map(p => sampleText(p, media)).concat(decision ? [decision] : []),
    kicker: number(i) + ' · ' + scene.label, focus: scene.label, placeIds: scene.placeIds ?? [],
  }));
  const last = scenes[scenes.length - 1];
  last.paragraphs = [...(last.paragraphs || []), conclusion];
  return {
    version: 1, defaultLocale: lang, slug: `ddcnorth-${slug}-${lang}`, kind: 'map-story', title, region, summary,
    sourceNote, ...metadata, links, details: [conclusion],
    layers: layers.map(({ id, label, geometry }) => ({ id, label, type: geometry === 'point' ? 'point' : 'boundary', checked: scenes[0].visibleLayerIds.includes(id) })),
    scenes, files: [{ label: title, detail: 'story-map-v1' }],
    workspace: {
      type: 'story-map', schema: 'story-map-v1', accent: '#0b2b4a', map, places,
      options: {
        layout: 'sidecar', sidecarVariant: 'docked', storyCover: false, chapterNavigation: true, sectionUrl: true,
        // Leave the comparison slider accessible in a narrow sidecar.
        legendCollapsed: scenes.some(scene => scene.comparison) ? 'always' : 'auto',
      },
      layers: layers.map(({ label, data, ...layer }) => ({
        idProperty: 'id', fillOpacity: layer.category ? 0.88 : 0.36, lineColor: '#0b2b4a', lineOpacity: 0.65,
        lineWidth: 0.7, ...layer, data: `${origin}/assets/stories/${slug}/${data}`,
      })),
    },
  };
}
