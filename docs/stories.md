# Publishing a story

The main menu links to [Stories](https://ddcnorth.com/stories/) and [Récits](https://ddcnorth.com/fr/stories/). Each entry is a static page with its own address. Readers can share a chapter link such as `/stories/forest-inventory/#timber` or change languages at that chapter.

## Add an entry

1. Create `src/stories/<slug>.json` using a short lowercase filename with hyphens. The filename determines the route. The collection lists all such files in filename order.
2. Save local images in `assets/stories/<slug>/`. Use plain text or an object containing `en` and `fr` translations. The same rule works in every field. Supply both languages for text that differs.
3. Run `npm run build` and `npm test`. Check the pages under `/stories/` and `/fr/stories/` and commit the source, assets and generated pages together. When retiring an entry, remove both generated directories and its assets as well.

Start with this structure for an illustrated article. Replace the sample content, image names and credit with real material.

```json
{
  "title": { "en": "Reading the river", "fr": "Lire la rivière" },
  "summary": { "en": "Where did the bank move?", "fr": "Où la berge a-t-elle bougé ?" },
  "series": { "en": "River survey", "fr": "Relevé fluvial" },
  "region": { "en": "Study area", "fr": "Zone d’étude" },
  "cover": "river.webp",
  "scenes": [
    {
      "id": "bank",
      "label": { "en": "Bank", "fr": "Berge" },
      "title": { "en": "Follow the bend", "fr": "Suivre le méandre" },
      "text": { "en": "Trace the outer bank.", "fr": "Suivez la rive extérieure." },
      "media": {
        "image": "river.webp",
        "alt": { "en": "A bend in the river.", "fr": "Un méandre de la rivière." }
      }
    }
  ],
  "takeaway": { "en": "Next steps", "fr": "Prochaines étapes" },
  "conclusion": { "en": "Compare both banks.", "fr": "Comparez les deux rives." },
  "sourceNote": { "en": "Survey credit", "fr": "Source du relevé" },
  "links": []
}
```

Keep identifying details in `series`, `region`, `sourceNote` and `links`. These appear in the information dialog. With scripting disabled the same content is in a closed disclosure at the end. The card, main title, summary and chapter prose should be understandable without these details.

Each chapter fills the viewport below the sticky chapter bar. On desktop the map stays on the right while the copy scrolls. Set `"side": "left"` inside a scene’s `media` object to reverse the columns. Phones show the map above the text. The expand control opens it directly below the chapter bar. Escape or a chapter link returns to the article.

Repeat the scene for each chapter. Keep IDs unique and stable for bookmarks. A scene may add `paragraphs` (an array), `href` (an HTTPS exercise), or a second aligned image in `media.compare` with `left` and `right` labels. To switch between two comparison layers on the right, add an aligned image in `media.alternate` and its `alternateLabel`. These use the shared reader without a new bundle. The optional `media.panel` values in the forest story are specific to the Quesnel dataset.

## Connect PGMaps Projects

For a geographic story, copy the `project` structure in [forest-inventory.json](../src/stories/forest-inventory.json). Supply the story owner, revision date, status, PGMaps theme, metrics, map, places and styled layers. Each layer names a local GeoJSON asset. Add `visibleLayerIds`, a camera with longitude first and optional `placeIds` and highlights to each scene. The build creates one bilingual `story-map-v1` file and preserves the two standalone editions. The bilingual file contains a single set of layers and camera positions. Keep each chapter’s `id` stable. GeoToolkit generates translation keys from it and checks that every translated field has a matching English source. The exported map uses geographic layers in place of the website’s custom controls.

For imports, use the generated bilingual file at `stories/<slug>/<slug>.json` or a standalone edition for an older reader. The article omits download links. In [PGMaps Projects](https://pgmaps.ahmadjalil.com/projects), choose **Import project package**, select the JSON and choose **Enter Project**. This adds a local project in that browser. Publication in PGMaps’ public catalogue is separate. Project layers require HTTPS and cross-origin access. Exports use ddcnorth.com in production and the deployment URL on Cloudflare preview builds. The website reader loads its story data locally. The decision story also requests the street basemap from CARTO.

With a configured PGMaps checkout, audit each export using its [project builder](https://github.com/ahzs645/PGMaps/tree/62a8de0604cbe3d6ea727f79534f0d4086e93ee6/.agents/skills/pgmaps-project-builder). Verify the map and each chapter in the imported project.

## Maintain the reader and survey

The site pins [GeoToolkit](https://github.com/ahzs645/geo-toolkit) in `scripts/stories/geo-toolkit`. The reader imports the scene controller, map framing, scale, comparison slider, renderer selection and 3D layers directly. To update, check out a tested toolkit commit in that submodule and stage the pointer with the regenerated files. `scripts/stories/language.mjs` is generated for dependency-free static builds. Do not edit it or the browser bundles by hand.

The reader uses GeoToolkit’s `rendererOrder` in automatic mode. It tries interactive 3D when available and uses matching images on devices without WebGL. A failed WebGL context leaves the slider and static images available. In the live view drag to orbit, right-drag to pan and use the zoom controls. Expand on a touch screen for one-finger rotation and two-finger pan and zoom. The two sides use a single camera. `forest-3d.js` decodes the fixed-width survey assets and supplies them to `createLocalSurface` and `createVegetationLayer`. Change the measurement filters only in `relief.mjs` and regenerate both outputs together.

Ground opens square to the survey grid. This keeps the edges level and rotates geographic north slightly. A single GeoToolkit canvas and terrain mesh carry the map into 3D. The opening colours in `plan.rgb` come from the same grid as `plan.webp`. Interactive mode uses the local camera for pan, zoom, point selection and the metre scale. Scroll from the flat survey to the forest comparison and the three layers. Stop anywhere or scroll back to reverse. Use `?view=map#ground`, `?view=3d#ground` or `?view=layers#ground` to open one directly. The layer names open individual flat maps. Choose a point on any surface or map, or use Next point to move through the four examples. On phones, tap a layer directly. The Next point button stays available to keyboard users and on devices with static images. With static images or reduced motion, scrolling switches directly between the three views at the same reading positions.

For a survey comparison, supply two translated `media.stepTitles` to pair the two paragraphs after the introduction with 3D and Layers. The title and opening paragraph accompany the flat map. `ground-scroll.mjs` measures the space between the chapter bar and the next section and centres the 3D stop on the first titled paragraph. Pass those stops and transition intervals to GeoToolkit’s `bindStoryScroll`. Its update callback gives a fractional scene index. `forest-3d.js` passes that value to `createLocalScene().seek` and supplies the colours, heights and spacing to `createLocalSurface`. A different story can reuse these functions with its own stops, camera poses and survey arrays. After changing the copy, check both languages on a phone and desktop. Also check the reverse direction, the zoomed comparison, the layer links and reduced motion.

The comparison and the bottom layer share one terrain mesh. Both upper layers start at the measured treetop elevation. As the divider fades, the canopy surface takes the place of the tree illustrations. The height layer then separates from the surface and the readings appear. Tune these intervals in `layerTransition` in `ground-scroll.mjs`. Keep them tied to scroll position so that reversing the scroll restores the original comparison, including the reader’s divider position.

`surface-grid.mjs` defines a common projection and palette for static and interactive reliefs. Surface elevation is ground elevation plus canopy height, calculated in integer centimetres. The gaps between layers separate the views for reading. The measurements come from the original survey grid. They represent a single survey date. `npm run survey --prefix scripts/stories` regenerates the heights, map images, static layers and sample values together. Use `{{surface}}`, `{{ground}}` and `{{height}}` in each translation of the measurement paragraph. The build fills them from the first sample in `survey.json` for the static page and project files. Picking a point updates the numbers in both the text and the labels, including their units.

Treetops loads MapLibre GL JS on demand from `assets/story-map/`. The georeferenced canopy uses the four survey corners in clockwise order from the northwest. The overlays project the metre grid using the northwest, northeast and southwest corners for this small area. GeoToolkit fits the survey and calculates the scale at the current latitude. The reader only needs the local survey and canopy image. When WebGL is unavailable it keeps the SVG panels and selection controls. Test the map on both sides of a comparison and verify the scale, reset and expanded mode. Use two fingers to move the embedded map on touchscreens, or expand it to pan with one finger.

Wildfire keeps the original `#search` fragment for existing bookmarks. The separate four-hectare survey in Plumas National Forest uses USGS 3DEP flights on 25 July 2018 and 22, 24 and 25 November 2021. The latter project name ends in 2022. The close-up selects a 20 m square with a clear opening, from 52 to 72 m east and 35 to 15 m south of the survey centre. Its change is larger than the change across the full plot. The generator verifies a regional July 2021 burn date against the 500 m MODIS grid in `landscape.json.gz`. Acquisition density and season differ and neither scan can establish what happened to individual trees. These measurements stay out of the inventory totals.

Each `fire-scan-*.bin` contains 21 × 21 ground posts in signed little-endian centimetres relative to 1,837 m. Each subsequent return has four signed little-endian 16-bit fields for local east and north in millimetres from the southwest corner, elevation relative to the same datum in centimetres and height above that flight’s ground in centimetres. The source files preserve every retained class 1 or 2 return in the square. The landscape and close-up show independent laser returns above the ground grid. The landscape uses one return per occupied 60 cm cube at heights of 50 cm and above. Each `fire-landscape-*.bin` starts with 201 × 201 ground elevations in the same format, followed by one RGB triple per post. Each subsequent return stores east and north relative to the survey centre, elevation relative to the datum and height above ground, all in signed little-endian 16-bit centimetres. The offline display filter hides isolated returns at least 2 m above ground with fewer than three other samples in a 2 m sphere. `wildfire.mjs` writes the omitted indices to `wildfire-display.json` in source order. The interactive view and fallback images use the same indices. Heights, grid statistics and exports are computed from the unfiltered data.

GeoToolkit projects the outlined square from its four ground posts. Wildfire and Timber share `usePanelZoom`, which binds story scroll to the sticky interval. The Wildfire camera moves from the hillside to the registered 20 m square. Both dates share the same projection as the full-density scans replace the samples. The date slider remains interactive at every position. Reduced motion switches directly between the two views. When the camera or layers change, the viewer renders both flights again. MapSwipe clips the second frame while the divider moves. Contours hide returns below 0.5 m to expose the terrain. The bars and the two project maps use the maximum return in each one-metre square. The whole-plot percentages use the 39,997 squares covered by both surveys. The optional `wildfire` project layer groups these measurements in 20 m squares.

The normal build needs no external data service. To regenerate the measurements use the [paired survey code and data](https://github.com/ahzs645/PGMaps/tree/283cb318d093c9058c9a6ac84ad4f954045bd195/scripts/lidar) in a sibling checkout with NumPy, SciPy, laspy, lazrs and pyproj installed. Run the following from `scripts/stories`. The first command downloads public USGS EPT nodes to the supplied cache and verifies the one-metre maxima against the prepared survey. Skip it when reusing the checked-in binaries.

```sh
PYTHONPATH=../../../PGMaps/scripts/lidar python3 wildfire-scan.py /tmp/plumas-ept
npm run wildfire
npm run build
```

Run the site build and tests from the repository root. Check both dates, the cell counts and the percentages in both languages. `terrain-grid.js` shares the mesh and theme-aware contours between the flights and Ground. The one-metre inventory contours have five-metre index lines. The steeper wildfire plot uses five-metre intervals and twenty-metre index lines.

Timber opens with the full canopy map. GeoToolkit’s `bindStoryScroll` drives the zoom to H024 and H066 and the transition to two 3D plots at one scale. The polygon outlines and tree positions share metre coordinates. The camera first centres both plots, then separates the views as it tilts. Scrolling up reverses the path. With reduced motion the chapter switches directly between the endpoints. Without WebGL it uses `timber.webp` and `timber-pair.webp`. `timber-plots.mjs` selects the original survey peaks in each 400 m² plot. The 3D comparison uses the same GeoToolkit vegetation layer, tree atlas, terrain grid and placement records as Ground. A shared camera rotates and zooms both stands. Each plot is centred at the mean base elevation of its peaks. The dashed guides and labels give arithmetic mean height above ground. Moving the view hides the guides until reset. The bars give modelled net volume in cubic metres, calculated by multiplying the rate in m³/ha by the plot area in hectares. The locator, static figure and `timber-plots.geojson` all reference the same two footprints. Legacy `#carbon` links open the final chapter with JavaScript enabled.

The forest data is the [Quesnel export from the tech demo](https://github.com/ddcnorth/tech-demo/blob/554a592363e42bb01baa0246ec8e015f8919f60e/src/showcase/README.md#refresh-the-survey). Its compressed source records the original LidarBC URLs and the PGMaps workshop results. See [the licence](https://www2.gov.bc.ca/gov/content/data/open-data/open-government-licence-bc). After refreshing that export, copy it to `scripts/stories/quesnel.gz`. Reconcile the checks, text, map centres and colours with the new data. Survey coordinates are metres from the northwest corner in BC Albers. The diamond polygons in the PGMaps layers mark positions only. Their areas have no forestry meaning.

The forest comparison uses the same camera in all three views. There is one SmartImposter crown per surveyed peak over 10 m, scaled by height and estimated crown area. In the full view each additional 1 m² sample above 3 m and up to 10 m contributes foliage at its recorded height. These samples never enter the tree count, estimated stem count or timber totals. No species are inferred. The story tests check the example in the southeast 50 × 50 m corner against the compressed survey.

Only changes to the interactive reader or survey need the following extra steps. The committed `scripts/stories/crowns.png` contains eight pre-rendered views, so refreshing the survey works without a GPU or another repository.

```sh
git submodule update --init scripts/stories/geo-toolkit
# Use Node 24 for the survey generator.
npm ci --prefix scripts/stories
npm run survey --prefix scripts/stories
npm run build --prefix scripts/stories
npm run build
npm test
```

To change the tree illustrations, use a sibling [tech-demo checkout](https://github.com/ddcnorth/tech-demo/tree/dbe6decd56a3edbe1d328633b60b5dcc6e21d0c2) with dependencies installed and the `vendor/smartimposter-webgpu` submodule initialized. Run `npm --prefix scripts/stories run trees` before the survey step, or append `-- /absolute/path/to/tech-demo` to choose another checkout. The script verifies the renderer revision and bakes the illustrations on CPU. The static illustrations use one oblique view. Ground and Timber share `crown-views.webp`. Each of its eight variants includes eight headings and six elevations, including a direct overhead view. Pass the layout from `crown-layout.mjs` to GeoToolkit’s `createVegetationLayer` so the crown dimensions and view follow the camera.

Check both languages and themes, touch and keyboard comparison, the two wildfire flights at landscape and plot scales with and without contours, synchronized 3D plots and their locator. Scroll to another chapter, open the information dialog from the chapter bar, and follow its language link. The same chapter should open. Disable JavaScript and confirm that the article, first sample, figures and credits are still available.

## From a map to a decision

The [second story](../src/stories/from-map-to-decision.json) uses the `decisions` reader. Each chapter pairs a map with two reading positions. The same chapter links, source dialog, language handoff and GeoToolkit scroll track serve both stories. The optional `invitation` links to the contact section in the current language. Each chapter ends with a bilingual `decision` that also appears in the exported project. The website adds interactive scenarios to the published baseline.

The first view uses a registered canopy and terrain grid. Each two-metre cell stores mean ground elevation relative to 700 m, maximum canopy height, then RGB. Heights use little-endian unsigned centimetres. The road profile selects the nearest of 81 design stations by distance along the route. Cut and fill are the signed differences between design and ground, rounded after subtraction. The total earthworks use the original cross sections, including the road width and side slopes.

Reach, Stores and Delivery load GeoToolkit’s Map, layers and markers over the same light and dark CARTO basemaps as the project reader. The street maps share the local MapLibre runtime and worker with Treetops. A local vector drawing remains available while the basemap loads or when WebGL or the style is unavailable. Select a census area for its household count and the travel time band or current store coverage. Pan or zoom to explore, then reset to return to the guided camera. The web reader starts loading each live map 1.25 viewport heights before it appears, except on connections reporting data saver or 2G. Scrolling past a map releases its WebGL context.

The road budget varies the price of 852.934284 m³ of surfacing while holding all other costs constant. The travel slider adds 1 to 7 minutes on the proposed road to the same 13, 18 and 23 minutes of network driving. It changes the time to reach each set of households. It does not reroute or interpolate a new boundary. Both sliders have a reset control and carry their settings through the story’s language link.

The Reach chapter uses `travelReadings` for the times in the text and `tripMinutes` for the map. The website updates all four readings as the slider moves. The static pages and exported project use the original two-minute drive. The scale, key and time choices share one control so translated labels wrap above the time choices.

The drive-time and store maps use local vector layers. Household counts come from travel times to area centres. The displayed driving boundaries come from a separate routing calculation. Each dot represents about ten households and its position within the area is illustrative. The highlighted store proposal keeps the original gaps visible so readers can see the overlap. The button compares five existing stores with the proposal.

Delivery uses 102 single-stream recycling weights from the [City of Austin’s public domain report](https://data.austintexas.gov/d/mbnu-4wq9) for May 28–29, 2020. The query requests only the reporting date, destination and weight. It omits identifiers, times and routes. Each list is sorted by weight, so matching positions on the two days are ranks. There is no assumed connection between trucks. Sum the pounds for each centre and day before converting to metric tonnes and rounding. The City boundary is the generalized 2020 US Census place 4805000. Centre locations use the Census geocoder rounded to 0.01 degrees for Balcones Recycling (9301 Johnny Morris Road) and [Texas Disposal Systems](https://www.texasdisposal.com/contact/materials-recycling-facility/) (3606-C FM 1327). The old `delivery.geojson` and `stops.geojson` files support previously saved project versions only.

The Delivery map starts with both centres in view. The scroll track moves the camera to the southern centre, which has the same number of deliveries on both days. The map and local vector drawing use `deliveryBounds` for the same fourfold zoom. The date and chart change together at the midpoint. Visitors can compare either day at the current zoom. Reversing the scroll restores the overview. With reduced motion, the camera changes directly between the two views.

To refresh the public weights and boundary, run `python3 scripts/stories/recycling.py` before generating the story assets. Inspect any changes in the records, totals or boundaries before updating the text and tests.

The information panel links to [the full map](https://pgmaps.ahmadjalil.com/projects/ddcnorth-from-map-to-decision?lang=en&scene=trace) and follows the active chapter and language. Set `publishedProject` only for a story with a public catalogue entry. To refresh that entry, copy the generated bilingual production file into `public/data/projects/<project-slug>.json` in PGMaps, regenerate its index with `npm run projects:index` and check both languages against the published layers.

The static build uses the checked-in assets. To refresh them, place [the demo at the recorded revision](https://github.com/ddcnorth/tech-demo/tree/dbe6decd56a3edbe1d328633b60b5dcc6e21d0c2) beside this repository as `tech-demo` or set `TECH_DEMO` to its absolute path. After installing the story dependencies, run the following from the website root.

```sh
npm run decisions --prefix scripts/stories
npm run build --prefix scripts/stories
npm run build
npm test
```

Review both language editions against the refreshed totals. Check the 290 m cut and 400 m fill, drive-time steps in both directions, store proposal, reset buttons and both dates at the receiving centres. Check the lightest load on the second day (145 kg) by keyboard and touch. Test the chapter links with reduced motion and the still maps with scripts disabled. The portable project uses the same road, work locations, time boundaries, stores, city boundary and receiving centres as geographic layers.
