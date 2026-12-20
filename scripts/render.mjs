import { travelReadings } from './stories/decision-model.mjs';
import { formatReadings } from './stories/surface-grid.mjs';
import {storyText, readStoryLanguages} from './stories/language.mjs';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { renderPage } from '../src/page.mjs';
import { collection, article, projectPackage } from '../src/stories.mjs';

// Inline the existing artwork so header CSS can animate the six dots individually.
const headerLogo = (await readFile('assets/brand/ddcnorth-horizontal-black.svg', 'utf8')).trim();

// Browsers can keep these files for four hours. Refresh their URLs on change.
async function versionedAsset(name, ...dependencies) {
  const hash = createHash('sha256');
  for (const file of [name, ...dependencies]) hash.update(await readFile(file));
  return `${name}?v=${hash.digest('hex').slice(0, 12)}`;
}
const assets = {
  site: await versionedAsset('assets/site.css'),
  footer: await versionedAsset('assets/footer.css'),
  header: await versionedAsset('assets/header.js'),
  behavior: await versionedAsset('assets/site.js'),
  globe: await versionedAsset('assets/globe.js'),
  storiesCss: await versionedAsset('assets/stories.css'),
  // Lazy story modules inherit the reader's query string.
  storiesJs: await versionedAsset('assets/stories.js', 'assets/story-map/forest-3d.js', 'assets/story-map/decision-live.js'),
};

// All translations are plain text, including those used in HTML attributes.
function escapeText(key, value) {
  if (typeof value !== 'string') return value;
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

async function emit(path, contents) {
  if (process.argv.includes('--check')) {
    if (contents !== await readFile(path, 'utf8')) throw new Error(`Regenerate ${path} with npm run build`);
  } else {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }
}

// An imported project requests its layers from the deployment it came from.
// Published packages and local checks always use the canonical website.
const { CF_PAGES_BRANCH, CF_PAGES_URL } = process.env;
const preview = CF_PAGES_BRANCH && CF_PAGES_BRANCH !== 'main' && CF_PAGES_URL && !process.argv.includes('--check')
  ? new URL(CF_PAGES_URL).origin : undefined;
const names = (await readdir('src/stories')).filter(name => name.endsWith('.json')).sort();
const keyPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function loadStory(name, lang) {
  const slug = name.slice(0, -5);
  if (!keyPattern.test(slug)) throw new Error(`Invalid story slug: ${slug}`);
  const raw = await readFile(`src/stories/${name}`, 'utf8');
  const story = JSON.parse(raw, (key, value) => {
    if (value && typeof value === 'object' && ('en' in value || 'fr' in value)) {
      if (!value.en || !value.fr) throw new Error(`Missing translation: ${slug}.${key}`);
      return value[lang];
    }
    return value;
  });
  const checkAsset = async file => {
    if (!/^[\w-]+\.[\w-]+$/.test(file)) throw new Error(`Invalid asset: ${slug}/${file}`);
    await access(`assets/stories/${slug}/${file}`);
  };
  await checkAsset(story.cover);
  const ids = new Set(['main', 'top', 'navigation', 'year', 'story-info', 'story-info-title']);
  if (!story.scenes.length) throw new Error(`Empty story: ${slug}`);
  for (const scene of story.scenes) {
    if (!keyPattern.test(scene.id) || ids.has(scene.id)) throw new Error(`Invalid chapter: ${slug}/${scene.id}`);
    ids.add(scene.id);
    await checkAsset(scene.media.image);
    if (scene.media.compare) await checkAsset(scene.media.compare);
    const titles = scene.media.stepTitles;
    if (titles && (titles.length !== scene.paragraphs?.length ||
        (scene.media.compare ? titles.length !== 2 : !scene.media.panel || !titles.length))) {
      throw new Error(`Invalid chapter steps in ${slug}/${scene.id}`);
    }
    if (scene.media.panel === 'reach' && story.reader === 'decisions') {
      scene.media.readings = travelReadings(JSON.parse(await readFile(`assets/stories/${slug}/decisions.json`, 'utf8')));
    } else if (titles && scene.paragraphs.some(text => text.includes('{{'))) {
      const { samples } = JSON.parse(await readFile(`assets/stories/${slug}/survey.json`, 'utf8'));
      scene.media.readings = formatReadings(samples[0], lang);
    }
    if (scene.media.alternate) {
      if (!scene.media.compare || !scene.media.alternateLabel) throw new Error('Incomplete comparison in ' + slug);
      await checkAsset(scene.media.alternate);
    }
  }
  for (const {href} of [...story.links, ...story.scenes]) {
    if (href && new URL(href).protocol !== 'https:') throw new Error(`Expected HTTPS in ${slug}`);
  }
  if (story.project) {
    const layers = story.project.layers;
    for (const layer of layers) await checkAsset(layer.data);
    for (const scene of story.scenes) {
      if (!scene.visibleLayerIds.every(id => layers.some(layer => layer.id === id))) {
        throw new Error(`Unknown map layer: ${slug}/${scene.id}`);
      }
    }
  }
  return { ...story, slug };
}

for (const lang of ['en', 'fr']) {
  const locale = lang === 'en' ? '' : 'fr/';
  const copy = JSON.parse(await readFile(`src/${lang}.json`, 'utf8'), escapeText);
  async function page(options = {}) {
    const html = renderPage(lang, copy, headerLogo, assets, options);
    const path = locale + (options.route || '') + 'index.html';
    if (html.includes('undefined')) throw new Error(`Missing translation in ${path}`);
    await emit(path, html);
  }
  await page();
  const stories = [];
  for (const name of names) {
    const story = await loadStory(name, lang);
    const { slug } = story;
    if (story.project) {
      const pkg = projectPackage(story, lang, preview);
      if (lang === 'en') {
        const french = projectPackage(await loadStory(name, 'fr'), 'fr', preview);
        const english = storyText(pkg);
        const fr = Object.fromEntries(Object.entries(storyText(french)).filter(([key, value]) => english[key] !== value));
        const combined = { ...pkg, slug: `ddcnorth-${slug}`, ...readStoryLanguages(pkg, {defaultLocale:'en', translations:{fr}}) };
        await emit(`stories/${slug}/${slug}.json`, JSON.stringify(combined, null, 2) + '\n');
      }
      await emit(`${locale}stories/${slug}/${slug}-${lang}.json`, JSON.stringify(pkg, null, 2) + '\n');
    }
    const escaped = JSON.parse(JSON.stringify(story), escapeText);
    stories.push(escaped);
    await page(article(escaped, { ...copy.stories, home: copy.home }, locale ? '../../../' : '../../', lang));
  }
  await page(collection(stories, copy.stories, locale ? '../../' : '../'));
}
