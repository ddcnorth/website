import {storyText, readStoryLanguages} from './stories/language.mjs';
import { dateLabel, deliveryBounds, kilograms, roadBudget, tonnes, travelReadings, tripMinutes } from './stories/decision-model.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { examples, formatReadings, sampleAt, surfaces } from './stories/surface-grid.mjs';
import { layerTransition, viewAt } from './stories/ground-scroll.mjs';
import { layout, variants } from './stories/crown-layout.mjs';
import { timberPlots } from './stories/timber-plots.mjs';
import { palette, readScan, landscapeScan, gap, extent, size as gapSize } from './stories/fire-scan.mjs';
import { isolatedReturns } from './stories/isolated-returns.mjs';
import { rate, bandLabel, scales } from './stories/metrics.mjs';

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
assert.deepEqual(stats, {
  before: 14829, after: 13411, paired: 39997, drop: 1538,
  detail: {2018: {returns: 9920, tall: 90}, 2021: {returns: 18810, tall: 19}},
});
const display = json('scripts/stories/wildfire-display.json');
// Near-ground points remain. Even a nearby pair high above a dense group
// must be isolated in XYZ, and points across a bin boundary can support it.
const sample = [[0,0,0,0], [1.9,0,5,5], [2.1,0,5,5], [2,1,5,5], [2,0,6,6], [2,0,60,60], [2,0,61,61]];
assert.deepEqual(isolatedReturns(visit => sample.forEach(p => visit(...p))), [5,6]);
const scans = [2018, 2021].map(year => {
  const file = folder + 'fire-heights-' + year;
  const scan = readScan(readFileSync(folder + 'fire-scan-' + year + '.bin'));
  const overview = folder + 'fire-landscape-' + year;
  const landscape = landscapeScan(readFileSync(overview + '.bin'));
  assert.equal(landscape.count, year === 2018 ? 339346 : 363462);
  assert.equal(readFileSync(overview+'.webp').toString('ascii',8,12), 'WEBP');
  assert.deepEqual(isolatedReturns(landscape.each), display[year].landscape);
  assert.deepEqual(isolatedReturns(visit => {
    for (const {x, y, z, height} of scan.points) visit(x, y, z, height);
  }), display[year].plot);
  assert.equal(landscape.rgb.length, (extent + 1) ** 2 * 3);
  landscape.each((x, y, z, h) => {
    assert(x >= 0 && x <= extent && y >= 0 && y <= extent && h >= .5 && h <= 75);
  });
  // The close-up and the marked footprint must share the same terrain.
  for (let y = 0; y <= gapSize; y++) for (let x = 0; x <= gapSize; x++) {
    const offset = (extent/2 + gap.north + y)*(extent+1) + extent/2 + gap.east + x;
    assert.equal(landscape.ground[offset], scan.ground[y*(gapSize+1)+x]);
  }
  assert.equal(scan.points.length, stats.detail[year].returns);
  assert.equal(scan.maxima.filter(cm => cm >= 1000).length, stats.detail[year].tall);
  const cells = json(file+'.geojson').features;
  assert.equal(cells.length, 400);
  assert.deepEqual(cells.map(f => f.properties.cm), Array.from(scan.maxima));
  assert(cells.every(f => f.geometry.type === 'Polygon'));
  assert.equal(readFileSync(file+'.webp').toString('ascii',8,12), 'WEBP');
  return scan;
});
const tallPatch = Array.from(scans[0].maxima.keys()).filter(i => scans[0].maxima[i] >= 3000);
assert.equal(tallPatch.length, 12);
assert(tallPatch.every(i => scans[1].maxima[i] < 200));
assert.throws(() => readScan(new Uint8Array(3)), /Incomplete/);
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
const plots = timberPlots(data);
assert.deepEqual(plots.map(p => [p.id, p.peaks.length, p.height.toFixed(1), p.volume.toFixed(1)]),
  [['H024', 19, '21.3', '10.6'], ['H066', 19, '27.5', '17.4']]);
assert.equal(Math.hypot(plots[0].x - plots[1].x, plots[0].z - plots[1].z).toFixed(1), '77.5');
for (const file of ['timber.webp', 'timber-pair.webp', 'crown-views.webp']) {
  assert.equal(readFileSync(folder + file).toString('ascii',8,12), 'WEBP');
}
// The WebP extended header stores width and height minus one.
const atlas = readFileSync(folder + 'crown-views.webp');
assert.equal(atlas.toString('ascii',12,16), 'VP8X');
const tileSize = (atlas.readUIntLE(24,3)+1) / (layout.headings * layout.columns);
assert(Number.isInteger(tileSize) && tileSize > 0);
assert.equal(atlas.readUIntLE(27,3)+1, tileSize * layout.elevations * Math.ceil(variants / layout.columns));
const locations = json(folder + 'timber-plots.geojson').features;
assert.equal(locations.length, plots.length);
plots.forEach((plot, i) => {
  const cell = data.cells.find(c => c.id === plot.id);
  assert.equal(cell.outside, false);
  assert.equal(Math.round(cell.ha*10000), 400);
  assert.deepEqual(locations[i].geometry, cells.find(f => f.properties.id === plot.id).geometry);
  assert.equal(locations[i].properties.timberLabel, plot.id + ' · ' + plot.volume.toFixed(1) + ' m³');
});
for (const metric of Object.keys(scales)) {
  cells.forEach(({properties}, i) => {
    assert.equal(properties.id, data.cells[i].id);
    assert.equal(properties[metric], bandLabel(rate(data.cells[i], metric, data.fraction), metric));
  });
}

const legacy = redirects.match(/^\/stories\/([^/ ]+) /)[1];
for (const lang of ['en', 'fr']) {
  const base = lang === 'en' ? 'stories/' : 'fr/stories/';
  const directory = read(base + 'index.html');
  const article = read(base + 'forest-inventory/index.html');
  const pkg = json(base + `forest-inventory/forest-inventory-${lang}.json`);
  assert.equal(pkg.workspace.schema, 'story-map-v1');
  assert.deepEqual(pkg.scenes.map(scene => scene.id), ['ground', 'crowns', 'search', 'timber']);
  assert.doesNotMatch(article + JSON.stringify(pkg), /carbon/i);
  assert(article.includes('data-panel="timber"'));
  assert(article.includes('fire-landscape.webp'));
  assert(pkg.workspace.layers.find(l => l.id === 'timber').data.endsWith('/timber-plots.geojson'));
  const timber = pkg.scenes.at(-1);
  assert(timber.text.includes(lang === 'en' ? '77.5' : '77,5'));
  const timberHtml = article.split('id="timber-title"')[1].split('</section>')[0];
  assert.equal(timberHtml.match(/class="story-beat"/g)?.length, 1);
  for (const plot of plots) {
    const display = n => n.toFixed(1).replace('.', lang === 'fr' ? ',' : '.');
    assert(timber.text.includes(plot.id) && timber.paragraphs[0].includes(display(plot.height)));
    assert(timber.paragraphs[0].includes(display(plot.volume)));
  }
  const chapter = pkg.scenes.find(scene => scene.id === 'search');
  assert.equal(chapter.label, lang === 'en' ? 'Wildfire' : 'Incendie');
  assert.deepEqual(chapter.visibleLayerIds, ['fire-2018', 'fire-2021']);
  for (const [side, year] of [['left', 2018], ['right', 2021]]) {
    assert.deepEqual(chapter.comparison[side+'LayerIds'], ['fire-'+year]);
    assert(chapter.comparison[side+'Label'].includes(String(year)));
    const grid = pkg.workspace.layers.find(l => l.id === 'fire-'+year);
    assert.deepEqual(Object.values(grid.category.colors), palette);
    const cells = json(folder + 'fire-heights-' + year + '.geojson').features;
    assert(cells.every(f => grid.category.colors[f.properties.band] === palette[Math.min(3, Math.floor(f.properties.cm / 1000))]));
    assert(chapter.paragraphs[0].includes(stats.detail[year].tall+' m²'));
  }
  assert(chapter.paragraphs[0].includes(tallPatch.length+' m²'));
  const fireHtml = article.split('id="search-title"')[1].split('</section>')[0];
  assert.equal(fireHtml.match(/class="story-beat"/g)?.length, 1);
  assert.doesNotMatch(JSON.stringify(chapter), /crowns-|wildfire-trees|360 trees|337 arbres/);
  const fireLayer = pkg.workspace.layers.find(layer => layer.id === 'wildfire');
  assert(fire.every(f => fireLayer.category.colors[f.properties.change]));
  assert(article.includes('data-panel="wildfire"'));
  for (const n of [stats.before, stats.after]) {
    const percent = (100*n/stats.paired).toFixed(1);
    assert(chapter.text.includes(lang === 'en' ? percent : percent.replace('.',',')));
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
  assert.equal(article.match(/class="story-beat"/g).length, 4);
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
// Both ends must be reachable directly, including in reduced motion.
const closed = { comparison: 1, canopy: 0, height: 0, separation: 0, labels: 0 };
assert.deepEqual(layerTransition(0), closed);
assert.deepEqual(layerTransition(1), closed);
assert.deepEqual(layerTransition(2), { comparison: 0, canopy: 1, height: 1, separation: 1, labels: 1 });
// The canopy must already be emerging as the divider disappears. A bare
// terrain-only frame here used to flash between comparison and layers.
let last = closed;
for (let step = 1; step <= 1000; step++) {
  const frame = layerTransition(1 + step / 1000);
  assert(frame.comparison > 0 || frame.canopy > 0);
  assert(frame.canopy >= frame.height && frame.height >= frame.labels);
  assert(!frame.labels || frame.separation > 0.6);
  for (const key of Object.keys(frame)) {
    const delta = (frame[key] - last[key]) * (key === 'comparison' ? -1 : 1);
    assert(delta >= 0 && delta < 0.01, `Discontinuous ${key} at step ${step}`);
  }
  last = frame;
}
assert(data.contours.length > 0 && data.contours.every(line => line.startsWith('M') && !line.includes('NaN')));
const plan = readFileSync(folder + 'plan.rgb');
assert.equal(plan.length, size * size * 3);
assert(new Set(plan).size > 100, 'The plan must carry survey colours');
for (const cell of data.cells) {
  // Each mapped inventory cell must have a non-degenerate footprint.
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

// Keep the website readings, fallback illustrations and the portable project
// tied to the same station coordinates, census totals and recycling weights.
{
  const slug = 'from-map-to-decision';
  const dir = 'assets/stories/' + slug + '/';
  const model = json(dir + 'decisions.json');
  assert(read('assets/story-map/decision-live.js').includes('./maplibre-gl.mjs'));
  assert(read('assets/stories.js').includes('decision-live.js'));
  const layer = id => json(dir + id + '.geojson').features;
  const {stations, road, market, totals} = model;
  const points = layer('road')[0].geometry.coordinates;
  assert.equal(stations.length, 81);
  assert.equal(points.length, stations.length);
  assert.deepEqual(points[0], model.start);
  assert.equal(readFileSync(dir + 'terrain.bin').length, (model.extent / 2) ** 2 * 7);
  assert.equal(Math.round(stations.at(-1).ground - stations[0].ground), 34);
  assert(stations.every((s,i) => (!i || s.at > stations[i-1].at) &&
    Math.abs(s.ground + s.delta - s.design) <= .005001 && s.x >= 0 && s.x < model.extent && s.y >= 0 && s.y < model.extent));
  assert.deepEqual([road.length,road.cutVolumeM3,road.fillVolumeM3,road.surfacing,road.estimatedCost].map(Math.round),
    [569,393,937,34117,52684]);
  assert.equal(road.maxGradePercent.toFixed(1), '9.3');
  assert.equal(road.limit, 12);
  const work = stations.filter(s => [290,400].includes(s.at));
  assert.deepEqual(work.map(s => s.delta), [-.49,.88]);
  assert.deepEqual(layer('work').map(f => f.geometry.coordinates), work.map(s => points[stations.indexOf(s)]));
  const areas = layer('districts').map(f => f.properties);
  assert.equal(areas.length, 135);
  assert.equal(new Set(areas.map(d => d.id)).size, areas.length);
  assert(areas.every(d => typeof d.gap === 'boolean' && [-1,0,1,2].includes(d.band)));
  assert.equal(model.perDot, 10);
  assert(model.dots.every(([x,y,i]) => Number.isFinite(x+y) && areas[i]));
  const households = test => areas.filter(test).reduce((sum,d) => sum + d.households, 0);
  assert.equal(model.newRoadMinutes, 2);
  assert.deepEqual(layer('times').map(f => f.properties.minutes), [25,20,15]);
  assert.deepEqual(totals.map(t => t.households), [9845,24200,27530]);
  totals.forEach((t,i) => assert.equal(t.households, households(d => d.band >= 0 && d.band <= i)));
  assert.equal(layer('shops').length, 5);
  assert.equal(layer('existing').length, 5);
  assert.equal(households(() => true), market.total);
  assert.equal(households(d => d.gap), market.unreached);
  assert.deepEqual([market.minutes,market.unreached,market.gain,market.unreached-market.gain], [8,9285,4280,5005]);
  assert.equal(roadBudget(road, 40).change, 0);
  assert.equal(Math.round(roadBudget(road, 40).total), 52684);
  assert.equal(Math.round(roadBudget(road, 50).change), 8529);
  assert.equal(Math.round(roadBudget(road, 50).total), 61213);
  assert.equal(roadBudget(road, 20).other, roadBudget(road, 80).other);
  for (const [time, expected] of [[1,[14,19,24]], [2,[15,20,25]], [7,[20,25,30]]]) {
    assert.deepEqual(totals.map((_,i) => tripMinutes(model,i,time)), expected);
  }
  assert.deepEqual(travelReadings(model), {
    short: '15 minutes', middle: '20 minutes', long: '25 minutes', approach: '2 minutes'
  });
  assert.equal(travelReadings(model, 1).approach, '1 minute');
  assert.equal(travelReadings(model, 7).middle, '25 minutes');
  assert(!('records' in model));
  const {days,sites} = json(dir+'recycling.json');
  assert.deepEqual(days, ['2020-05-28','2020-05-29']);
  assert.deepEqual(sites.map(s => s.id), ['north','south']);
  assert.deepEqual(sites.map(s => s.pounds.map(weights => weights.length)), [[39,37],[13,13]]);
  assert.deepEqual(sites.map(s => s.pounds.map(weights => weights.reduce((a,b) => a+b,0))),
    [[436180,358980],[146940,112600]]);
  const receivers = layer('receivers');
  assert.equal(receivers.length, 2);
  sites.forEach(({id,position,pounds},i) => {
    assert.deepEqual(Object.keys(sites[i]).sort(), ['id','position','pounds']);
    assert.deepEqual(receivers[i].geometry.coordinates, position);
    assert.equal(receivers[i].properties.id, id);
    pounds.forEach((weights,j) => {
      assert(weights.every((w,k) => Number.isInteger(w) && w>0 && (!k || weights[k-1]<=w)));
      const mass = tonnes(weights).toFixed(2);
      for (const fr of [false,true]) {
        const label = receivers[i].properties[fr ? 'labelFr' : 'label'];
        assert(label.includes(dateLabel(days[j],fr)+' · '+weights.length+
          (fr ? ' livraisons · '+mass.replace('.',',') : ' loads · '+mass)+' t'));
      }
    });
  });
  // The same scroll position must give the same frame on the way back.
  // Longitude/latitude and the fallback drawing have opposite vertical axes.
  for (const [overview, target] of [
    [[sites[1].position, sites[0].position], sites[1].position],
    [[[0,0],[14000,26000]], [0,26000]],
  ]) {
    assert.deepEqual(deliveryBounds(overview,target,0),overview);
    const frames = [0,.25,.5,.75,1,.75,.5,.25,0].map(t => deliveryBounds(overview,target,t));
    assert.deepEqual(frames, [...frames].reverse());
    for (const axis of [0,1]) {
      const span = ([a,b]) => b[axis]-a[axis];
      assert(frames.every(([a,b]) => a[axis] <= target[axis] && b[axis] >= target[axis]));
      assert(Math.abs(span(frames[2])/span(overview)-.5) < 1e-10);
      assert(Math.abs(span(frames[4])/span(overview)-.25) < 1e-10);
      assert(Math.abs((frames[4][0][axis]+frames[4][1][axis])/2-target[axis]) < 1e-10);
    }
  }
  const [first,second] = sites[1].pounds;
  assert.equal(Math.round(kilograms(second[0])), 145);
  assert.equal((tonnes(first) - tonnes(second)).toFixed(2), '15.58');
  const source = json('src/stories/'+slug+'.json');
  const bilingual = json('stories/'+slug+'/'+slug+'.json');
  const {translations} = readStoryLanguages(bilingual, bilingual);
  for (const lang of ['en','fr']) {
    const index = (lang === 'fr' ? 'fr/' : '') + 'stories/';
    assert(read(index+'index.html').includes('href="'+slug+'/"'));
    const article = read(index+slug+'/index.html');
    const reader = `https://pgmaps.ahmadjalil.com/projects/${bilingual.slug}?lang=${lang}&amp;scene=${bilingual.scenes[0].id}`;
    assert(article.split('<div class="info-body">')[1].split('</details>')[0].includes(`class="chapter-project" href="${reader}"`));
    assert(!/pgmaps|forsite|<video/i.test(article.replace(reader, '')));
    assert.equal(article.match(/class="story-beat"/g).length, 5);
    const pkg = json(index+slug+'/'+slug+'-'+lang+'.json');
    assert.deepEqual(pkg.scenes.map(s => s.id), ['land','profile','reach','market','trace']);
    assert.deepEqual({...storyText(bilingual), ...(lang === 'fr' ? translations.fr : {})}, storyText(pkg));
    for (const l of pkg.workspace.layers) {
      assert(layer(l.id).every(f => f.properties[l.idProperty] && f.properties[l.labelProperty]));
      if (l.geometry === 'line') assert.equal(l.fillOpacity, 0);
    }
    const reach = pkg.scenes.find(scene => scene.id === 'reach');
    assert(!article.includes('{{') && !JSON.stringify(pkg).includes('{{'));
    for (const [name, value] of Object.entries(travelReadings(model))) {
      assert(article.includes(`<strong data-reading="${name}">${value}</strong>`));
      assert([reach.text, ...reach.paragraphs].some(text => text.includes(value)));
    }
    assert.deepEqual(pkg.scenes.at(-1).visibleLayerIds, ['city','receivers']);
    assert.equal(article.match(/class="next-decision"/g).length, 5);
    for (const scene of pkg.scenes) {
      const decision = source.scenes.find(s => s.id === scene.id).decision[lang];
      assert(scene.paragraphs.includes(decision));
      assert(article.includes('<p class="next-decision">'+decision+'</p>'));
      assert(article.includes('data-panel="'+scene.id+'"'));
      assert(article.includes(scene.title));
    }
  }
}
