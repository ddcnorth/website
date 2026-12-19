import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rate, band, bandLabel, scales } from './stories/metrics.mjs';

const read = file => readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));
const folder = 'assets/stories/forsite/';
const data = json(folder + 'survey.json');
const cells = json(folder + 'cells.geojson').features;
assert.equal(cells.length, data.cells.length);
assert.equal(json(folder + 'peaks.geojson').features.length, 1821);
assert.equal(json(folder + 'candidates.geojson').features.length, 8);
assert.equal(data.trees.filter(t => t.cell === data.focus).length, 19);
assert.equal((data.biomass * data.fraction).toFixed(1), '477.7');
assert.equal((data.biomass * .5).toFixed(1), '508.2');

for (const lang of ['en', 'fr']) {
  const base = lang === 'en' ? 'stories/' : 'fr/stories/';
  const directory = read(base + 'index.html');
  const article = read(base + 'forsite/index.html');
  const pkg = json(base + `forsite/forsite-${lang}.json`);
  assert.equal(pkg.workspace.schema, 'story-map-v1');
  assert.equal(pkg.scenes.length, 5);
  assert(directory.includes(pkg.title));
  for (const scene of pkg.scenes) {
    assert(article.includes(scene.title));
    assert(scene.visibleLayerIds.every(id => pkg.workspace.layers.some(layer => layer.id === id)));
  }

  // Identifying details belong in the info dialog and its collapsed fallback.
  const disclosure = /<details class="wrap info-fallback">[\s\S]*?<\/details>/;
  assert.match(article.match(disclosure)[0], /Forsite[\s\S]*Quesnel/);
  const prose = (directory + article.replace(disclosure, '')).replace(/<[^>]+>/g, '');
  assert.doesNotMatch(prose, /Forsite|Quesnel/i);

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
