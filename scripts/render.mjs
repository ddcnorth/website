import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { renderPage } from '../src/page.mjs';

// Inline the existing artwork so header CSS can animate the six dots individually.
const headerLogo = (await readFile('assets/brand/ddcnorth-horizontal-black.svg', 'utf8')).trim();

// Browsers can keep these files for four hours. Refresh their URLs on change.
async function versionedAsset(name) {
  const hash = createHash('sha256').update(await readFile(name)).digest('hex').slice(0, 12);
  return `${name}?v=${hash}`;
}
const assets = {
  site: await versionedAsset('assets/site.css'),
  globe: await versionedAsset('assets/globe.js'),
};

// All translations are plain text, including those used in HTML attributes.
function escapeText(key, value) {
  if (typeof value !== 'string') return value;
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

for (const [lang, path] of [['en', 'index.html'], ['fr', 'fr/index.html']]) {
  const copy = JSON.parse(await readFile(`src/${lang}.json`, 'utf8'), escapeText);
  const html = renderPage(lang, copy, headerLogo, assets);
  if (html.includes('undefined')) throw new Error(`Missing translation in src/${lang}.json`);
  if (process.argv.includes('--check')) {
    if (html !== await readFile(path, 'utf8')) throw new Error(`Regenerate ${path} with npm run build`);
  } else {
    await writeFile(path, html);
  }
}
