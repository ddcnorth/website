import {storyText, readStoryLanguages} from './stories/language.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { examples, formatReadings, sampleAt, surfaces } from './stories/surface-grid.mjs';
import { viewAt } from './stories/ground-scroll.mjs';
import { rate, band, bandLabel, scales } from './stories/metrics.mjs';

const read = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const folder = 'assets/stories/forest-inventory/';
const data = json(folder + 'survey.json');
const fire = json(folder + 'wildfire.geojson').features;
const stats = json('scripts/stories/wildfire-summary.json');
assert.equal(fire.length, 100);
for (const key of ['before','after','paired']) {
  assert.equal(stats[key], fire.reduce((sum, f) => sum + f.properties[key], 0));
}
assert.deepEqual(stats, {before: 14829, after: 13411, paired: 39997, trees: {2018: 360, 2021: 337}});
const crowns = json(folder + 'wildfire-crowns.json');
assert.equal(readFileSync(folder+'wildfire-trees.webp').toString('ascii',8,12), 'WEBP');
for (const year of [2018, 2021]) {
  const file = folder + 'wildfire-' + year;
  const flight = readFileSync(file+'.bin');
  assert.equal(flight.length, 201*201*2 + 200*200*3 + 150000*8);
  assert.equal(crowns[year].length, stats.trees[year]);
  const points = json(folder + `wildfire-crowns-${year}.geojson`).features;
  assert.equal(points.length, crowns[year].length);
  for (const [i, [east,north,base,height,width,variant]] of crowns[year].entries()) {
    assert.equal(points[i].geometry.type, 'Point');
    assert.equal(points[i].properties.height, height);
    assert.equal(points[i].properties.width, width);
    assert(Math.abs(east) < 100 && Math.abs(north) < 100);
    assert(height >= 10 && width > 0 && Number.isInteger(variant) && variant >= 0 && variant < 24);
    const post = Math.floor(north + 100) * 201 + Math.floor(east + 100);
    const ground = [0,1,201,202].reduce((sum, offset) => sum + flight.readInt16LE(2*(post+offset)), 0)/400;
    assert(Math.abs(base-ground) < .01, 'Crown must sit on its own flight’s terrain');
  }
  assert.equal(readFileSync(file+'.webp').toString('ascii',8,12), 'WEBP');
}
const cells = json(folder + 'cells.geojson').features;
assert.equal(cells.length, data.cells.length);
assert.equal(data.corners.length, 4);
for (const [lng, lat] of data.corners) {
  assert(Number.isFinite(lng) && Number.isFinite(lat));
}
for (const file of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']) {
  assert(readFileSync('assets/story-map/' + file).length);
}
assert.equal(json(folder + 'peaks.geojson').features.length, 1821);
assert.equal(json(folder + 'candidates.geojson').features.length, 8);
assert.equal(data.trees.filter(t => t.cell === data.focus).length, 19);
assert.equal((data.biomass * data.fraction).toFixed(1), '477.7');
assert.equal((data.biomass * .5).toFixed(1), '508.2');

// The foreground example describes survey pixels, independent of peak counts.
const { canopy, size, ground } = JSON.parse(gunzipSync(readFileSync('scripts/stories/quesnel.gz')));
const corner = canopy.filter((_, i) => i % size >= size - 50 && Math.floor(i / size) >= size - 50);
assert.equal(corner.filter(cm => cm > 300 && cm <= 1000).length, 1450);
assert.equal(data.trees.filter(t => t.xy.every(n => n >= size - 50)).length, 5);
for (const { xy: [x, y], height } of data.trees) {
  assert(height > 10);
  assert.equal(canopy[Math.floor(y) * size + Math.floor(x)] / 100, height);
}

const redirects = read('scripts/story-redirects');
const legacy = redirects.match(/^\/stories\/([^/ ]+) /)[1];
for (const lang of ['en', 'fr']) {
  const base = lang === 'en' ? 'stories/' : 'fr/stories/';
  const directory = read(base + 'index.html');
  const article = read(base + 'forest-inventory/index.html');
  const pkg = json(base + `forest-inventory/forest-inventory-${lang}.json`);
  assert.equal(pkg.workspace.schema, 'story-map-v1');
  assert.equal(pkg.scenes.length, 5);
  const chapter = pkg.scenes.find(scene => scene.id === 'search');
  assert.equal(chapter.label, lang === 'en' ? 'Wildfire' : 'Incendie');
  assert.deepEqual(chapter.visibleLayerIds, ['wildfire', 'crowns-2018', 'crowns-2021']);
  for (const [side, year] of [['left', 2018], ['right', 2021]]) {
    assert.deepEqual(chapter.comparison[side+'LayerIds'], ['wildfire', 'crowns-'+year]);
    assert(chapter.comparison[side+'Label'].includes(String(stats.trees[year])));
  }
  const fireLayer = pkg.workspace.layers.find(layer => layer.id === 'wildfire');
  assert(fire.every(f => fireLayer.category.colors[f.properties.change]));
  assert(article.includes('data-panel="wildfire"'));
  for (const count of Object.values(stats.trees)) {
    assert(chapter.paragraphs[0].includes(String(count)));
    assert(article.includes(String(count)));
  }
  for (const n of [stats.before, stats.after]) {
    const percent = (100*n/stats.paired).toFixed(1);
    assert(article.includes(lang === 'en' ? percent : percent.replace('.',',')));
  }
  assert.doesNotMatch(article + JSON.stringify(pkg), /\{\{/);
  for (const [name, value] of Object.entries(formatReadings(data.samples[0], lang))) {
    assert(article.includes(`<strong data-reading="${name}">${value}</strong>`));
    assert(pkg.scenes[0].paragraphs[1].includes(value));
  }
  assert(directory.includes(pkg.title));
  for (const scene of pkg.scenes) {
    assert(article.includes(scene.title));
    assert(scene.visibleLayerIds.every(id => pkg.workspace.layers.some(layer => layer.id === id)));
  }

  // Identifying details belong in the info dialog and its collapsed fallback.
  const disclosure = /<details class="wrap info-fallback">[\s\S]*?<\/details>/;
  assert.match(article.match(disclosure)[0], /Quesnel/);
  const prose = (directory + article.replace(disclosure, '')).replace(/<[^>]+>/g, '');
  assert.doesNotMatch(prose, /Quesnel/i);
  assert(redirects.includes(`/${base}${legacy}/ /${base}forest-inventory/ 301`));
  const home = json(`src/${lang}.json`).home;
  const nav = article.match(/<nav class="chapters"[\s\S]*?<\/nav>/)[0];
  assert(nav.includes(`<a class="chapter-brand" href="../../" aria-label="${home}"></a>`));
  assert.match(nav, /class="chapter-brand"[\s\S]*?class="chapter-links"[\s\S]*?class="info-open"/);
  assert.match(article, /data-alternate="[^"]+peaks\.webp"/);
  assert(article.includes('class="chapter-language"'));
  assert.doesNotMatch(article, /class="project-import"|<a[^>]+download[^>]+\.json/);
  assert.equal(article.match(/class="story-beat"/g).length, 2);
  for (const layer of pkg.workspace.layers) {
    const features = json(folder + layer.data.split('/').pop()).features;
    assert(features.every(f => f.properties[layer.labelProperty]));
    if (features[0].geometry.type === 'Point') {
      assert.equal(layer.geometry, 'point');
      assert.equal(pkg.layers.find(item => item.id === layer.id).type, 'point');
    }
    if (layer.category) assert.equal(typeof layer.category.fallback, 'string');
    if (lang === 'fr') assert(features.every(f => !/\d\.\d/.test(f.properties[layer.labelProperty])));
  }
  for (const output of [directory, article, JSON.stringify(pkg)]) {
    assert(!output.toLowerCase().includes(legacy));
    assert.doesNotMatch(output, /pgmaps/i);
  }
  assert.equal(pkg.slug, 'ddcnorth-forest-inventory-' + lang);

  for (const [metric, scale] of Object.entries(scales)) {
    const layer = pkg.workspace.layers.find(l => l.id === metric);
    assert.deepEqual(Object.values(layer.category.colors), scale.colors);
    cells.forEach(({ properties }, i) => {
      const cell = data.cells[i];
      assert.equal(properties.id, cell.id);
      const value = rate(cell, metric, data.fraction);
      assert.equal(properties[metric], bandLabel(value, metric));
      if (value != null) assert.equal(layer.category.colors[properties[metric]], scale.colors[band(value, metric)]);
    });
  }
}

const bilingual = json('stories/forest-inventory/forest-inventory.json');
const french = json('fr/stories/forest-inventory/forest-inventory-fr.json');
const english = json('stories/forest-inventory/forest-inventory-en.json');
assert.deepEqual(bilingual.scenes, english.scenes);
assert.deepEqual(bilingual.workspace, english.workspace);
const {translations} = readStoryLanguages(bilingual, bilingual);
assert.deepEqual({...storyText(bilingual), ...translations.fr}, storyText(french));
assert.equal(translations.fr['scenes/timber/label'], 'Bois');
assert.equal(translations.fr['workspace/layers/timber/labelProperty'], 'timberLabelFr');

const terrain = readFileSync(folder+'terrain.bin');
const lower = canopy.filter(cm => cm > 300 && cm <= 1000).length;
assert.equal(terrain.length, 2*size*size + 10*(data.trees.length + lower));
for (const name of ['bare','forest']) assert.equal(readFileSync(folder+name+'.rgb').length, size*size*3);
data.trees.forEach(({xy:[x,y],height,area}, i) => {
  const offset = 2*size*size + 10*i;
  for (const [j,metres] of [x,y,height,2*Math.sqrt(area/Math.PI)].entries()) {
    assert.equal(terrain.readUInt16LE(offset + j*2), Math.round(metres*100));
  }
});

assert.deepEqual([0, 1, 2].map(viewAt), ['map', 'forest', 'layers']);
assert(data.contours.length > 0 && data.contours.every(line => line.startsWith('M') && !line.includes('NaN')));
const plan = readFileSync(folder + 'plan.rgb');
assert.equal(plan.length, size * size * 3);
assert(new Set(plan).size > 100, 'The plan must carry survey colours');
for (const cell of data.cells) {
  // A symbol needs a non-degenerate footprint for its centroid.
  const twiceArea = cell.ring.slice(1).reduce((sum, [x, y], i) =>
    sum + cell.ring[i][0] * y - x * cell.ring[i][1], 0);
  assert(Math.abs(twiceArea) > 0, cell.id);
}

// The stack, single-layer maps and first narrative example share one survey.
// A point outside the four presets exercises the same centimetre calculation.
const selected = sampleAt(ground, canopy, 274 * size + 211);
assert.deepEqual(formatReadings(selected, 'en'), { surface: '974.97 m', height: '22.30 m', ground: '952.67 m' });
assert.deepEqual(formatReadings(selected, 'fr'), { surface: '974,97 m', height: '22,30 m', ground: '952,67 m' });
assert.equal(formatReadings({ ...selected, height: 0 }, 'fr').height, '0,00 m');
const heights = readFileSync(folder+'height.bin');
assert.equal(heights.length, 2*size*size);
for (let i=0;i<size*size;i++) {
  assert.equal(heights.readUInt16LE(i*2),canopy[i]);
  assert.equal(terrain.readUInt16LE(i*2)+90000,ground[i]);
}
assert.deepEqual(data.samples, examples.map(([x,z])=>sampleAt(ground,canopy,z*size+x)));
for (const name of surfaces) {
  assert.equal(readFileSync(folder+name+'-layer.webp').toString('ascii',8,12),'WEBP');
  assert.equal(readFileSync(folder+name+'-map.webp').toString('ascii',8,12),'WEBP');
  const label = (data.samples[0][name]/100).toFixed(2);
  assert(english.scenes[0].paragraphs[1].includes(label));
  assert(french.scenes[0].paragraphs[1].includes(label.replace('.',',')));
}
