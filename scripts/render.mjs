import { readFile, writeFile } from 'node:fs/promises';
import { renderPage } from '../src/page.mjs';

// Inline the existing artwork so header CSS can animate the six dots individually.
const headerLogo = (await readFile('assets/brand/ddcnorth-horizontal-black.svg', 'utf8')).trim();

// All translations are plain text, including those used in HTML attributes.
function escapeText(key, value) {
  if (typeof value !== 'string') return value;
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

for (const [lang, path] of [['en', 'index.html'], ['fr', 'fr/index.html']]) {
  const copy = JSON.parse(await readFile(`src/${lang}.json`, 'utf8'), escapeText);
  const html = renderPage(lang, copy, headerLogo);
  if (html.includes('undefined')) throw new Error(`Missing translation in src/${lang}.json`);
  if (process.argv.includes('--check')) {
    if (html !== await readFile(path, 'utf8')) throw new Error(`Regenerate ${path} with npm run build`);
  } else {
    await writeFile(path, html);
  }
}
